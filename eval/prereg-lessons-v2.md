# Pre-registration: prover lessons, second test (lessons v2, held-out issues)

Written before either arm ran (this file's commit time is the proof). It follows eval/prereg-lessons.md, whose test came out negative: lessons on 46 vs off 58 correct proven pairs, 95% CI of the difference [-30, 7]. That result stands and is reported as it is.

**Why a second test.** Reading the first test's runs, 4 of the 18 lessons tell the prover to declare a bug "not reproducible" (bugs needing server gflags, concurrent sessions, CLI tools, PITR). With them, the prover gave up on issues it could have proven. This test removes those 4 and keeps the other 14 word for word. The choice was made after seeing the first test, so the first test's 45 issues cannot be used again.

**Held out.** The 45 issues and 148 (issue, release) pairs of the hybrid test (up3/baseline/hybrid/sample.json, seed 20261212). None of them was in the lesson source (corpus/s0-s3, demo, queue) or in the first lessons test. Labels are YugabyteDB's own release notes.

**Arms.** Same as the first test: same issues and releases, same model (claude-sonnet-4-6, temperature 0), same harness and judge prompt; only attempt 1 is scored. Arm **on** puts the 14 lessons (read from Meko Collective Memory, file sha256 0426227a51d4986433ae91c14ee75327556d393c1037641068b0f17d20ea8ce8) at the top of the script-writing prompt; arm **off** does not. The judge never sees the lessons.

**Primary metric.** Pairs where attempt 1 is PROVEN and matches the release-note label. A 150 s timeout counts as not proven.
**Secondary.** Issues whose attempt 1 ran as intended; wrong proofs.
**Statistics.** Difference on - off, 95% CI by bootstrap over issues (10,000 resamples, seed 7).
**Call.** Lessons v2 help if the CI of the primary difference is above 0. Both tests are reported in the README, whatever this one shows.
