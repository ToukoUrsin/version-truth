# Pre-registered test: Version Truth "proven or flagged" vs plain sonnet (hybrid)

Pre-registration: ../prereg-hybrid.md, sha256 2afc45cc76d6c39448662991118ce3998c1fbaa8336f44202ade31fd954b534f (matches ../committed.txt). Test set ../cases.jsonl sha256 ae447faef93f5402f0ed7a8771d5b6e54142e41d4a1af29f86cf10df9d12098a (verified). Sample: sample.json, random.seed(20261212); random.sample(sorted(distinct issue numbers in cases.jsonl minus the 45 issues of up3/baseline/sample.json), 45) -> 45 issues, 148 pairs; written before any arm ran.
**Time-limit fallback: the scored sample is the first 30 issues in draw order (102 pairs).** Issues 31-45 are not scored, even where final. Round 3 was stopped by the time limit before drun copied its outputs back, so 6 of the 30 issues (35832, 31861, 30038, 29260, 27602, 29669) never got a final method verdict. Every pair of those issues is UNPROVEN and takes the plain sonnet answer.

## Primary metric (pre-registered): strict accuracy over all pairs of the 30 issues
| arm | accuracy (strict) | present-label acc | absent-label acc | answers P/A/unknown |
|---|---|---|---|---|
| Product (proven or flagged) | 70/102 = 68.6% | 62.7% (n=51) | 74.5% (n=51) | 45/57/0 |
| Baseline (plain sonnet) | 50/102 = 49.0% | 51.0% (n=51) | 47.1% (n=51) | 53/49/0 |

Product minus baseline: **+19.6 pts**, issue-cluster bootstrap 95% CI **[+9.8, +29.4]** (10000 resamples, seed 20261212). Pass rule (CI excludes zero and difference > 0): **PASS**.

