#!/usr/bin/env python3
"""Build public/numbers.json from the eval files in this repo. Every number in the README, the site and the film comes from here."""
import json, subprocess, datetime, os
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
H = json.load(open(R + '/eval/hybrid/results.json'))
F = json.load(open(R + '/eval/first-run/results.json'))
P = json.load(open(R + '/data/proofs.json'))['proofs']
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
  'corpus': {
    'issues_run': len(P), 'issues_with_proof': sum(1 for p in P.values() if p['proven']),
    'proven_pairs': sum(len(p['proven']) for p in P.values()), 'runs': sum(len(p['runs']) for p in P.values()),
    'releases_run': len({r for p in P.values() for r in p['runs']}),
  },
  'meko': (lambda M: {'n_pairs': M['n_pairs'], 'n_issues': M['n_issues'], 'with_acc': r1(M['with_meko']['accuracy']), 'with_correct': M['with_meko']['correct'],
    'with_model_tokens': M['with_meko']['model_tokens'], 'without_acc': r1(M['without_meko']['accuracy']), 'without_correct': M['without_meko']['correct'],
    'read_ms_median': M['meko_read_ms_median'], 'run_at': M['run_at'], 'source': 'eval/meko-with-without.json'})(json.load(open(R + '/eval/meko-with-without.json'))) if os.path.exists(R + '/eval/meko-with-without.json') else None,
  'flagship': (lambda rows: {'issue': 24819, 'source': 'eval/first-run/results.json (rows)', 'baseline_model': 'claude-sonnet-4-6, no runs',
    'pairs': [{'release': x['release'], 'label': x['label'], 'run': x['verdicts'].get(x['release']), 'model_alone': x['baseline']} for x in rows]})(
    [x for x in F['rows'] if x.get('issue') == 24819]),
  'fine': 'Unproven answers fall back to the plain model and are flagged; in the test that fallback was claude-sonnet-4-6, while the live demo uses a smaller model through a capped relay.',
}
json.dump(out, open(R + '/public/numbers.json', 'w'), indent=1)
print(json.dumps(out['headline']), json.dumps(out['corpus']))
