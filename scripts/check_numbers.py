#!/usr/bin/env python3
"""Recount the README's main numbers from the raw rows in this repo, with no keys and no network:
python3 scripts/check_numbers.py   (exits 1 if a recount differs from public/numbers.json)"""
import json, os, random, sys
def median(xs):
    xs = sorted(xs); k = len(xs) // 2
    return xs[k] if len(xs) % 2 else (xs[k - 1] + xs[k]) / 2
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda p: json.load(open(os.path.join(R, p)))
N = J('public/numbers.json'); H = J('eval/hybrid/results.json')
cases = [json.loads(l) for l in open(os.path.join(R, 'eval/cases.jsonl'))]
bad = 0
def show(name, said, got):
    global bad
    ok = said == got; bad += not ok
    print('%-48s README %-14s recount %-14s %s' % (name, said, got, 'ok' if ok else 'DIFFERS'))

# 1. the pre-registered test: one row per (issue, release) with the label, the product's answer and the baseline's answer
used = set(H['issues_used']); rows = [r for r in H['rows'] if r['issue'] in used]
show('test questions', N['headline']['n_pairs'], len(rows))
show('Version Truth right', N['headline']['product_correct'], sum(r['product'] == r['label'] for r in rows))
show('same model, no runs, right', N['headline']['baseline_correct'], sum(r['baseline'] == r['label'] for r in rows))
by = {}
for r in rows: by.setdefault(r['issue'], []).append((r['product'] == r['label']) - (r['baseline'] == r['label']))
iss = sorted(by); rnd = random.Random(1); ds = []
for _ in range(10000):
    pick = [by[rnd.choice(iss)] for _ in iss]; n = sum(len(x) for x in pick)
    ds.append(100 * sum(sum(x) for x in pick) / n)
ds.sort(); print('%-48s README %s to %s   recount (10000 resamples of issues, seed 1) %.1f to %.1f' % ('95% CI of the difference, pts', N['headline']['ci'][0], N['headline']['ci'][1], ds[249], ds[9749]))
lab = {(c['issue'], c['release']): c for c in cases}
show('test labels found in eval/cases.jsonl', len(rows), sum((r['issue'], r['release']) in lab for r in rows))

# 2. answers read from the team's Learnings vs the model alone, on the proven questions
M = J('eval/meko-with-without.json'); mr = M['rows']
show('with Learnings right', N['meko']['with_correct'], sum(r['with_meko'] == r['label'] for r in mr))
show('model alone right', N['meko']['without_correct'], sum(r['without_meko'] == r['label'] for r in mr))

# 3. first time vs repeat, medians over the per-issue rows
F = J('eval/first-vs-repeat.json')['rows']
show('first time: median model tokens', N['first_vs_repeat']['first_time']['median_model_tokens'], median(r['model_tokens'] for r in F))
show('first time: median steps', N['first_vs_repeat']['first_time']['median_steps'], median(r['steps'] for r in F))

# 4. the control rule, post hoc, against every labelled pair (proofs as first run, data/proofs.json)
P = J('data/proofs.json')['proofs']; n = c = 0
for x in cases:
    pv = P.get(str(x['issue']), {}).get('proven', {})
    if x['release'] in pv and set(pv.values()) == {'BUG', 'OK'}: n += 1; c += (pv[x['release']] == 'BUG') == (x['label'] == 'present')
show('proven with a control: right / n', '%d/%d' % (N['control_rule']['after']['correct'], N['control_rule']['after']['n']), '%d/%d' % (c, n))
# 5. report matching (eval/prereg-match.md): Meko memory_search vs keyword, rows in eval/match/rows.jsonl
MR = [json.loads(l) for l in open(os.path.join(R, 'eval/match/rows.jsonl'))]
show('matching: queries', N['match']['n'], len(MR))
show('matching: Meko right issue in top 5', N['match']['hit5_meko'], sum(r['issue'] in r['meko'][:5] for r in MR))
show('matching: keyword right issue in top 5', N['match']['hit5_keyword'], sum(r['issue'] in r['keyword'][:5] for r in MR))
show('matching: live path right issue in top 10', N['match']['hit10_product'], sum(r['issue'] in r['product'][:10] for r in MR))

# 6. blind re-judge (eval/prereg-blind.md): same verdict with every release name hidden
BR = [json.loads(l) for l in open(os.path.join(R, 'eval/blind/rows.jsonl'))]; BD = [r for r in BR if r['orig'] in ('BUG', 'OK')]
show('blind: BUG/OK verdicts', N['blind']['pairs_bug_or_ok'], len(BD))
show('blind: same verdict', N['blind']['same'], sum(r['orig'] == r['blind'] for r in BD))

# 7. same output, same verdict
OM = J('eval/outmatch.json'); show('outmatch: batch runs decided by identical output', N['outmatch']['batch_decided'], OM['batch_decided']); show('outmatch: of those, same verdict', N['outmatch']['batch_agree'], OM['batch_agree'])

print('all recounts match' if not bad else '%d recounts differ' % bad); sys.exit(1 if bad else 0)
