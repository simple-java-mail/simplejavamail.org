"""Authenticated, bounded connection-only sweeps. Run inside the lab's sink container."""
import datetime as dt
import json
import smtplib
import ssl
import time

HOST = 'relay.bench.test'
TLS = ssl.create_default_context(cafile='/certs/ca.crt')
events = []


def attempt(series, port, index, already_open):
    client = smtplib.SMTP(local_hostname='limit-probe.bench.test', timeout=6)
    event = dict(series=series, port=port, index=index, open_before=already_open,
                 utc=dt.datetime.now(dt.timezone.utc).isoformat())
    events.append(event)
    start = time.monotonic()
    try:
        code, reply = client.connect(HOST, port)
        event.update(code=code, reply=reply.decode())
        if code != 220:
            client.close()
            return None
        client.ehlo()
        client.starttls(context=TLS)
        client.ehlo()
        client.login('bench', 'fixture-only')
        event['authenticated'] = True
        return client
    except smtplib.SMTPResponseException as error:
        event.update(code=error.smtp_code, reply=error.smtp_error.decode())
        client.close()
        return None
    finally:
        event['elapsed_ms'] = round((time.monotonic()-start)*1000, 3)


for series, port in [('held-control', 2525), ('held-limit', 2526)]:
    held = []
    try:
        for i in range(1, 5):
            client = attempt(series, port, i, len(held))
            if client:
                held.append(client)
            time.sleep(.4)
        held.pop().quit()
        time.sleep(.4)
        client = attempt(series+'-after-release', port, 5, len(held))
        if client:
            held.append(client)
    finally:
        for client in held:
            client.quit()

for series, port in [('rate-control', 2525), ('rate-limit', 2527)]:
    for i in range(1, 9):
        client = attempt(series, port, i, 0)
        if client:
            client.quit()
        time.sleep(.8)
# Wait an actual full anvil accounting interval before the recovery probe.
time.sleep(62)
client = attempt('rate-after-window', 2527, 9, 0)
if client:
    client.quit()
print(json.dumps(events, indent=2))
