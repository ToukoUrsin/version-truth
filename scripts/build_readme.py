#!/usr/bin/env python3
"""README.md from README.tpl.md: every {{path}} is filled from public/numbers.json; {{x%}} prints a share as a percent. Fails on a missing number."""
import json, os, re, sys
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
N = json.load(open(R + '/public/numbers.json'))
N.setdefault('film', N.get('film') or 'coming')
def get(path):
    pct = path.endswith('%'); path = path.rstrip('%'); v = N
    for k in path.split('.'):
        v = v[int(k)] if isinstance(v, list) else v[k]
    if pct: return f"{v * 100:.1f}%"
    if k == 'commit': return str(v)[:7]
    return str(v)
t = open(R + '/README.tpl.md').read()
missing = []
def sub(m):
    try: return get(m.group(1))
    except Exception: missing.append(m.group(1)); return m.group(0)
out = re.sub(r'\{\{([^}]+)\}\}', sub, t)
if missing: sys.exit('missing in numbers.json: ' + ', '.join(missing))
open(R + '/README.md', 'w').write(out)
print('README.md written')
