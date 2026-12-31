"""Stage current reactor artifacts and a disposable trust root in a fresh runtime directory."""
import hashlib
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

lab = Path(__file__).resolve().parent
root, runtime = map(Path, sys.argv[1:3])
runtime.mkdir(exist_ok=False)
for directory in ('certs', 'java/lib', 'java/pool', 'java/classes', 'out'):
    (runtime / directory).mkdir(parents=True, exist_ok=True)

main = root / 'modules/simple-java-mail/target'
main_jar, = [p for p in main.glob('simple-java-mail-[0-9]*.jar') if not p.stem.endswith(('-sources', '-javadoc', '-tests'))]
classpath = (main / 'benchmark-runtime-cp.txt').read_text().strip().split(os.pathsep)
reactor_jars = {p.name: p for p in root.glob('modules/*/target/*.jar')}
manifest = {}
for path in [main_jar, *map(Path, classpath)]:
    jar = reactor_jars.get(path.name, path)
    folder = 'pool' if jar.name.startswith('batch-module-') else 'lib'
    shutil.copyfile(jar, runtime / 'java' / folder / jar.name)
    with jar.open('rb') as binary:
        manifest[jar.name] = hashlib.file_digest(binary, 'sha256').hexdigest()
(runtime / 'out/jars.json').write_text(json.dumps(manifest, indent=2) + '\n')
subprocess.run(['docker', 'run', '--rm', '-i', '--network', 'none', '-v', f'{runtime / "certs"}:/certs',
                'sjm-journal-postfix:3.11.8', 'sh', '-s'], input=(lab/'make-certs.sh').read_text().encode(),
               check=True, stdout=subprocess.DEVNULL)
jdk = Path(os.environ['JAVA_HOME']) / 'bin'
subprocess.run([str(jdk / 'keytool'), '-importcert', '-noprompt', '-alias', 'lab-ca', '-file', str(runtime/'certs/ca.crt'),
                '-keystore', str(runtime/'certs/trust.p12'), '-storetype', 'PKCS12', '-storepass', 'fixture-only'], check=True)
cp = os.pathsep.join(str(runtime / 'java' / folder / '*') for folder in ('lib','pool'))
# The December measurements pin a checkout from before the fluent probe API.
# Adapt just the scratch copy so both the recorded revision and today's client can run the lab.
benchmark = lab / 'Benchmark.java'
if not (root / 'modules/core-module/src/main/java/org/simplejavamail/api/mailer/SmtpProbe.java').is_file():
    source = benchmark.read_text(encoding='utf-8')
    benchmark = runtime / 'java/Benchmark.java'
    benchmark.write_text(source.replace('.probe().withAuthentication().connection()', '.probeConnection(true)'), encoding='utf-8')
subprocess.run([str(jdk/'javac'), '--release', '17', '-encoding', 'UTF-8', '-cp', cp,
                '-d', str(runtime/'java/classes'), str(benchmark)], check=True)
print('Staged', len(manifest), 'JARs and the lab-only trust store.')
