#!/usr/bin/env python3
"""eval/prereg-meko-agree.md: count how often both Meko searches rank the same proven issue first, and how often it is right.
python3 -I eval/meko_agree.py   (no network, no keys; reads eval/match/rows.jsonl and data/proofs.json)"""
import json, math, os
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rows = [json.loads(l) for l in open(os.path.join(R, 'eval/match/rows.jsonl'))]
P = json.load(open(os.path.join(R, 'data/proofs.json')))['proofs']
NOT_BUGS = {29831}
def not_bug(n):
    if n in NOT_BUGS: return True
    ls = (P.get(str(n)) or {}).get('labels') or []
    if 'kind/bug' in ls or 'kind/failing-test' in ls: return False
    return any(l in ('kind/enhancement', 'kind/new-feature') for l in ls)
def proven_bug(n):
    p = P.get(str(n))
    if not p or not_bug(n): return False
    return set((p.get('proven') or {}).values()) == {'BUG', 'OK'}
def wilson(k, n, z=1.96):
    if not n: return [None, None]
    ph = k / n; d = 1 + z * z / n; c = ph + z * z / (2 * n); h = z * math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n))
    return [round((c - h) / d, 4), round((c + h) / d, 4)]
offered = [r for r in rows if r['meko'] and r['kb'] and r['meko'][0] == r['kb'][0] and proven_bug(r['meko'][0])]
right = [r for r in offered if r['meko'][0] == r['issue']]
out = {'what': 'eval/prereg-meko-agree.md', 'rows': len(rows), 'offered': len(offered), 'offered_share': round(len(offered) / len(rows), 4),
       'right': len(right), 'precision': round(len(right) / len(offered), 4) if offered else None, 'precision_ci95': wilson(len(right), len(offered)),
       'meko_hit1_all_rows': sum(1 for r in rows if r['meko'] and r['meko'][0] == r['issue']),
       'wrong': [{'issue': r['issue'], 'offered': r['meko'][0]} for r in offered if r['meko'][0] != r['issue']]}
os.makedirs(os.path.join(R, 'eval/meko-agree'), exist_ok=True)
json.dump(out, open(os.path.join(R, 'eval/meko-agree/result.json'), 'w'), indent=1)
print(json.dumps(out))
