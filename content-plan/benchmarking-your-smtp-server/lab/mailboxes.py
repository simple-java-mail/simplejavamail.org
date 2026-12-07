"""Export a mailbox ledger, plus the small TLS examples, from a disposable fixture."""
import base64
import hashlib
import json
from email import policy
from email.parser import BytesParser
from pathlib import Path

messages = []
examples = {}
for path in sorted(Path('/home/bench/Maildir').glob('*/*')):
    if not path.is_file() or path.parent.name not in ('cur','new'):
        continue
    raw = path.read_bytes()
    item = BytesParser(policy=policy.default).parsebytes(raw, headersonly=True)
    mid = str(item.get('Message-ID',''))
    messages.append(dict(id=mid, bytes=len(raw), sha256=hashlib.sha256(raw).hexdigest(),
                         received=str(item.get('Received',''))))
    if mid.startswith(('<m07','<m08','<m09','<m10')) or item.get_content_type()=='multipart/report':
        examples[mid] = base64.b64encode(raw).decode('ascii')
print(json.dumps(dict(messages=messages,examples=examples)))