## Secondary (reported, not the pass rule)
- PROVEN answers (run showed BUG/OK): 48/55 = 87.3% right; coverage 55/102 = 53.9%. Baseline on the same pairs: 28/55 = 50.9%.
- UNPROVEN answers (run gave NA/UNCLEAR or never reached a final verdict; product used the plain sonnet answer): 22/47 = 46.8%.
- Method alone, unknown counted wrong (the first test's rule): 48/102 = 47.1%.
- Verdicts over scored pairs: {'BUG': 26, 'MISSING': 20, 'NA': 11, 'OK': 29, 'UNCLEAR': 16}. Attempts per issue: {'1': 20, '2': 4, '3': 0}.

## Deviations from the pre-registration
- Sample size: the prereg scores all 45 drawn issues (148 pairs). Because of the time limit only the first 30 issues in draw order (102 pairs) are scored. The cut is by draw order, not by outcome. Issues 31-45 are left out even when final (10 are final: 30062, 32941, 33699, 31997, 25711, 26717, 30380, 22028, 32017, 30141). Rounds 2-3 never ran for the 5 issues outside the first 30 that asked for a retry (28235, 29198, 26385, 21878, 32524).
- Retries cut short: the prereg allows up to 2 retries per issue. Round 3 (the second retry for 35832, 31861, 30038, 29260, 27602, 29669) started at 13:32Z on Fly machine 8e2440f72310d8. The time limit stopped it at 13:36Z, after 5 of 26 script runs and before drun copied anything back: rounds/r3 has no out/ and drun.log ends without 'done'. No round-3 output exists to judge, so the round-3 judge was not run (0 calls; running it would repeat the premature round-2 error) and no new drun was started. All pairs of these 6 issues are UNPROVEN and take the plain sonnet answer. In all 6 the round-2 judge said ran_as_intended=false and asked for a retry, so no attempt had proven anything. (31861's round-2 judge did write BUG for 2025.2.4.0, but it flagged its own self-check as wrong and asked for a retry, so that is not a final verdict.)
- Scorer change: score_hybrid.py first scored the longest prefix of final issues in draw order (here the first 4). It now fixes the scored set to the first 30 issues and treats non-final issues as UNPROVEN. The original is kept as score_hybrid.orig.py. mk_results.py changed only in the fallback sentence and this section (original: mk_results.orig.py).
- Protocol re-asks not covered by the prereg (see How it ran): 7 generate replies and 1 judge reply had no parseable JSON and were re-asked once with a JSON-only line. 1 generate reply (#21878, outside the scored 30) hit max_tokens twice and ran a placeholder script. 10 premature round-2 judge calls were thrown away and re-run on the real outputs.
- Bootstrap seed 20261212 (the prereg names no seed; this is the sample seed).
- Harness: drun --setup installs the locales package when it is missing (rounds/setup.sh). The model under test, its prompts and the answer rule are unchanged.

## How it ran
- Arms and prompts: driver.py, llm.mjs and run_jobs.sh are byte copies of ../ (the first run); issues.py and prep.py differ only in the output dir, seed and the exclusion of the 45 first-run issues. Baseline: one plain sonnet call per pair, no system prompt, same prompt text as ../llm/baseline.in.jsonl. Method: 1 generate call per issue -> one SQL script from the thread, run on every release of the issue plus a reference run on 2026.1.3.2, judge call per attempt (BUG/OK/NA/UNCLEAR per release from its own output), up to 3 attempts. Product = method answer when BUG/OK (PROVEN), else the plain sonnet answer for that pair (UNPROVEN).
- Generate-call protocol failures: 7 of 45 generate replies had no parseable JSON (6: two JSON blocks or analysis around it; 1, #21878, hit max_tokens). As in the first run's judge re-asks, those 7 were re-asked once with "IMPORTANT: reply with the JSON object only" appended (llm/gen2.*; llm/gen.out.jsonl = original 45 + 7 re-asks, originals kept in llm/gen1.out.jsonl). 6 parsed; #21878 hit max_tokens again, so its attempt 1 ran the driver's placeholder script (SELECT 1 AS agent_output_unparseable) and the judge saw that.
- Judge protocol failure: #27602 round-1 judge reply had no parseable JSON; re-asked once with the same JSON-only line (llm/r11-judge.*); it asked for a retry.
- Time-limit fallback: round 1 (all 45 issues, 60 releases, 192 runs) took 73 min of drun (11:43-12:56Z) on one Fly daytona-large machine (4 vCPU / 7 GB). To finish within the time limit, rounds 2-3 ran only for the retried issues among the first 30 in draw order (driver_first30.py = driver.py with ORDER cut to 30). The 5 issues outside the first 30 that asked for a retry in round 1 (28235, 29198, 26385, 21878, 32524) were not continued, so the scored sample is the first 30 issues in draw order (issues 31-45 are not scored even where final).
- Operator error, fixed: the round-2 judge was first run before drun had copied its outputs back (all 10 prompts said "HARNESS: no output file"). Those 10 calls were discarded (llm/r2-judge.premature.*), state was reverted, and the judge re-ran on the real outputs. Not counted in the method call total below; counted in the LLM budget.
- drun --setup installs the locales package when missing before generating en_US.UTF-8 (rounds/setup.sh); the first run's machine had locale-gen already. One drun per round, one at a time, all pairs of a release in that round's drun.
- Bootstrap seed 20261212 (the prereg names no seed; this is the sample seed).

LLM calls: method 108, baseline 148, HTTP errors 0. Model claude-sonnet-4-6 via seat pool, temperature 0, max_tokens 4000.

## Files
sample.json, prep.py, issues.py, issues.json, driver.py (unchanged copy), driver_first30.py, llm.mjs, run_jobs.sh, score_hybrid.py, mk_results.py, llm/ (all prompts and replies), rounds/ (jobs, sql, raw outputs, drun logs), state.json, results.json (metrics + per-pair rows with PROVEN/UNPROVEN marks).
