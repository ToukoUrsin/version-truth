Theme: Challenge 2, Never Solve It Twice.

Version Truth: give it a yugabyte-db issue (number, link or a pasted report) and the release you run, and it tells you if the bug is in that release. Proven, or flagged.

Live: https://version-truth-yb.fly.dev

PROVEN means an agent ran a script built from the reporter's own SQL (with a self-check where the script has one; when the self-check and the direct output disagree, the judge's reading decides and the card shows both) on that exact YugabyteDB release build (the public tarball) and a judge read the output. You see the run log, the script, and a release strip of every build it ran on, with the fix window ("fixed on the 2024.2 line between 2024.2.2.5 and 2024.2.3.0"). Anything not run yet is UNPROVEN: the model's guess, clearly flagged, plus a prover job queued for that release. If runs on the same release line box the release in (a proven fix on an earlier patch, or the bug on patches both before and after it), a guess that goes against them loses and the page says so; one later build with the bug says nothing about earlier ones.

Proofs are Meko Learnings. The prover agent writes each one as private memory, with the script and run logs as artifacts. A curator approves it (memory_promote, signed) and it enters Collective Memory; a rejected one is never answered as proven. Of the {{curation.promoted}} approved so far, {{curation.promoted_by_checker}} were approved by the build's own checker (it needs 3+ proven builds, the bug on earlier builds and gone on later ones of the same line, the run output read), and each says so; the rest on the curator page. Promotion into Collective Memory cannot be undone in Meko, so deciding needs the curator key; anyone can read every Learning, its runs and who decided it (decisions made while the page was still open to anyone keep the name that was typed). The team agent, a second agent that sees only Collective Memory, answers "is #24819 in 2024.2.2.5?" without a model call (try it on the Team page), and says it will not guess when no approved Learning covers the question. Every PROVEN answer is read back from the Learning's own text. A proof needs a control: the same script must show the bug on one build and come back clean on another, or none of its runs counts (checked against every release-note label we have: {{control_rule.after.acc%}} right with a control, {{control_rule.no_control.acc%}} without).

First time vs repeat, on the {{first_vs_repeat.n_issues}} issues the test proved: the first answer took a median of {{first_vs_repeat.first_time.median_steps}} steps, {{first_vs_repeat.first_time.median_model_tokens}} model tokens and {{first_vs_repeat.first_time.median_seconds}} s plus installing the builds. Asked again, it is one Meko read: {{first_vs_repeat.repeat.steps}} steps, {{first_vs_repeat.repeat.model_tokens}} tokens, {{first_vs_repeat.repeat.median_seconds}} s.

Does it work: a test written down before it ran, on {{headline.n_pairs}} (issue, release) questions from {{headline.n_issues}} real yugabyte-db issues, scored against Yugabyte's own release notes (labels this build did not make). Version Truth {{headline.product_acc%}}, the same model reading the same thread {{headline.baseline_acc%}}: +{{headline.diff_pts}} points, 95% CI {{headline.ci.0}} to {{headline.ci.1}}. Proven answers were {{proven.acc%}} right and covered {{proven.coverage%}} of questions; unproven ones {{unproven.acc%}}, which is why they are flagged. With and without Meko on the proven questions: {{meko.with_acc%}} from the Learnings with {{meko.with_model_tokens}} model tokens, {{meko.without_acc%}} without.

We also tested whether provers learn from each other's failed scripts (lessons in Collective Memory, two pre-registered tests): no measurable gain ({{lessons.tests.0.diff_correct}} and +{{lessons.tests.1.diff_correct}} right proofs), so they are not used by default.

So far: {{corpus.issues_run}} real issues run, {{corpus.proven_pairs}} proven (issue, release) pairs from {{corpus.runs}} runs on {{corpus.releases_run}} releases.

Meko parts used: conversations (one per ask, shown as the decision trace), private memory, Learnings with signed promotion, Collective Memory and the knowledge base, artifacts, token tracking, memory and knowledge search for pasted reports, and the datapack's AMP Postgres (YugabyteDB YSQL) for the Learning ledger, asks, prover queue and agent events.

Limits: one-node runs, so bugs that need several nodes or an upgrade end UNPROVEN; the prover runs in sandboxes in batches, not on the site.

Code: https://github.com/ToukoUrsin/version-truth (MIT).

Built by AI agents (Claude) run by Touko Ursin.
