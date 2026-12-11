#!/usr/bin/env python3
"""Challenge 2's comparison, first time vs repeat, on the 15 issues the pre-registered test proved (eval/meko-with-without.json).
First time = what the prover spent to reach the proof: model calls (script generation + judge reads, tokens and latency from the
test's own call logs) plus the script runs on each release build (HARNESS_META secs). Repeat = the same question answered again
from the Meko Learning: 0 model tokens, Meko read time measured live. usage: python3 scripts/first_vs_repeat.py <test dir> > eval/first-vs-repeat.json"""
import json, sys, os, re, statistics, glob
D = sys.argv[1]
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
M = json.load(open(R + '/eval/meko-with-without.json'))
issues = sorted({r['issue'] for r in M['rows']})
calls = {}
for f in sorted(glob.glob(D + '/llm/*.out.jsonl')):
    b = os.path.basename(f)
    if b.startswith('baseline') or 'premature' in b or b == 'gen1.out.jsonl': continue
    for l in open(f):
        x = json.loads(l); n = int(x['id'].split('|')[0]); u = x.get('usage') or {}
        tok = sum(u.get(k, 0) for k in ('input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'))
        calls.setdefault(n, []).append({'file': os.path.basename(f), 'tokens': tok, 'ms': x.get('ms', 0)})
S = json.load(open(D + '/state.json'))
rows = []
for n in issues:
    A = S['att'][str(n)]
    run_s = 0; runs = 0
    for a in A:
        for rel, out in (a.get('out') or {}).items():
            m = re.search(r'HARNESS_META release=\S+ rc=\S+ secs=(\d+)', out or '')
            if m: run_s += int(m.group(1)); runs += 1
    c = calls.get(n, [])
    rows.append({'issue': n, 'attempts': len(A), 'model_calls': len(c), 'model_tokens': sum(x['tokens'] for x in c), 'model_s': round(sum(x['ms'] for x in c) / 1000, 1),
                 'release_runs': runs, 'run_s': run_s, 'steps': len(c) + runs, 'pairs_answered_on_repeat': sum(1 for r in M['rows'] if r['issue'] == n)})
med = lambda k: statistics.median(r[k] for r in rows)
out = {'what': __doc__.split('usage:')[0].strip().replace('\n', ' '), 'n_issues': len(rows), 'n_pairs': M['n_pairs'],
  'first_time': {'median_model_tokens': med('model_tokens'), 'median_model_calls': med('model_calls'), 'median_release_runs': med('release_runs'),
                 'median_steps': med('steps'), 'median_seconds': round(statistics.median(r['model_s'] + r['run_s'] for r in rows), 1),
                 'note': 'seconds = model latency + script run time on the builds; installing and starting each release build is not counted'},
  'repeat': {'model_tokens': M['with_meko']['model_tokens'], 'steps': 2, 'steps_are': 'conversation_create, then the Learning read (memory_get_by_id or memory_get_all(promoted))',
             'median_seconds': round(M['meko_read_ms_median'] / 1000, 2), 'accuracy': M['with_meko']['accuracy']},
  'rows': rows}
print(json.dumps(out, indent=1))
