# Pre-registered: a better model-free pick for a pasted report while the model is paused?

Written 2026-12-17T22:10Z, committed and pushed before the count below is run. No new searches: the rows already on disk are used.

## Why
While live model checks are paused, a pasted report gets "Meko's best match: #N (no model check)" only when Meko
memory_search and Meko knowledgebase_search both rank the same proven issue first (rule R0, eval/prereg-meko-agree.md:
offered on 12 of 153 queries, right on 10 of 12). A judge pasted a clear duplicate-keys-under-BNL report: #35565 was
first in the Meko knowledge base and in the keyword index, #33788 first in memory_search, so R0 offered nothing. This
test asks whether another rule that needs no model offers more right answers without losing precision.

## Data (not made for this test)
- eval/match/rows.jsonl: the 153 queries of the report-matching test (eval/prereg-match.md, run 2026-12-12). Each query is
  a YugabyteDB release-note line with issue numbers removed; the label is the issue the line was filed under.
- Per row: `meko` = the first 5 distinct issues of memory_search (limit 10) and `kb` = the distinct issues of
  knowledgebase_search (limit 5), both recorded on 2026-12-12.
- `kw` = the live keyword index, recomputed with no network by eval/match_rule.py exactly as lib/vt.mjs builds it:
  BM25 (lib/bm25.mjs, k1 1.2, b 0.75, same tokenizer and stop words) over every issue in data/proofs.json at this commit
  that has a proof (a control: BUG on one build, OK on another; not a feature request), document text = title + " " +
  title + " " + signature, query = the row's query, first 5. (The rows' own `keyword` column is BM25 over Learning texts,
  which is not what the live path uses; it is reported as a sensitivity check only.)

## Definitions
- first(list) = the list's first issue if it is not a feature request (lib/scope.mjs), else none (as lib/vt.mjs).
- proven bug = has a control in data/proofs.json at this commit and is not a feature request.
- RRF = reciprocal rank fusion over the three lists (meko, kb, kw): score = sum of 1/(60 + rank) over the lists an issue
  is in; feature requests dropped; ties by number of lists, then first seen (as lib/vt.mjs).

## Rules (each offers at most one issue; right = it equals the row's label)
- R0 (current): first(meko) == first(kb), a proven bug.
- R1 (two of three agree): at least two of first(meko), first(kb), first(kw) are the same issue, a proven bug.
- R2 (knowledge base and keyword agree): first(kb) == first(kw), a proven bug.
- R3 (fused top 1 with a margin): the RRF top 1 is a proven bug found by at least 2 of the 3 lists, and the RRF second
  is found by fewer lists than it.

## Metrics
- Per rule: offered, right, precision = right / offered with a Wilson 95% interval, right / 153.
- R0 must reproduce 12 offered / 10 right (it uses only recorded columns); if not, the difference is reported.
- Sensitivity only: R1, R2, R3 again with the rows' recorded `keyword` column in place of kw.

## Decision (fixed now)
- A rule is eligible if its precision is at least 10/12 (0.8333, R0's) and it has more right offers than R0 (10).
- Pick the eligible rule with the most right offers; ties: higher precision, then the order R1, R2, R3.
- If none is eligible, keep R0 and say so.
- One run of `python3 -I eval/match_rule.py`; its output goes to eval/match-rule/result.json as it is. No tuning after.
- Picking the best of three rules on the same 153 rows favours the winner a little; the result says so.

## Known differences from the live path
- Live memory_search asks for 5 results, the test asked for 10 (the first distinct issue can differ on ties).
- Meko's index and the proofs (AMP vt_proofs overlays data/proofs.json) have grown since 2026-12-12, so live rankings can differ.
