#!/usr/bin/env python3
"""Build public/numbers.json from the eval files in this repo. Every number in the README, the site and the film comes from here."""
import json, subprocess, datetime, os, re
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
H = json.load(open(R + '/eval/hybrid/results.json'))
F = json.load(open(R + '/eval/first-run/results.json'))
P = json.load(open(R + '/data/proofs.json'))['proofs']
# same rule as lib/proofs.mjs markUntelling: a proof needs a control (the script shows BUG on one build and OK on another)
_P0 = {k: dict(p['proven']) for k, p in P.items()}
UNTELLING = sorted(int(k) for k, p in P.items() if p['proven'] and set(p['proven'].values()) != {'BUG', 'OK'})
# post hoc check of that rule against every release-note label we have (eval/cases.jsonl): proven answers before / after
_cases = [json.loads(l) for l in open(R + '/eval/cases.jsonl')]
def _acc(keep):
    n = c = 0
    for x in _cases:
        pv = _P0.get(str(x['issue']), {})
        if x['release'] not in pv or not keep(pv): continue
        n += 1; c += (pv[x['release']] == 'BUG') == (x['label'] == 'present')
    return {'n': n, 'correct': c, 'acc': round(c / n, 4) if n else None}
CONTROL = {'before': _acc(lambda pv: True), 'after': _acc(lambda pv: set(pv.values()) == {'BUG', 'OK'}), 'no_control': _acc(lambda pv: set(pv.values()) != {'BUG', 'OK'}), 'issues_without_control': len(UNTELLING), 'note': 'post hoc, all labelled pairs in eval/cases.jsonl'}
for k in UNTELLING: P[str(k)]['proven'] = {}
# same rule as lib/scope.mjs: a feature request (kind/enhancement or kind/new-feature, without kind/bug or kind/failing-test) or #29831 is not a bug, so nothing is proven
def _not_bug(k, p):
    ls = p.get('labels') or []
    if int(k) == 29831: return True
    if 'kind/bug' in ls or 'kind/failing-test' in ls: return False
    return any(l in ('kind/enhancement', 'kind/new-feature') for l in ls)
