# Pre-registration: do prover lessons from team memory make first attempts better?

Written before either arm ran (this file's commit time is the proof).

**Question.** Repro agents fail often on their first script (in the earlier batches, 93 of 195 first attempts did not run as intended). A lead agent read those 93 failures and wrote 18 lessons. They were stored as Meko memories and promoted to Collective Memory (by the build agent, Claude, which says so in the log). Does a prover that reads those lessons from Collective Memory before writing its script do better on its **first** attempt?

**Held out.** The lessons were made only from batches corpus/s0-s3, corpus/demo and the queue batches. The test is the 45 issues and 142 (issue, release) pairs of the headline test (baseline), whose issues were excluded from the lesson source. Labels are YugabyteDB's own release notes (present / absent per release), not made by this build.

**Arms.** Same 45 issues, same releases, same model (claude-sonnet-4-6, temperature 0), same harness, same judge prompt. The only difference: arm **on** puts the 18 lessons, read back from Meko Collective Memory (`scripts/lessons.mjs get`), at the top of the script-writing prompt. Arm **off** does not. The judge that reads the runs never sees the lessons. Only attempt 1 is scored (no retries).

**Primary metric.** Pairs (of 142) where attempt 1 is PROVEN (BUG or OK on that release) and matches the release-note label (BUG = present, OK = absent). A run that hit the 150 s timeout counts as not proven.
**Secondary.** Issues whose attempt 1 ran as intended (judge), of 45. Wrong proofs: PROVEN pairs that contradict the label (lower is better).
**Statistics.** Difference on - off, 95% CI by bootstrap over issues (10,000 resamples, seed 7).
**Call.** Lessons help if the CI of the primary difference is above 0. Whatever the result, it is reported in the README.
