#!/usr/bin/env python3
"""eval/prereg-match-rule.md: model-free rules that offer one issue for a pasted report, counted on eval/match/rows.jsonl.
python3 -I eval/match_rule.py   (no network, no keys; reads eval/match/rows.jsonl and data/proofs.json)"""
import json, math, os, re
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
rows = [json.loads(l) for l in open(os.path.join(R, 'eval/match/rows.jsonl'))]
P = json.load(open(os.path.join(R, 'data/proofs.json')))['proofs']
NOT_BUGS = {29831}
def not_bug(n):
    if int(n) in NOT_BUGS: return True
    ls = (P.get(str(n)) or {}).get('labels') or []
    if 'kind/bug' in ls or 'kind/failing-test' in ls: return False
    return any(l in ('kind/enhancement', 'kind/new-feature') for l in ls)
def proven_bug(n):
    p = P.get(str(n))
    if not p or not_bug(n): return False
    return set((p.get('proven') or {}).values()) == {'BUG', 'OK'}
# lib/bm25.mjs, same tokenizer, stop words and parameters
STOP = set('the a an and or of to in on for is are was were be been with when while this that it its at by from as not no but if then than into via can could should would will we i you they he she our your their there here have has had do does did so such also only just any all some more most other over under up down out about after before between both each few how what which who why where yb yugabyte yugabytedb issue description type please confirm sensitive information jira link db'.split(' '))
def tok(s): return [t for t in re.findall(r'[a-z0-9_]{2,}', str(s).lower()) if t not in STOP]
class BM25:
    def __init__(self, docs, k1=1.2, b=0.75):
        self.k1, self.b, self.docs, self.tf, self.df = k1, b, docs, [], {}
        total = 0
        for d in docs:
            t = tok(d['text']); total += len(t); m = {}
            for x in t: m[x] = m.get(x, 0) + 1
            self.tf.append((m, len(t)))
            for x in m: self.df[x] = self.df.get(x, 0) + 1
        self.avg = total / max(1, len(docs)); self.N = len(docs)
    def search(self, q, k=5):
        qt = list(dict.fromkeys(tok(q))); sc = []
        for i, (m, ln) in enumerate(self.tf):
            s = 0.0
            for t in qt:
                f = m.get(t)
                if not f: continue
                df = self.df[t]; idf = math.log(1 + (self.N - df + 0.5) / (df + 0.5))
                s += idf * f * (self.k1 + 1) / (f + self.k1 * (1 - self.b + self.b * ln / self.avg))
            if s > 0: sc.append((s, i))
        sc.sort(key=lambda x: -x[0])
        return [self.docs[i]['n'] for _, i in sc[:k]]
# the live keyword index (lib/vt.mjs localIndex): issues with a proof, title + title + signature, in issue order
live = [int(k) for k in sorted(P, key=int) if proven_bug(k)]
IDX = BM25([{'n': n, 'text': P[str(n)]['title'] + ' ' + P[str(n)]['title'] + ' ' + (P[str(n)].get('signature') or '')} for n in live])
def first(lst):
    return lst[0] if lst and not not_bug(lst[0]) else None
def rrf(lists):
    by = {}
    for li, lst in enumerate(lists):
        rank = 0
        for n in lst:
            if n in by and li in by[n]['src']: continue
            rank += 1
            if n not in by: by[n] = {'n': n, 'src': set(), 'score': 0.0, 'first': len(by)}
            by[n]['src'].add(li); by[n]['score'] += 1 / (60 + rank)
    c = [x for x in by.values() if not not_bug(x['n'])]
    c.sort(key=lambda x: (-x['score'], -len(x['src']), x['first']))
    return c
def rules(r, kw):
    a, b, c = first(r['meko']), first(r['kb']), first(kw)
    out = {}
    out['R0'] = a if a is not None and a == b and proven_bug(a) else None
    firsts = [x for x in (a, b, c) if x is not None]
    two = [x for x in set(firsts) if firsts.count(x) >= 2]
    out['R1'] = two[0] if two and proven_bug(two[0]) else None
    out['R2'] = b if b is not None and b == c and proven_bug(b) else None
    f = rrf([r['meko'], r['kb'], kw])
    out['R3'] = f[0]['n'] if f and proven_bug(f[0]['n']) and len(f[0]['src']) >= 2 and (len(f) == 1 or len(f[1]['src']) < len(f[0]['src'])) else None
    return out
def wilson(k, n, z=1.96):
    if not n: return [None, None]
    ph = k / n; d = 1 + z * z / n; c = ph + z * z / (2 * n); h = z * math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n))
    return [round((c - h) / d, 4), round((c + h) / d, 4)]
def count(kwcol):
    res = {k: {'offered': 0, 'right': 0, 'wrong': []} for k in ('R0', 'R1', 'R2', 'R3')}
    for r in rows:
        kw = IDX.search(r['query'], 5) if kwcol == 'live' else r['keyword']
        for k, v in rules(r, kw).items():
            if v is None: continue
            res[k]['offered'] += 1
            if v == r['issue']: res[k]['right'] += 1
            else: res[k]['wrong'].append({'issue': r['issue'], 'offered': v})
    for k, x in res.items():
        x['precision'] = round(x['right'] / x['offered'], 4) if x['offered'] else None
        x['precision_ci95'] = wilson(x['right'], x['offered'])
        x['right_share'] = round(x['right'] / len(rows), 4)
    return res
main = count('live'); sens = count('recorded')
BAR = 10 / 12
elig = [k for k in ('R1', 'R2', 'R3') if main[k]['offered'] and main[k]['right'] / main[k]['offered'] >= BAR - 1e-9 and main[k]['right'] > main['R0']['right']]
order = {'R1': 0, 'R2': 1, 'R3': 2}
pick = sorted(elig, key=lambda k: (-main[k]['right'], -(main[k]['right'] / main[k]['offered']), order[k]))[0] if elig else 'R0'
out = {'what': 'eval/prereg-match-rule.md', 'rows': len(rows), 'live_index_issues': len(live), 'rules': main,
       'sensitivity_recorded_keyword_column': {k: {kk: v[kk] for kk in ('offered', 'right', 'precision')} for k, v in sens.items()},
       'r0_reproduces_12_10': main['R0']['offered'] == 12 and main['R0']['right'] == 10, 'eligible': elig, 'picked': pick,
       'note': 'picked by the pre-registered decision; choosing the best of three rules on the same rows favours the winner a little'}
os.makedirs(os.path.join(R, 'eval/match-rule'), exist_ok=True)
json.dump(out, open(os.path.join(R, 'eval/match-rule/result.json'), 'w'), indent=1)
print(json.dumps({k: (v['offered'], v['right'], v['precision']) for k, v in main.items()}), 'picked', pick)
