#!/usr/bin/env python3
"""Turn queued (issue, release) jobs into a prover batch dir that driver.py + stage.sh can run.
usage: prep_queue.py EVENT_DIR BATCH_DIR   (BATCH_DIR/jobs.json written by queue.mjs pull)
Issues that already have a script that ran as intended reuse it (no new generation); others get a fresh script."""
import json, os, re, sys, shutil, urllib.request
B, D = sys.argv[1], sys.argv[2]
HERE = os.path.dirname(os.path.abspath(__file__))
REF = '2026.1.3.2'
jobs = json.load(open(D + '/jobs.json'))
rel = json.load(open(os.path.join(HERE, '..', '..', 'data', 'releases.json')))
build = {r['v']: r['b'] for r in rel}
proofs = json.load(open(os.path.join(HERE, '..', '..', 'data', 'proofs.json')))['proofs']
pairs, iss = [], {}
want = {j['issue'] for j in jobs if j.get('issue')}
for line in (open(B + '/data/yb-issues.jsonl') if os.path.exists(B + '/data/yb-issues.jsonl') else []):
    d = json.loads(line)
    if d['number'] in want:
        iss[d['number']] = dict(number=d['number'], title=d['title'], body=d.get('body') or '', created=d.get('createdAt'), closed=d.get('closedAt'), state=d.get('state'),
            labels=[l['name'] for l in d['labels']['nodes']], comments=[dict(author=(c.get('author') or {}).get('login'), at=c['createdAt'], body=c.get('body') or '') for c in d['comments']['nodes']])
for n in want - set(iss):  # newer than the snapshot: read it from GitHub
    h = {'User-Agent': 'release-proofs', 'Accept': 'application/vnd.github+json'}
    if os.environ.get('GITHUB_TOKEN'): h['Authorization'] = 'Bearer ' + os.environ['GITHUB_TOKEN']
    x = json.load(urllib.request.urlopen(urllib.request.Request(f'https://api.github.com/repos/yugabyte/yugabyte-db/issues/{n}', headers=h)))
    cm = json.load(urllib.request.urlopen(urllib.request.Request(x['comments_url'] + '?per_page=50', headers=h))) if x['comments'] else []
    iss[n] = dict(number=n, title=x['title'], body=x.get('body') or '', created=x['created_at'], closed=x['closed_at'], state=x['state'].upper(), labels=[l['name'] for l in x['labels']],
        comments=[dict(author=c['user']['login'], at=c['created_at'], body=c.get('body') or '') for c in cm])
for j in jobs:
    if j.get('issue') and j['release'] in build: pairs.append({'issue': j['issue'], 'release': j['release'], 'job': j['id']})
order = sorted({p['issue'] for p in pairs})
rels = sorted({p['release'] for p in pairs} | {REF}, key=lambda v: tuple(map(int, v.split('.'))))
json.dump({'issues_in_draw_order': order, 'pairs': pairs, 'releases': {r: build[r] for r in rels}, 'reference_release': REF}, open(D + '/sample.json', 'w'), indent=1)
json.dump({n: iss[n] for n in order}, open(D + '/issues.json', 'w'))
state = {'att': {}, 'final': {}, 'calls': 0, 'errors': 0}
reused = 0
for n in order:
    p = proofs.get(str(n))
    if p and p.get('ran_as_intended') and p.get('script'):
        state['att'][str(n)] = [{'script': p['script'], 'sig': p.get('signature', ''), 'plan': 'reused from ' + p['batch'], 'out': None, 'judge': None, 'reused_from': p['batch']}]
        reused += 1
json.dump(state, open(D + '/state.json', 'w'), indent=1)
os.makedirs(D + '/llm', exist_ok=True)
for f in ['driver.py', 'run_jobs.sh', 'llm.mjs', 'setup.sh', 'stage.sh']:
    if os.path.exists(os.path.join(HERE, f)): shutil.copy(os.path.join(HERE, f), D + '/' + f)
print(len(order), 'issues', len(pairs), 'pairs', len(rels), 'releases;', reused, 'reuse a proven script')
