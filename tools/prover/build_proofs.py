#!/usr/bin/env python3
"""Collect every prover run (state.json of each batch) into data/proofs.json.
A release counts as PROVEN only when the final attempt's judge gave BUG or OK for that exact release from that release's own output."""
import json, os, sys, re
import glob
BATCH = None
if sys.argv[1] == '--batch':  # one live queue batch (GitHub Actions): merge it into the current proofs
    BATCH, PREV, OUT = sys.argv[2], sys.argv[3], sys.argv[4]
    B = os.path.dirname(BATCH); dirs = [BATCH]; cases = []
else:
    B = sys.argv[1]            # event work dir
    OUT = sys.argv[2]          # data/proofs.json
    dirs = [B+'/up3/baseline', B+'/up3/baseline/hybrid'] + [B+f'/up3/corpus/s{k}' for k in range(8)] + [B+'/up3/corpus/demo'] + sorted(glob.glob(B+'/up3/queue/q*'))
    cases = [json.loads(l) for l in open(B+'/up3/baseline/cases.jsonl')]
notes = {}
for c in cases: notes.setdefault(c['issue'], []).append(c)
def vkey(v): return tuple(int(x) for x in v.split('.'))
def excerpt(t, n=2400):
    t = t.replace('\r', '')
    return t if len(t) <= n else t[:n*2//3] + f'\n... [{len(t)-n} characters cut] ...\n' + t[-n//3:]
# issues whose "fix" is a feature being added, not a bug being fixed: kept out of the proofs (reason shown in README)
NOT_BUGS = {29831: 'asks for a new flag; the runs show the flag missing, then added, which is not a bug fix'}
_prev = json.load(open(PREV)) if BATCH else {}
proofs = {int(k): v for k, v in _prev.get('proofs', _prev).items()} if BATCH else {}
changed = set()
for d in dirs:
    st, ss = d+'/state.json', d+'/sample.json'
    if not (os.path.exists(st) and os.path.exists(ss)): continue
    s = json.load(open(st)); iss = json.load(open(d+'/issues.json'))
    for n, A in s['att'].items():
        if int(n) in NOT_BUGS: continue
        fin = s['final'].get(n)
        if not fin: continue
        a = A[-1]
        if not a.get('out'): continue
        x = iss.get(n) or iss.get(str(n))
        runs = {}
        for rel, out in a['out'].items():
            v = (fin.get('verdicts') or {}).get(rel)
            if v is None and rel == '2026.1.3.2': v = fin.get('ref')
            meta = re.search(r'HARNESS_META release=(\S+) rc=(\S+) secs=(\d+)', out or '')
            # a run that hit the harness timeout (rc=124) did not show the reported error: it tells us nothing
            if meta and meta.group(2) == '124' and v in ('BUG', 'OK'): v = 'UNCLEAR'
            runs[rel] = {'verdict': v or 'UNCLEAR', 'secs': int(meta.group(3)) if meta else None, 'excerpt': excerpt(out or '')}
        import hashlib
        sh = hashlib.sha256(a['script'].encode()).hexdigest()[:12]
        for v in runs.values(): v['batch'] = os.path.relpath(d, B); v['script_sha'] = sh
        changed.add(int(n))
        if BATCH:
            for v in runs.values(): v['batch'] = os.environ.get('BATCH_LABEL', v['batch'])
        p = proofs.get(int(n))
        if p:  # a later batch adds or re-runs releases: merge by release, later batch wins
            if a.get('reused_from') or len(runs) < len(p['runs']):
                p['runs'].update(runs); p['runs'] = dict(sorted(p['runs'].items(), key=lambda kv: vkey(kv[0]))); continue
            runs = {**p['runs'], **runs}
        proofs[int(n)] = {
            'issue': int(n), 'title': x['title'], 'url': f"https://github.com/yugabyte/yugabyte-db/issues/{n}",
            'filed': x['created'], 'closed': x['closed'], 'labels': x['labels'],
            'script': a['script'], 'script_sha': sh, 'signature': a.get('sig', ''), 'attempts': len(A), 'why': fin.get('why'),
            'ran_as_intended': fin.get('ran'), 'batch': os.path.relpath(d, B),
            'runs': dict(sorted(runs.items(), key=lambda kv: vkey(kv[0]))),
            'release_notes': [{'release': c['release'], 'label': c['label'], 'source': c['source']} for c in notes.get(int(n), [])] or (p or {}).get('release_notes', []),
        }
for p in proofs.values():
    p['proven'] = {r: v['verdict'] for r, v in p['runs'].items() if v['verdict'] in ('BUG', 'OK')}
if BATCH:
    json.dump({'generated_from': ['live queue'], 'proofs': proofs}, open(OUT, 'w'))
    open(os.path.join(BATCH, 'changed.txt'), 'w').write(' '.join(str(n) for n in sorted(changed)))
    print(len(changed), 'issues changed by this batch'); sys.exit(0)
threads = {}
for d in dirs:
    if os.path.exists(d+'/issues.json'):
        for k, x in json.load(open(d+'/issues.json')).items():
            cm = '\n\n'.join(f"[comment by {c['author']} at {c['at']}]\n{c['body']}" for c in x['comments']) or '(no comments)'
            threads[int(k)] = (f"GitHub issue yugabyte/yugabyte-db #{k}: {x['title']}\nState: {x['state']}. Opened {x['created']}, closed {x['closed']}. Labels: {', '.join(x['labels'])}\n"
                f"--- body ---\n{x['body']}\n--- comments ({len(x['comments'])}) ---\n{cm}\n")
json.dump(threads, open(os.path.join(os.path.dirname(OUT), 'threads.json'), 'w'))
json.dump({'generated_from': [os.path.relpath(d, B) for d in dirs if os.path.exists(d+'/state.json')], 'proofs': proofs}, open(OUT, 'w'), indent=1)
n_any = sum(1 for p in proofs.values() if p['proven'])
print(len(proofs), 'issues;', n_any, 'with at least one proven release;', sum(len(p['proven']) for p in proofs.values()), 'proven (issue, release) verdicts')
