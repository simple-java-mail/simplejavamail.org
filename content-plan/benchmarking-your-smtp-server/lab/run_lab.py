"""Orchestrate the private fixture and export evidence. See the parent README for the build steps."""
import argparse
import base64
import csv
import gzip
import io
import json
import os
import re
import shutil
import subprocess
import time
import zipfile
from pathlib import Path

LAB = Path(__file__).resolve().parent
MODES = ['fresh','open','pooled','payload','client-cap','relay-cap','profile-one','profile-two']
TLS_MODES = ['tls-on','tls-off','ordinary-control','first-hop-off']


class Lab:
    def __init__(self, runtime, project):
        if not re.fullmatch(r'sjm-journal-profile-[a-z0-9]+', project):
            raise ValueError('Use a dedicated sjm-journal-profile-* Compose project')
        self.project = project
        self.runtime = runtime.resolve()
        self.out = self.runtime / 'out'
        self.env = dict(os.environ, SJM_PROFILE_RUNTIME=str(self.runtime))
        self.prefix = ['docker','compose','-p',project,'-f',str(LAB/'compose.yaml')]

    def compose(self, *args, timeout=60):
        return subprocess.check_output(self.prefix + list(args), env=self.env, timeout=timeout)

    def verify_network(self):
        info = json.loads(subprocess.check_output(['docker','network','inspect',self.project+'_mail']))[0]
        if not info['Internal']:
            raise ValueError('Expected an internal Docker bridge')
        for role in ('sender','sink','relay'):
            cid = self.compose('ps','-q',role).decode().strip()
            config = json.loads(subprocess.check_output(['docker','inspect',cid]))[0]
            if config['HostConfig']['PortBindings'] or len(config['NetworkSettings']['Networks'])!=1:
                raise ValueError(f'Unexpected network exposure for {role}')

    def sender(self, mode):
        cp = '/bench/classes:/bench/lib/*'
        if mode in ('pooled','payload','profile-one','profile-two'):
            cp += ':/bench/pool/*'
        return self.compose('exec','-T','sender','java','-Djavax.net.ssl.trustStore=/trust.p12',
                            '-Djavax.net.ssl.trustStorePassword=fixture-only','-Djavax.net.ssl.trustStoreType=PKCS12',
                            '-cp',cp,'Benchmark',mode,timeout=240)

    def wait_ready(self):
        check = "import smtplib,ssl; s=smtplib.SMTP('relay.bench.test',2525,timeout=3); s.starttls(context=ssl.create_default_context(cafile='/certs/ca.crt')); s.login('bench','fixture-only'); s.quit()"
        for _ in range(25):
            try:
                self.compose('exec','-T','sink','python3','-c',check)
                return
            except subprocess.CalledProcessError:
                time.sleep(.5)
        raise TimeoutError('The private submission listener did not become ready')

    def sink_config(self, enabled, verbose):
        self.compose('exec','-T','sink','postconf','-e','requiretls_enable='+('yes' if enabled else 'no'),
                     'debug_peer_list='+('0.0.0.0/0' if verbose else ''),'debug_peer_level=1')
        self.compose('exec','-T','sink','postfix','reload')
        for _ in range(25):
            features = self.compose('exec','-T','relay','python3','-c',
                "import smtplib,ssl; s=smtplib.SMTP('sink.bench.test',2525,timeout=5); s.starttls(context=ssl.create_default_context(cafile='/certs/ca.crt')); s.ehlo(); print('requiretls' in s.esmtp_features); s.quit()")
            if (features.strip()==b'True')==enabled:
                return
            time.sleep(.2)
        raise TimeoutError('Sink has not applied the requested capability setting')

    def tls(self):
        self.sink_config(True,True)
        self.sender('tls-on')
        self.drain()
        self.sink_config(False,True)
        for mode in ('tls-off','ordinary-control','first-hop-off'):
            self.sender(mode)
            self.drain()
        self.sink_config(True,False)

    def limits(self):
        output=self.compose('exec','-T','sink','python3','/lab/limits.py',timeout=130)
        (self.out/'connections.json').write_bytes(output)

    def drain(self):
        for _ in range(60):
            if all(not self.compose('exec','-T',role,'postqueue','-j').strip() for role in ('relay','sink')):
                return
            time.sleep(.5)
        raise TimeoutError('Postfix queues did not drain; inspect the local queues')

    def export(self, destination, revision):
        self.drain()
        destination.mkdir(parents=True,exist_ok=False)
        shutil.copy2(self.out/'probe-and-rehearsal.txt',destination)
        shutil.copy2(self.out/'connections.json',destination)
        shutil.copy2(self.out/'jars.json',destination)
        with zipfile.ZipFile(destination/'workloads.zip','w',zipfile.ZIP_DEFLATED) as z:
            for name in ('small.eml','large.eml'):
                z.write(self.out/name,name)
        for suffix,filename in [('sends','sends.tsv.gz'),('blocks','blocks.tsv')]:
            lines=[]
            for mode in MODES+TLS_MODES:
                data=(self.out/f'{mode}-{suffix}.tsv').read_text(encoding='utf8').splitlines()
                if lines and data[0]!=lines[0]:
                    raise ValueError('Inconsistent TSV schema')
                lines.extend(data if not lines else data[1:])
            raw=('\n'.join(lines)+'\n').encode()
            (destination/filename).write_bytes(gzip.compress(raw,mtime=0) if filename.endswith('.gz') else raw)
        roles={}
        ledger=io.StringIO()
        ledger_writer=csv.writer(ledger,delimiter='\t',lineterminator='\n')
        ledger_writer.writerow(['node','message_id','stored_bytes','sha256','received'])
        configs=[]
        for role in ('relay','sink'):
            for opts in ('-n','-M','-P'):
                configs.append(f'\n[{role} postconf {opts}]\n'+self.compose('exec','-T',role,'postconf',opts).decode())
            log=self.compose('logs','--timestamps','--no-log-prefix',role,timeout=90)
            (destination/f'{role}.log.gz').write_bytes(gzip.compress(log,mtime=0))
            mailbox=json.loads(self.compose('exec','-T',role,'python3','/lab/mailboxes.py',timeout=90))
            for message in mailbox['messages']:
                ledger_writer.writerow([role,message['id'],message['bytes'],message['sha256'],message['received']])
            for mid, raw in mailbox['examples'].items():
                name='tls-off-dsn' if role=='relay' else 'sink-'+mid.strip('<>').split('@')[0]
                (destination/(name+'.eml')).write_bytes(base64.b64decode(raw))
            roles[role]={'messages':len(mailbox['messages']), 'postfix':self.compose('exec','-T',role,'postconf','-h','mail_version').decode().strip()}
        (destination/'postfix-config.txt').write_text(''.join(configs),encoding='utf8')
        (destination/'mailboxes.tsv.gz').write_bytes(gzip.compress(ledger.getvalue().encode(),mtime=0))
        env={'sjm_revision':revision,'roles':roles,'network':'internal Docker bridge; no published ports',
             'docker':json.loads(subprocess.check_output(['docker','version','--format','{{json .Server}}'])),
             'engine_resources':subprocess.check_output(['docker','info','--format','{{.OSType}}/{{.Architecture}} {{.NCPU}} CPUs {{.MemTotal}} bytes']).decode().strip(),
             'images':{},'java':self.compose('exec','-T','sender','java','--version').decode().strip()}
        for role in ('relay','sink','sender'):
            cid=self.compose('ps','-q',role).decode().strip()
            image_id=subprocess.check_output(['docker','inspect','--format','{{.Image}}',cid]).decode().strip()
            image=json.loads(subprocess.check_output(['docker','image','inspect',image_id]))[0]
            env['images'][role]={'id':image['Id'],'digests':image['RepoDigests']}
        packages=self.compose('exec','-T','relay','dpkg-query','-W')
        (destination/'debian-packages.tsv').write_bytes(packages)
        (destination/'environment.json').write_text(json.dumps(env,indent=2)+'\n',encoding='utf8')


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['all','limits','export'])
    parser.add_argument('runtime',type=Path)
    parser.add_argument('project')
    parser.add_argument('--destination',type=Path)
    parser.add_argument('--revision')
    args=parser.parse_args()
    lab=Lab(args.runtime,args.project)
    if args.action!='limits' and (not args.destination or not args.revision):
        parser.error('Supply --destination and --revision to export a run')
    if args.destination and args.destination.exists():
        parser.error('Choose a new evidence directory')
    if args.action=='all':
        if any(lab.out.glob('*-sends.tsv')):
            parser.error('Use a freshly prepared runtime for a new run')
        if lab.compose('ps','-aq').strip():
            raise SystemExit('Use a fresh dedicated Compose project for a new run')
        lab.compose('up','-d')
        try:
            lab.verify_network()
            lab.wait_ready()
            lab.sender('probe')
            lab.tls()
            for mode in MODES:
                print(mode,flush=True)
                lab.sender(mode)
            lab.limits()
            lab.export(args.destination,args.revision)
        except Exception:
            for role in ('relay','sink'):
                partial=lab.compose('logs','--timestamps','--no-log-prefix',role)
                (lab.out/f'partial-{role}.log.gz').write_bytes(gzip.compress(partial,mtime=0))
            raise
        finally:
            lab.compose('down')
    else:
        lab.verify_network()
        if args.action=='limits':
            lab.limits()
        else:
            lab.export(args.destination,args.revision)

if __name__=='__main__':
    main()
