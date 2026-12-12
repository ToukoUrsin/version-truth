# Pre-registered: does Meko's search find the right proof from a plain-language report?

Written 2026-12-12T10:37Z, committed and pushed before any query below is run.

## Question
When someone describes a bug in their own words (no issue number), does Meko's memory_search put the right proven issue in front of the agent more often than a keyword index over the same text?

## Queries and labels (not made by this build)
- One query per proven issue (current Learning, not in NOT_BUGS) that has a fix line in YugabyteDB's own release notes (eval/cases.jsonl `source`, notes at commit 0762b425de56083ece083c724431195187059169).
- Query = that release-note line, written by Yugabyte, with every issue tag, link and number of 4+ digits removed. Lines that list more than one issue, or have under 25 characters left, are dropped.
- Label = the issue the line was filed under. No query text is edited by hand or by a model.

## Systems
- A (Meko): memory_search(query, limit 10) on the datapack, results mapped to issue numbers (metadata.issue, else "yugabyte-db #N" in the text), first 5 distinct issues kept.
- B (keyword, fair baseline): BM25 (lib/bm25.mjs) over learningText() of the same current Learnings, first 5 distinct issues.
- C (product): A's issues, then knowledgebase_search(limit 5) issues, then B's, deduplicated, as the live pasted-report path builds them (first 10).

## Metrics
- Primary: hit@5, A vs B, paired, with a 10,000-sample bootstrap 95% CI on the difference (seed 7).
- Secondary: hit@1 for A and B; hit@10 for C.
- No retries, no query rewriting, no tuning after the run. Every row is written to eval/match/rows.jsonl. If Meko errors on a query, the query counts as a miss for A and C.
