"""Summarize the captured observations and cross-check each accepted send against final delivery."""
import collections
import csv
import gzip
import json
import math
import re
import sys
import zipfile
from datetime import datetime
from email import policy
from email.parser import BytesParser
from pathlib import Path

directory=Path(sys.argv[1])
def rows(name):
    opener=gzip.open if name.endswith('.gz') else open
    with opener(directory/name,'rt',encoding='utf8',newline='') as stream:
        return list(csv.DictReader(stream,delimiter='\t'))

def percentile(values, p):
    values=sorted(float(v) for v in values if v!='')
    return round(values[math.ceil(p*len(values))-1],3) if values else None

def key(row):
    return row['mode'],int(row['width']),row['size'],int(row['pace'])

def require(condition, message):
    if not condition:
        raise ValueError(message)

sends,blocks,mail=rows('sends.tsv.gz'),rows('blocks.tsv'),rows('mailboxes.tsv.gz')
ids=collections.Counter(s['message_id'] for s in sends)
require(all(v==1 for v in ids.values()),'Repeated client Message-ID')
require(len({s['observation_id'] for s in sends})==len(sends),'Repeated observation ID')
accepted={s['message_id'] for s in sends if s['success']=='true' and s['receipt']=='ACCEPTED'}
require(all(s['smtp_code']=='250' for s in sends if s['message_id'] in accepted),'Unexpected acceptance response')
tls_modes=('tls-on','tls-off','ordinary-control','first-hop-off')
tls={s['mode']:s for s in sends if s['mode'] in tls_modes}
require(set(tls)==set(tls_modes),'Missing TLS case')
require(all(tls[m]['requiretls_issued']=='true' and tls[m]['message_id'] in accepted for m in ['tls-on','tls-off']),'Missing first-hop REQUIRETLS receipt')
require(tls['ordinary-control']['requiretls_issued']=='false' and tls['ordinary-control']['message_id'] in accepted,'Ordinary control failed')
require(tls['first-hop-off']['success']=='false' and tls['first-hop-off']['requiretls_issued']=='false','First-hop control failed')
sink_ids=collections.Counter(m['message_id'] for m in mail if m['node']=='sink')
require(sink_ids==collections.Counter(accepted-{tls['tls-off']['message_id']}),'Accepted submissions do not reconcile with sink mailbox')
require(sum(m['node']=='relay' for m in mail)==1,'Expected one delivery report')
dsn=BytesParser(policy=policy.default).parsebytes((directory/'tls-off-dsn.eml').read_bytes())
statuses=[block.get('Status') for part in dsn.walk() if part.get_content_type()=='message/delivery-status' for block in part.get_payload()]
require('5.7.30' in statuses and tls['tls-off']['message_id'] in dsn.as_string(),'DSN status or correlation failed')
with zipfile.ZipFile(directory/'workloads.zip') as archive:
    lengths={size:len(archive.read(size+'.eml')) for size in ['small','large']}
require(all(int(s['message_bytes'])==lengths[s['size']] for s in sends if s['message_id'] in accepted),'Rehearsed and submitted sizes differ')
relay=gzip.open(directory/'relay.log.gz','rt',encoding='utf8').read().splitlines()
sink=gzip.open(directory/'sink.log.gz','rt',encoding='utf8').read().splitlines()

# Join an smtpd connection to its messages in log order, before a Postfix queue ID can be reused.
sessions={}
pending={}
session_for={}
serial=0
for line in relay:
    match=re.search(r'/smtpd\[(\d+)\]: (.*)',line)
    if match:
        pid,event=match.groups()
        if event.startswith('connect from '):
            serial+=1
            sessions[pid]=serial
        elif event.startswith('disconnect from '):
            sessions.pop(pid,None)
        else:
            queue=re.match(r'([A-F0-9]+): client=',event)
            if queue and pid in sessions:
                pending[queue[1]]=sessions[pid]
    message=re.search(r'/cleanup\[\d+\]: ([A-F0-9]+): message-id=(<m\d+@bench\.test>)',line)
    if message and message[1] in pending:
        session_for[message[2]]=pending.pop(message[1])
require(accepted.issubset(session_for),'Missing accepted first-hop connections in relay log')

groups=collections.defaultdict(list)
windows=collections.defaultdict(list)
for s in sends:
    if int(s['repeat'])>0: groups[key(s)].append(s)
