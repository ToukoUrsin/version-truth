# Pre-registered: do the run verdicts depend on the release names?

Written 2026-12-12T10:45Z, committed and pushed before the blind calls run.

## Concern
The judge that reads each run's output also reads the issue thread, which can say which release fixed the bug. Its verdicts could follow that text instead of the output.

## Test
- Inputs: every final judge call of the batch prover (retry=false, with verdicts) in the run folders behind data/proofs.json.
- Blind copy of each prompt: every release under test gets a random code (build-A, build-B, ...), the output sections are shuffled, the reference run is called "newest release", and every other version string anywhere (thread, scripts, outputs, system prompt) becomes [version]. The call is told no attempts are left.
- Same model (claude-sonnet-4-6), temperature 0, one call per prompt, no retries on content.
- Compare each (issue, release) verdict, blind vs original.

## Reported
- Agreement on the pairs the original called BUG or OK: share where the blind verdict is the same.
- Flips BUG->OK, OK->BUG, and to NA/UNCLEAR, each counted.
- No threshold is tuned after the run; all rows go to eval/blind/rows.jsonl.