NOT_BUG = sorted(int(k) for k, p in P.items() if _not_bug(k, p))
NOT_BUG_PROVEN_BEFORE = sorted(int(k) for k in map(str, NOT_BUG) if P[k]['proven'])
for k in NOT_BUG: P[str(k)]['proven'] = {}
pr, se = H['primary'], H['secondary']
r1 = lambda x: round(x, 4)
out = {
  'commit': subprocess.run(['git', '-C', R, 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip(),
  'measured_at': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%MZ'),
  'headline': {
    'n_pairs': pr['product']['n_pairs'], 'n_issues': pr['product']['n_issues'],
    'product_acc': r1(pr['product']['accuracy']), 'product_correct': pr['product']['correct'],
    'baseline_acc': r1(pr['baseline']['accuracy']), 'baseline_correct': pr['baseline']['correct'],
    'diff_pts': round(pr['paired_product_minus_baseline']['diff'] * 100, 1),
    'ci': [round(x * 100, 1) for x in pr['paired_product_minus_baseline']['ci95']],
    'labels': 'public YugabyteDB release notes (eval/cases.jsonl)', 'baseline_model': 'claude-sonnet-4-6, same thread, no runs',
    'preregistration': 'eval/prereg-hybrid.md',
  },
  'proven': {'n': se['proven']['n_pairs'], 'acc': r1(se['proven']['accuracy']), 'coverage': r1(se['proven']['coverage']), 'baseline_acc': r1(se['baseline_on_proven_pairs']['accuracy'])},
  'unproven': {'n': se['unproven']['n_pairs'], 'acc': r1(se['unproven']['accuracy'])},
  'first_run_method_only': {'note': 'first sample, method alone with unknown counted wrong (failed its pre-registered test)', 'acc': r1(F['primary']['method']['accuracy']) if 'primary' in F and 'method' in F['primary'] else None},
  'control_rule': CONTROL,
  'corpus': {
    'issues_run': len(P), 'issues_without_control': len(UNTELLING), 'not_bugs': len(NOT_BUG), 'not_bug_issues': NOT_BUG, 'not_bugs_were_proven': NOT_BUG_PROVEN_BEFORE, 'not_bugs_were_proven_text': ' and '.join('#%d ("%s")' % (n, P[str(n)]['title']) for n in NOT_BUG_PROVEN_BEFORE) or 'none', 'issues_with_proof': sum(1 for p in P.values() if p['proven']),
    'proven_pairs': sum(len(p['proven']) for p in P.values()), 'runs': sum(len(p['runs']) for p in P.values()),
    'releases_run': len({r for p in P.values() for r in p['runs']}),
  },
  'selfcheck': (lambda rows: {'proven_runs_with_selfcheck': len(rows), 'disagree_with_judge': [k for k, d in rows if d],
    'note': 'a self-check line is a NOTICE/output line starting OK/PASS/BUG/FAIL; when every such line says the opposite of the judged verdict, the answer card shows it'})(
    [(n + '@' + r, all(s != x['verdict'] for s in sc)) for n, p in P.items() for r, x in p['runs'].items() if r in p['proven'] and x['verdict'] in ('BUG', 'OK')
     for sc in [['OK' if m.group(1) in ('OK', 'PASS') else 'BUG' for m in re.finditer(r'^(?:ysqlsh:\S*?:\d+:\s*)?(?:(?:NOTICE|INFO|WARNING):\s*)?(OK|PASS|BUG|FAIL)\b[:\s].*$', x.get('excerpt') or '', re.M)]] if sc]),
  'meko': (lambda M: {'n_pairs': M['n_pairs'], 'n_issues': M['n_issues'], 'with_acc': r1(M['with_meko']['accuracy']), 'with_correct': M['with_meko']['correct'],
    'with_model_tokens': M['with_meko']['model_tokens'], 'without_acc': r1(M['without_meko']['accuracy']), 'without_correct': M['without_meko']['correct'],
    'read_ms_median': M['meko_read_ms_median'], 'run_at': M['run_at'], 'source': 'eval/meko-with-without.json'})(json.load(open(R + '/eval/meko-with-without.json'))) if os.path.exists(R + '/eval/meko-with-without.json') else None,
  'flagship': (lambda rows: {'issue': 24819, 'source': 'eval/first-run/results.json (rows)', 'baseline_model': 'claude-sonnet-4-6, no runs',
    'pairs': [{'release': x['release'], 'label': x['label'], 'run': x['verdicts'].get(x['release']), 'model_alone': x['baseline']} for x in rows]})(
    [x for x in F['rows'] if x.get('issue') == 24819]),
  'post_test': (lambda M: (lambda keep: {'rule': 'after the test: a run that hit the 150 s timeout counts as "run didn\'t tell", #29831 (a request for a new flag, not a bug) is left out, and so is any issue GitHub labels a feature request (kind/enhancement or kind/new-feature without kind/bug or kind/failing-test)',
    'proven_n': len(keep), 'proven_correct': sum(1 for x in keep if x['with_meko'] == x['label']), 'dropped': [[x['issue'], x['release']] for x in M['rows'] if x not in keep]})(
    [x for x in M['rows'] if str(x['issue']) in P and x['release'] in P[str(x['issue'])]['proven']]))(json.load(open(R + '/eval/meko-with-without.json'))),
  'first_vs_repeat': (lambda X: {k: X[k] for k in ('n_issues', 'n_pairs', 'first_time', 'repeat')} | {'source': 'eval/first-vs-repeat.json'})(json.load(open(R + '/eval/first-vs-repeat.json'))),
  'match': (lambda M: {k: v for k, v in M.items() if k != 'dropped_why'} | {'hit5_meko_acc': round(M['hit5_meko'] / M['n'], 4), 'hit5_keyword_acc': round(M['hit5_keyword'] / M['n'], 4), 'hit1_meko_acc': round(M['hit1_meko'] / M['n'], 4), 'hit1_keyword_acc': round(M['hit1_keyword'] / M['n'], 4), 'hit10_product_acc': round(M['hit10_product'] / M['n'], 4), 'hit1_diff_pts': round((M['hit1_meko'] - M['hit1_keyword']) / M['n'] * 100, 1), 'source': 'eval/match/result.json', 'prereg': 'eval/prereg-match.md'})(json.load(open(R + '/eval/match/result.json'))),
  'meko_best': (lambda M: M | {'not_offered': M['rows'] - M['offered']})(json.load(open(R + '/eval/meko-agree/result.json'))) | {'source': 'eval/meko-agree/result.json', 'prereg': 'eval/prereg-meko-agree.md'},
  'blind': json.load(open(R + '/eval/blind/result.json')) | {'source': 'eval/blind/rows.jsonl', 'prereg': 'eval/prereg-blind.md'},
  'asked_again': {k: v for k, v in json.load(open(R + '/eval/asked-again.json')).items() if k != 'rows'} | {'source': 'eval/asked-again.json'},
  'outmatch': json.load(open(R + '/eval/outmatch.json')) | {'source': 'eval/outmatch.json'},
  'lessons': json.load(open(R + '/eval/lessons.json')) if os.path.exists(R + '/eval/lessons.json') else None,
  'curation': json.load(open(R + '/eval/curation.json')) if os.path.exists(R + '/eval/curation.json') else None,
  'loop': (lambda L: {k: v for k, v in L.items() if k != 'runs'} | {'not_settled': L['jobs_run_by_worker'] - L['settled'], 'could_not_run_n': sum(L['could_not_run'].values()), 'source': 'eval/loop.json'})(json.load(open(R + '/eval/loop.json'))) if os.path.exists(R + '/eval/loop.json') else None,
  'fine': 'Unproven answers fall back to the plain model and are flagged; in the test that fallback was claude-sonnet-4-6, while the live demo uses a smaller model through a relay with a hard spend cap; when the cap is reached, an UNPROVEN answer says there is no model guess (runs on the same release line can still decide it) and the job is still queued. Worker-loop runs whose output is identical to judged builds take their verdict with no model.',
}
json.dump(out, open(R + '/public/numbers.json', 'w'), indent=1)
print(json.dumps(out['headline']), json.dumps(out['corpus']))