for b in blocks:
    if int(b['repeat'])>0: windows[key(b)].append(b)

summary=[]
for group,observations in groups.items():
    measured=windows[group]
    good=[s for s in observations if s['message_id'] in accepted]
    bad=[s for s in observations if s['message_id'] not in accepted]
    seconds=sum(float(b['elapsed_ms']) for b in measured)/1000
    require(len(good)==sum(int(b['accepted']) for b in measured) and len(observations)==sum(int(b['submitted']) for b in measured),'Run totals disagree')
    summary.append(dict(mode=group[0],width=group[1],size=group[2],pace=group[3],blocks=len(measured),
                        submitted=len(observations),accepted=len(good),failed=len(bad),elapsed_s=round(seconds,3),
                        accepted_per_s=round(len(good)/seconds,3),accepted_MiB_per_s=round(sum(int(s['message_bytes']) for s in good)/seconds/1048576,3),
                        success_p50_ms=percentile((s['elapsed_ms'] for s in good),.5),success_p95_ms=percentile((s['elapsed_ms'] for s in good),.95),
                        failed_p95_ms=percentile((s['elapsed_ms'] for s in bad),.95),
                        scheduling_p95_ms=percentile((s['scheduling_ms'] for s in good),.95),
                        acquisition_p95_ms=percentile((s['acquisition_ms'] for s in good),.95),
                        submission_p95_ms=percentile((s['submission_ms'] for s in good),.95),
                        accepted_sessions=len({session_for[s['message_id']] for s in good})))
with (directory/'summary.csv').open('w',newline='',encoding='utf8') as output:
    writer=csv.DictWriter(output,fieldnames=summary[0].keys()); writer.writeheader(); writer.writerows(summary)

connections=json.loads((directory/'connections.json').read_text())
for series,expected in [('held-control',[220]*4),('held-limit',[220,220,421,421]),('held-limit-after-release',[220]),
                        ('rate-control',[220]*8),('rate-limit',[220]*6+[421]*2),('rate-after-window',[220])]:
    actual=[e for e in connections if e['series']==series]
    require([e['code'] for e in actual]==expected and all(e.get('authenticated') for e in actual if e['code']==220),f'Unexpected {series} result: {actual}')

# Keep a short verbatim chain from receipt to SMTP command, next-hop disposition and DSN.
excerpts=[]
for mode in tls_modes:
    s=tls[mode]
    excerpts.extend(['',mode, f"SJM {s['message_id']}  status={s['receipt']}  code={s['smtp_code']}  requiretls_issued={s['requiretls_issued']}",
                     s['smtp_reply'].strip() or s['failure']])
    if s['message_id'] not in accepted: continue
    qid=s['smtp_reply'].split('queued as ')[-1].strip()
    delivery=[line for line in relay if f': {qid}: to=' in line and ('status=sent' in line or 'status=bounced' in line)]
    require(len(delivery)==1,f'Ambiguous TLS delivery for {qid}')
    excerpts.extend(delivery)
    if mode=='tls-off':
        require('5.7.30' in delivery[0],'Missing downstream policy rejection')
        excerpts.extend(line for line in relay if f'{qid}: sender non-delivery notification:' in line)
    else:
        sink_qid=re.search('queued as ([A-F0-9]+)',delivery[0])[1]
        stored=[line for line in sink if f'{sink_qid}: to=' in line and 'delivered to maildir' in line]
        require(bool(stored),'Missing final Maildir log')
        excerpts.extend(stored)
        cleanup=next(i for i,line in enumerate(sink) if f'{sink_qid}: message-id='+s['message_id'] in line)
        accepted_line=next(line for line in reversed(sink[:cleanup]) if 'smtpd[' in line and f'{sink_qid}: client=' in line)
        pid=re.search(r'smtpd\[(\d+)\]',accepted_line)[1]
        command=next(line for line in reversed(sink[:cleanup]) if f'smtpd[{pid}]: < ' in line and ': MAIL FROM:' in line)
        require((' REQUIRETLS' in command)==(mode=='tls-on'),'Second-hop flag differs from requirement')
        excerpts.append(command)
