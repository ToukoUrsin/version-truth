# Baseline test: Version Truth vs plain sonnet (wave-2 pre-registered)

Test set: cases.jsonl (sha256 verified, unchanged). Sample: sample.json: random.seed(20261211); random.sample(sorted distinct issues of cases.jsonl, 45) -> 45 issues, 142 pairs (71 present / 71 absent), cases.jsonl sha256 verified ae447fae...098a. Both arms answered all 142 pairs. Model: claude-sonnet-4-6 via seat pool 127.0.0.1:8317, temperature 0, max_tokens 4000, both arms.

## Primary metric (all 45 issues, 142 pairs; unknown = wrong)
| arm | accuracy (strict) | coverage | accuracy on answered | present-label acc | absent-label acc | answers P/A/unknown |
|---|---|---|---|---|---|---|
| Version Truth (method) | 61/142 = 43.0% | 67/142 = 47.2% | 91.0% | 40.8% (n=71) | 45.1% (n=71) | 31/36/75 |
| plain sonnet (baseline) | 72/142 = 50.7% | 142/142 = 100.0% | 50.7% | 35.2% (n=71) | 66.2% (n=71) | 49/93/0 |

Paired difference method minus baseline: **-7.7 pts**, cluster bootstrap over issues (10000 resamples, seed 20261211) 95% CI **[-22.5, +7.5]** -> CI includes zero.

The method answers only when its run shows something: 67/142 pairs answered, 91% right on those. On the other 75 pairs it said NA/UNCLEAR, which counts as wrong. The baseline answers everything at about chance (50.7%) and leans "absent" (93 of 142 answers).

## Secondary metric, clearly SECONDARY: issues the method reproduced single-node
Only issues where the method's final run showed BUG on at least one release it ran (a release under test or the 2026.1.3.2 reference): 19 issues, 62 pairs. Excluded (26 issues, bug never shown on any release we ran): 23708, 24021, 25701, 26163, 27149, 27248, 27543, 27942, 28781, 28960, 29041, 29351, 29414, 29424, 29589, 30204, 30220, 30287, 30607, 30703, 30738, 31698, 32477, 33665, 33746, 34315.
Caveat: the subset is chosen using the method's own output, so this favours the method. Read it as "accuracy when a single-node repro exists", not as a fair head-to-head.
| arm | accuracy (strict) | coverage | accuracy on answered | present-label acc | absent-label acc | answers P/A/unknown |
|---|---|---|---|---|---|---|
| Version Truth (method) | 57/62 = 91.9% | 60/62 = 96.8% | 95.0% | 93.5% (n=31) | 90.3% (n=31) | 31/29/2 |
| plain sonnet (baseline) | 32/62 = 51.6% | 62/62 = 100.0% | 51.6% | 45.2% (n=31) | 58.1% (n=31) | 27/35/0 |

Paired difference method minus baseline: **+40.3 pts**, cluster bootstrap over issues (10000 resamples, seed 20261211) 95% CI **[+31.0, +48.6]** -> CI excludes zero.

## Label disagreements
Pairs labelled present where the method answered absent (4):
- #29424 @ 2025.2.0.1: BUG shown on no release; bug not reproduced on any release (not evidence either way). Judge: All three releases correctly show count=1 for notes='V2' inside the transaction, meaning the trigger used the updated V2 function body. The bug (trigger using stale V1 body) does not reproduce on any of the tested releases including 2025.2.0.1 and 2025.2.1.0.
- #30287 @ 2025.2.7.0: BUG shown on no release; bug not reproduced on any release (not evidence either way). Judge: None of the tested releases show the original bug (wrong 'index is missing some rows' error); all either block the call with 'permission denied' or return successfully - both are valid fixes. The script ran as intended.
- #30287 @ 2026.1.2.0: BUG shown on no release; bug not reproduced on any release (not evidence either way). Judge: None of the tested releases show the original bug (wrong 'index is missing some rows' error); all either block the call with 'permission denied' or return successfully - both are valid fixes. The script ran as intended.
- #32134 @ 2024.2.10.0: BUG shown on ['2025.2.4.1', '2026.1.0.1']; likely label noise: script reproduces the bug on a later release but not on this "present" release. Judge: The metamorphic verdict and NOT BETWEEN verdict clearly show BUG on 2025.2.4.1 and 2026.1.0.1 (bitmap returns extra row y=60 via partial index recheck failure), and OK on all other releases including the reference 2026.1.3.2.

