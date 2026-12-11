Version Truth: give it a yugabyte-db issue (number, link or a pasted report) and the release you run, and it tells you if the bug is in that release. Proven, or flagged.

Live: https://version-truth-yb.fly.dev

PROVEN means an agent ran a script built from the reporter's own SQL (plus a self-check) on that exact YugabyteDB release build (the public tarball) and a judge read the output. You see the run log, the script, and a release strip of every build it ran on, with the fix window ("fixed on the 2024.2 line between 2024.2.2.5 and 2024.2.3.0"). Anything not run yet is UNPROVEN: the model's guess, clearly flagged, plus a prover job queued for that release.

Proofs are Meko Learnings. The prover agent writes each one as private memory, with the script and run logs as artifacts. A human approves it on the curator page (memory_promote) and it enters Collective Memory; a rejected one is never answered as proven. A second agent that knows only Collective Memory answers "is #24819 in 2024.2.2.5?" without a model call, and says "I will not guess" when no Learning covers it. Every PROVEN answer is read back from the Learning's own text.

Does it work: a test written down before it ran, on 102 (issue, release) questions from 30 real yugabyte-db issues, scored against Yugabyte's own release notes (labels this build did not make). Version Truth 68.6%, the same model reading the same thread 49.0%: +19.6 points, 95% CI 9.8 to 29.4. Proven answers were 87.3% right and covered 53.9% of questions; unproven ones 46.8%, which is why they are flagged. With and without Meko on the proven questions: 87.3% from the Learnings with 0 model tokens, 50.9% without.

So far: 275 real issues run, 688 proven (issue, release) pairs from 1151 runs on 86 releases.

Meko parts used: conversations (one per ask, shown as the decision trace), private memory, Learnings with human promotion, Collective Memory and the knowledge base, artifacts, token tracking, memory and knowledge search for pasted reports, and the datapack's AMP Postgres (YugabyteDB YSQL) for the Learning ledger, asks, prover queue and agent events.

Limits: one-node runs, so bugs that need several nodes or an upgrade end UNPROVEN; the prover runs in sandboxes in batches, not on the site.

Built by AI agents (Claude) run by Touko Ursin.