(directory/'onward-tls.txt').write_text('\n'.join(excerpts).strip()+'\n',encoding='utf8')
# Two candidate settings run against the combined policy after the isolated sweeps.
holdouts=[s for s in summary if s['mode'] in ('profile-one','profile-two')]
require(len(holdouts)==2 and all(s['failed']==0 and s['accepted']==18 for s in holdouts),'Combined policy confirmation failed')
rate=[e for e in connections if e['series']=='rate-limit']
recovery=next(e for e in connections if e['series']=='rate-after-window')
recovered_after=(datetime.fromisoformat(recovery['utc'])-datetime.fromisoformat(rate[-1]['utc'])).total_seconds()
profile={
    'observed_utc_date':sends[0]['requested_utc'][:10],
    'scope':'One source IP per Postfix smtpd service on this private bridge. One TLS-authenticated envelope recipient.',
    'workload_eml_bytes':lengths,
    'observed_limits':{'simultaneously_held_sessions':2,'first_refused_session':3,
        'successful_new_sessions_before_refusal':6,'configured_accounting_window_s':60,
        'reconnect_after_last_refusal_s':round(recovered_after,3),'reconnect_code':recovery['code']},
    'combined_policy':{'end_of_data_delay_s':1,'max_sessions_per_source':2,'max_opens_per_source_per_60s':6,
        'reporting_criterion':{'accepted_fraction':1.0,'successful_p95_ms_at_most':1500},
        'candidates':[{'setting':'conservative' if s['width']==1 else 'higher tested',
            'max_pool_size':s['width'],'async_workers':s['width'],'open_connections_used':s['accepted_sessions'],
            'accepted':s['accepted'],'submitted':s['submitted'],'accepted_per_s':s['accepted_per_s'],
            'success_p95_ms':s['success_p95_ms'],'meets_reporting_criterion':s['failed']==0 and s['success_p95_ms']<=1500}
            for s in holdouts]},
    'unpaced_on_fast_listener':[s for s in summary if s['mode']=='payload' and s['pace']==0],
    'onward_tls':{'first_hop_issued_and_accepted_both':True,'enabled_sink_observed_mail_from_requiretls':True,
        'disabled_sink_produced_dsn':'5.7.30','ordinary_control_delivered_over_verified_tls':True},
    'coverage_limits':['Hourly quota', 'global or multi-account limits', 'physical link capacity',
                       'long-duration stability', 'external providers and arbitrary onward routes'],
    'raw_sources':['probe-and-rehearsal.txt','connections.json','sends.tsv.gz','blocks.tsv','onward-tls.txt','relay.log.gz','sink.log.gz','mailboxes.tsv.gz']
}
(directory/'profile.json').write_text(json.dumps(profile,indent=2)+'\n',encoding='utf8')
timing=[]
for mode,success in [('client-cap','true'),('relay-cap','false'),('relay-cap','true')]:
    arm=[s for s in sends if s['mode']==mode and s['width']=='8' and s['repeat']!='0' and s['success']==success]
    ordered=sorted(arm,key=lambda s:float(s['elapsed_ms']))
    s=ordered[math.ceil(.95*len(ordered))-1]
    timing.extend(['',f"{mode}, width 8, observed nearest-rank p95 for success={success} ({len(arm)} samples)"])
    for field in ('message_id','observation_id','requested_utc','elapsed_ms','scheduling_ms','acquisition_ms','submission_ms','receipt','smtp_reply','failure'):
        timing.append(field+'='+s[field])
    if s['smtp_reply']:
        qid=s['smtp_reply'].split('queued as ')[-1].strip()
        timing.extend(line for line in relay if f'{qid}: message-id='+s['message_id'] in line)
timing.extend(['','Relay evidence (verbatim examples by listener)'])
for label in ['Connection concurrency limit exceeded','Connection rate limit exceeded']:
    for port in (['2526','2529'] if 'concurrency' in label else ['2527']):
        line=next(line for line in relay if label in line and 'for service '+port in line)
        timing.append(line)
(directory/'timing-examples.txt').write_text('\n'.join(timing).strip()+'\n',encoding='utf8')
print(f'{len(sends)} sends incl. warm-ups, {len(accepted)} first-hop acceptances, {sum(sink_ids.values())} sink messages, one correlated 5.7.30 DSN.')
for s in summary:
    print(s['mode'],s['width'],s['size'],s['pace'],s['accepted'],s['failed'],s['accepted_per_s'],s['accepted_MiB_per_s'],s['success_p95_ms'],s['scheduling_p95_ms'],s['accepted_sessions'])