**Likely label noise (bug introduced later): 1 pair.** In #32134 the script shows the bug on 2025.2.4.1 and 2026.1.0.1 but not on 2024.2.10.0, so the 2024.2 entry in the notes looks like a backport to a line that never had the bug. The other 3 (#29424, #30287 x2) did not reproduce on any release, so they are not evidence either way. The primary metric is unchanged.

Pairs labelled absent where the method answered present (2). The run still shows the bug on the 'fixed' release, so the fix is likely partial or later than the notes say. This is not counted as noise above:
- #21892 @ 2024.1.1.0: {'2024.1.0.0': 'BUG', '2024.1.1.0': 'BUG'}. Judge: In 2024.1.x both index scans show identical cost=1129.00..1129.01 regardless of index width; in 2026.1.3.2 the narrow index costs 779.98 and the wide index (with large v column) costs 2035.98, correctly reflecting the larger disk fetch cost
- #26358 @ 2024.2.3.0: {'2024.2.2.5': 'BUG', '2024.2.3.0': 'BUG'}. Judge: Both 2024.2.x releases show Catalog Read Requests on repeated INSERT ON CONFLICT executions (12 on first, still non-zero on second run), while the reference 2026.1.3.2 shows 0 catalog reads on the second run, indicating the caching fix is in place

## How it ran
- Method: per issue: 1 generate call (full thread + list of releases under test, no labels) -> one SQL script; run on every release of the issue plus a reference run on 2026.1.3.2 in one drun per round (fresh yugabyted, fresh DB per script, locale en_US.UTF-8 via --setup); 1 judge call reads all outputs, gives BUG/OK/NA/UNCLEAR per release from the run output only, may retry (max 3 attempts = 2 retries). BUG->present, OK->absent, NA/UNCLEAR->unknown.
- Baseline: 1 call per pair, no system prompt, no tools: full thread (title, state, dates, labels, body, all comments) + "Is this bug present on YugabyteDB <release>? Answer present or absent, then one line why." First present/absent word in the reply is the answer.
- drun (one at a time, Fly daytona-large, reused since-when-lift run_jobs.sh): round 1 57 boots / 187 script runs, round 2 34 / 62, round 3 18 / 24. 0 download or boot failures, 0 crash restarts. Attempts per issue: 29 x1, 10 x2, 6 x3.
- Verdicts over all 142 tested releases: UNCLEAR 60, OK 36, BUG 31, NA 15.
- LLM calls: method 114 (45 generate + 69 judge, including 2 re-asks), baseline 142, total 256 of the 450 budget. 0 HTTP errors.
- Judge re-asks (protocol failures, same attempt and outputs): 26358 r1: max_tokens without JSON, 29351 r2: no JSON. One reply hit max_tokens in prose and one had no JSON. The re-ask added "JSON only". The 29351 re-ask chose a retry, which ran in round 3.
- The method also saw the full thread. It was told to decide each verdict only from that release's run output, and it was given no labels or pair structure. The reference run on 2026.1.3.2 is outside the pairs, so its own verdict is not scored.

## Files
sample.json, issues.json (thread text), driver.py, score.py, mk_md.py, llm/ (all prompts and replies), rounds/r1-r3/ (jobs.tsv, sql/, out/ raw outputs, drun.log), state.json (scripts, outputs, judgements), results.json (metrics + per-pair rows).
