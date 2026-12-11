#!/usr/bin/env python3
"""Score the prover-lessons test (eval/prereg-lessons.md): attempt 1 only, arms off / on, labels from release notes.
usage: python3 -P eval/lessons_score.py LESSONS_DIR OUT.json"""
import json, sys, re, random
D, OUT = sys.argv[1], sys.argv[2]
samp = json.load(open(D + '/off/sample.json'))
pairs = samp['pairs']; issues = samp['issues_in_draw_order']
def arm(a):
    s = json.load(open(f'{D}/{a}/state.json')); per = {}
    for n in issues:
        A = s['att'].get(str(n)) or []
        a1 = A[0] if A else {}
        j = a1.get('judge') or {}; out = a1.get('out') or {}
        v = dict(j.get('verdicts') or {})
        for rel, o in out.items():  # a run that hit the 150 s timeout proves nothing
            m = re.search(r'HARNESS_META release=\S+ rc=(\S+)', o or '')
            if m and m.group(1) == '124' and rel in v: v[rel] = 'UNCLEAR'
        per[n] = {'ran': bool(j.get('ran_as_intended')), 'verdicts': v, 'judged': bool(j)}
    return per
res = {a: arm(a) for a in ('off', 'on')}
def score(per, keep=None):
    c = w = 0; ran = 0
    for n in issues:
        if keep is not None and n not in keep: continue
        ran += per[n]['ran']
    for p in pairs:
        if keep is not None and p['issue'] not in keep: continue
        v = per[p['issue']]['verdicts'].get(p['release'])
        if v in ('BUG', 'OK'):
            if (v == 'BUG') == (p['label'] == 'present'): c += 1
            else: w += 1
    return c, w, ran
def by_issue(per):
    return {n: score(per, {n}) for n in issues}
bi = {a: by_issue(res[a]) for a in res}
tot = {a: score(res[a]) for a in res}
rng = random.Random(7); diffs = []
for _ in range(10000):
    smp = [rng.choice(issues) for _ in issues]
    diffs.append(sum(bi['on'][n][0] - bi['off'][n][0] for n in smp))
diffs.sort()
out = {'prereg': 'eval/prereg-lessons.md', 'issues': len(issues), 'pairs': len(pairs),
  'judged': {a: sum(1 for n in issues if res[a][n]['judged']) for a in res},
  'off': {'correct_proven': tot['off'][0], 'wrong_proven': tot['off'][1], 'ran_as_intended': tot['off'][2]},
  'on': {'correct_proven': tot['on'][0], 'wrong_proven': tot['on'][1], 'ran_as_intended': tot['on'][2]},
  'diff_correct': tot['on'][0] - tot['off'][0], 'ci95_correct': [diffs[250], diffs[9749]],
  'helps': diffs[250] > 0}
json.dump(out, open(OUT, 'w'), indent=1); print(json.dumps(out))
