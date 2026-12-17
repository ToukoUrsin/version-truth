# Pre-registered: when both Meko searches put the same proven issue first, how often is it the right one?

Written 2026-12-17T21:16Z, committed and pushed before the count below is run. No new searches: the rows already on disk are used.

## Why
While live model checks are paused (the demo's model budget is used up), a pasted report gets no model match. The app now
offers "Meko's best match: #N (no model check)" when Meko memory_search and Meko knowledgebase_search both rank the same
proven issue first (lib/vt.mjs, `meko_best_match`). This measures how often that offer is made and how often it is right.

## Data (not made for this test)
- eval/match/rows.jsonl: the 153 queries of the report-matching test (eval/prereg-match.md, run 2026-12-12). Each query is
  a YugabyteDB release-note line with issue numbers removed; the label is the issue the line was filed under.
- Per row: `meko` = the first 5 distinct issues of memory_search (limit 10), `kb` = the distinct issues of
  knowledgebase_search (limit 5), both recorded on 2026-12-12.

## Rule (same as the live code)
- Offered when `meko[0]` exists, `kb[0]` exists, `meko[0] == kb[0]`, and that issue is a proven bug issue in
  data/proofs.json at this commit: it has a control (BUG on one build, OK on another) and is not a feature request
  (lib/scope.mjs: labels kind/enhancement or kind/new-feature without kind/bug or kind/failing-test; or #29831).
- Right when the offered issue equals the row's label.

## Metrics
- offered: rows offered / all rows.
- precision: right / offered, with a Wilson 95% interval.
- For reference only: Meko memory_search's own first result over all rows (hit@1, already published as match.hit1_meko).
- No tuning after the count: one run of eval/meko_agree.py, its output written to eval/meko-agree/result.json as it is.

## Known differences from the live path
- Live memory_search asks for 5 results, the test asked for 10 (the first distinct issue can differ when results tie).
- Meko's index has grown since 2026-12-12 (more Learnings), so live rankings can differ from these rows.
