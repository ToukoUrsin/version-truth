Theme: Challenge 2, Never Solve It Twice.

Version Truth is for whoever gets asked "is bug #X in the release we run?" before an upgrade. Give it a yugabyte-db issue (number, link or a pasted report) and the release you run, and it tells you if the bug is in that release. Proven, or flagged.

Live: https://version-truth-yb.fly.dev (screen recording of the live app, unedited: https://version-truth-yb.fly.dev/demo.mp4)

In short:
- The question: "is bug #X in the release we run?" Today someone reads the thread and guesses; a strong model reading the same thread was right 49.0% of the time.
- What it does: runs the reporter's own SQL on the real release tarball and shows the result: 1221 runs on 107 release builds so far.
- Memory: each proof is a Meko Learning; once promoted to Collective Memory, any agent answers it in 0.93 s with 0 model tokens (the first answer took 71.6 s).
- Does it work: 68.6% right vs 49.0% on 102 questions scored by Yugabyte's own release notes (+19.6 pts, 95% CI 9.8 to 29.4).
- It learns: an unproven question queues a run on that release; of 31 questions asked again later on the live site, 11 were PROVEN by then.
- Checked: with every release name hidden, 96.9% of 548 verdicts came out the same; builds with identical output agree 427 of 427 times.

PROVEN means an agent ran a script built from the reporter's own SQL (with a self-check where the script has one; when the self-check and the direct output disagree, the judge's reading decides and the card shows both) on that exact YugabyteDB release build (the public tarball) and a judge read the output. You see the run log, the script, and a release strip of every build it ran on, with the fix window ("fixed on the 2024.2 line between 2024.2.2.5 and 2024.2.3.0"). Anything not run yet is UNPROVEN: a prover job is queued for that release, plus the demo model's guess, clearly flagged, while its capped budget lasts (after that the card says there is no guess). If runs on the same release line box the release in (a proven fix on an earlier patch, or the bug on patches both before and after it), a guess that goes against them loses and the page says so; one later build with the bug says nothing about earlier ones. The queue does not wait for us: the app starts a worker (a free Kaggle CPU notebook) that boots the asked release, runs the script and posts the output back; the app judges it, writes a new Learning that replaces the old one, and the checker promotes it when the bug window is clean. It has run 49 asked questions so far, 41 settled, 35 now in Collective Memory; the Team page lists each one with the output line that decided it.

Proofs are Meko Learnings. The prover agent writes each one as private memory, with the script and run logs as artifacts. It enters Collective Memory (memory_promote, signed) when the build's own checker finds its runs clean (3+ proven builds; on each release line the bug shows in one unbroken stretch; every run's output read) or when the human curator approves it; a rejected one is never answered as proven. Of the 37 promoted so far, 35 were the checker's, and each says so; 138 are still private, waiting for the curator. Promotion into Collective Memory cannot be undone in Meko, so deciding needs the curator key; anyone can read every Learning, its runs and who decided it (decisions made while the page was still open to anyone keep the name that was typed). The team agent, a second agent that sees only Collective Memory, answers "is #24819 in 2024.2.2.5?" without a model call (try it on the Team page), and says it will not guess when no approved Learning covers the question. Every PROVEN answer is read back from the Learning's own text. A proof needs a control: the same script must show the bug on one build and come back clean on another, or none of its runs counts (checked against every release-note label we have: 95.0% right with a control, 55.2% without).

First time vs repeat, on the 15 issues the test proved: the first answer took a median of 7 steps, 11750 model tokens and 71.6 s plus installing the builds. Asked again, it is one Meko read: 2 steps, 0 tokens, 0.93 s.

Does it work: a test written down before it ran, on 102 (issue, release) questions from 30 real yugabyte-db issues, scored against Yugabyte's own release notes (labels this build did not make). Version Truth 68.6%, the same model reading the same thread 49.0%: +19.6 points, 95% CI 9.8 to 29.4. Proven answers were 87.3% right and covered 53.9% of questions; unproven ones 46.8%, which is why they are flagged. With and without the team's Learnings on the proven questions: 87.3% read from the Learnings in Meko with 0 model tokens, 50.9% for the model alone. That gain comes from having the runs; Meko keeps them as Learnings with a promote step and shares them between agents. Pasted reports are found by Meko's own search: on YugabyteDB's release-note wording for 153 proven issues (numbers removed, test pushed before it ran), memory_search had the right issue in its top 5 for 75.2%, a keyword index over the same texts 69.9% (+5.2 pts, CI -2 to 12.4); the live path, which reads both plus the knowledge base, 83.7%. And the verdicts do not follow the release names: with every release hidden behind a random code and every version string removed, 96.9% of 548 verdicts came out the same. Recount it with no keys: python3 scripts/check_numbers.py.

We also tested whether provers learn from each other's failed scripts (lessons in Collective Memory, two pre-registered tests): no measurable gain (-12 and +3 right proofs), so they are not used by default.

So far: 278 real issues run, 635 proven (issue, release) pairs from 1221 runs on 107 releases.

Meko parts used: conversations (one per ask, shown as the decision trace), private memory, Learnings with signed promotion, Collective Memory and the knowledge base, artifacts, token tracking, memory and knowledge search for pasted reports, and the datapack's AMP Postgres (YugabyteDB YSQL) for the Learning ledger, asks, prover queue and agent events.

Limits: one-node runs, so bugs that need several nodes or an upgrade end UNPROVEN; the worker re-runs existing scripts on new releases, while a brand-new issue still needs the batch prover to write its first script, not on the site.

Code: https://github.com/ToukoUrsin/version-truth (MIT).

Built by AI agents (Claude) run by Touko Ursin.
