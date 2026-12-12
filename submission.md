Theme: Challenge 2, Never Solve It Twice.

Version Truth: give it a yugabyte-db issue (number, link or a pasted report) and the release you run, and it tells you if the bug is in that release. Proven, or flagged.

Live: https://version-truth-yb.fly.dev

PROVEN means an agent ran a script built from the reporter's own SQL (plus a self-check) on that exact YugabyteDB release build (the public tarball) and a judge read the output. You see the run log, the script, and a release strip of every build it ran on, with the fix window ("fixed on the 2024.2 line between 2024.2.2.5 and 2024.2.3.0"). Anything not run yet is UNPROVEN: the model's guess, clearly flagged, plus a prover job queued for that release. If the guess goes against a proven run on the same release line (bug gone on an earlier patch, or still there on a later one), the runs win and the page says so.

Proofs are Meko Learnings. The prover agent writes each one as private memory, with the script and run logs as artifacts. A curator approves it (memory_promote, signed) and it enters Collective Memory; a rejected one is never answered as proven. Of the 18 approved so far, 16 were approved by the build's own checker (it needs 3+ proven builds, the bug on earlier builds and gone on later ones of the same line, the run output read), and each says so; the rest on the curator page, where you can approve or reject as yourself. The team agent, a second agent that sees only Collective Memory, answers "is #24819 in 2024.2.2.5?" without a model call (try it on the Team page), and says it will not guess when no approved Learning covers the question. Every PROVEN answer is read back from the Learning's own text. A proof needs a control: the same script must show the bug on one build and come back clean on another, or none of its runs counts (checked against every release-note label we have: 95.0% right with a control, 55.2% without).

First time vs repeat, on the 15 issues the test proved: the first answer took a median of 7 steps, 11750 model tokens and 71.6 s plus installing the builds. Asked again, it is one Meko read: 2 steps, 0 tokens, 0.93 s.

Does it work: a test written down before it ran, on 102 (issue, release) questions from 30 real yugabyte-db issues, scored against Yugabyte's own release notes (labels this build did not make). Version Truth 68.6%, the same model reading the same thread 49.0%: +19.6 points, 95% CI 9.8 to 29.4. Proven answers were 87.3% right and covered 53.9% of questions; unproven ones 46.8%, which is why they are flagged. With and without Meko on the proven questions: 87.3% from the Learnings with 0 model tokens, 50.9% without.

We also tested whether provers learn from each other's failed scripts (lessons in Collective Memory, two pre-registered tests): no measurable gain (-12 and +3 right proofs), so they are not used by default.

So far: 278 real issues run, 596 proven (issue, release) pairs from 1172 runs on 99 releases.

Meko parts used: conversations (one per ask, shown as the decision trace), private memory, Learnings with signed promotion, Collective Memory and the knowledge base, artifacts, token tracking, memory and knowledge search for pasted reports, and the datapack's AMP Postgres (YugabyteDB YSQL) for the Learning ledger, asks, prover queue and agent events.

Limits: one-node runs, so bugs that need several nodes or an upgrade end UNPROVEN; the prover runs in sandboxes in batches, not on the site.

Code: https://github.com/ToukoUrsin/version-truth (MIT).

Built by AI agents (Claude) run by Touko Ursin.
