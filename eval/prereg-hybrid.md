# Pre-registration: Version Truth "proven or flagged" (2026-12-11 11:40Z)
Written before any run on this sample. Test set: up3/baseline/cases.jsonl (hash ae447faef93f5402f0ed7a8771d5b6e54142e41d4a1af29f86cf10df9d12098a, public release-note labels).
Sample: python random.seed(20261212); from the sorted distinct issue numbers in cases.jsonl EXCLUDING the 45 issues in up3/baseline/sample.json, draw 45 issues; use all their pairs.
Arms:
- Baseline: one plain sonnet call per pair, the same prompt as up3/baseline (full issue thread + release, "present or absent").
- Product ("proven or flagged"): the Version Truth method from up3/baseline (repro script from the reporter's SQL run on the labelled release's real tarball, up to 2 retries). When the run proves present/absent, that is the answer, marked PROVEN. When the run gives unknown, the product falls back to the same plain sonnet answer, marked UNPROVEN.
Primary metric: strict accuracy over all pairs, product minus baseline, issue-cluster bootstrap 95% CI, 10,000 resamples. Pass = CI excludes zero and difference > 0.
Secondary (reported, not the pass rule): accuracy of PROVEN answers and their coverage; accuracy of UNPROVEN answers.
Motivation (post hoc from the first sample, not a claim): the method was 91.0% right on the 47% it proved, the plain model 50.7% overall.
