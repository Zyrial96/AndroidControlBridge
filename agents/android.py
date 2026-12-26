#!/usr/bin/env python3
"""Private CLI. Keeps the short-lived lease local, prints screen data only on explicit request."""
import argparse
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('task')
    parser.add_argument('op')
    parser.add_argument('args', nargs='*')
    parser.add_argument('--request-id', help='Same unique ID for any repeated delivery of an input')
    opts = parser.parse_args()
    host = os.environ.get('BRIDGE_SSH', '')
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._-]{0,80}', host):
        parser.error('Set BRIDGE_SSH to a trusted SSH alias')
    if not re.fullmatch(r'[a-zA-Z0-9_-]{6,80}', opts.task):
        parser.error('Invalid task')
    request = dict(task=opts.task, op=opts.op)
    if opts.request_id:
        request['requestId'] = opts.request_id
    if opts.op in ('tap','swipe'):
        request['points'] = list(map(int, opts.args))
    elif opts.args:
        request['value'] = ' '.join(opts.args)
    folder = Path(tempfile.gettempdir()) / ('android-leases-' + str(os.getuid()))
    folder.mkdir(mode=0o700, exist_ok=True)
    st = folder.lstat()
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid() or st.st_mode & 0o077:
        raise ValueError('Private folder required')
    lease = folder / (host + '-' + opts.task)
    if opts.op not in ('status','acquire'):
        request['lease'] = lease.read_text()
    out = subprocess.run(['ssh','-T','-o','BatchMode=yes','-o','StrictHostKeyChecking=yes','-o','ConnectTimeout=8',
                          host,'docker exec -i WasmDroid node bridge.mjs dot'],
                         input=json.dumps(request).encode(),capture_output=True,timeout=205,check=True)
    result = json.loads(out.stdout)
    if isinstance(result,dict) and 'error' in result:
        print(result['error'],file=sys.stderr)
        return 1
    if opts.op=='acquire':
        with tempfile.NamedTemporaryFile(mode='w', dir=folder, delete=False) as f:
            f.write(result.pop('lease'))
        os.replace(f.name, lease)
    elif opts.op=='release':
        lease.unlink(missing_ok=True)
    # No automatic screenshot files or logs.
    print(json.dumps(result,ensure_ascii=False))
    return 0

if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError,ValueError,KeyError,subprocess.SubprocessError):
        sys.exit('Check SSH, lease and service. Inspect the result before repeating any input.')
