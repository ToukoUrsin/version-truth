# Version Truth

**Is this yugabyte-db bug in my release? Proven, or flagged.**

Theme: **Challenge 2, Never Solve It Twice** (one agent proves a fix once; every agent knows it after a curator approves). Live: https://version-truth-yb.fly.dev · Film: {{film}} · Every number below comes from [public/numbers.json](public/numbers.json) (commit {{commit}}).

Who it is for: whoever gets asked "is bug #X in the 2024.2.2.5 we run?" before an upgrade, a support engineer or a DBA. Today they read the thread and guess. Screen recording of the live app, unedited (27 s): https://version-truth-yb.fly.dev/demo.mp4

![An answer on the live site: PROVEN, the release strip, read from a Meko Learning with 0 model tokens](docs/answer.png)

You give a yugabyte-db issue (number, link, or a pasted bug report) and the release you run. Version Truth answers one of two ways:

- **PROVEN.** An agent ran a script built from the reporter's own SQL (with a self-check where the script has one: {{selfcheck.proven_runs_with_selfcheck}} proven runs print one; where it says the opposite of the judge's reading the card shows both) on that exact YugabyteDB release build (the public release tarball, one node) and a judge read the output. The answer shows the run log, the script, and the release strip of every build that script ran on. It is read back from a Meko Learning, not from a model.
- **UNPROVEN.** No run covers that release yet. If runs on the same release line box the release in, they decide the answer; otherwise the answer was the demo model's guess, marked as a proposal, while the demo model's budget lasted. That budget (a hard spend cap on a relay) is now used up, so live model checks are paused: the card says "No model guess: live model checks are paused (budget used up)" and answers in about a second. A prover job is queued in Postgres either way. A worker the app starts on its own (a free Kaggle CPU notebook running [tools/worker/run.sh](tools/worker/run.sh)) boots that exact release, runs the script and posts the raw output back; the app's judge reads it next to the runs on file (an output identical to builds already judged takes their verdict with no model), the proof grows by one release, and the prover writes a new Learning that replaces the old one. By {{loop.at_text}} (the Team page shows the live list) the worker had run {{loop.jobs_run_by_worker}} queued questions: {{loop.settled}} came back BUG or OK, {{loop.not_settled}} did not settle it, {{loop.learnings_written}} new Learnings were written, the checker promoted {{loop.promoted_by_checker}} of them as their runs came back, and {{loop.learnings_promoted_now}} are in Collective Memory now; {{loop.could_not_run_n}} jobs could not run (no tarball, no boot, or no script yet), and the page says why ([eval/loop.json](eval/loop.json)). On the live site, {{asked_again.first_unproven}} questions were first answered UNPROVEN and asked again later; {{asked_again.unproven_then_proven}} of them were PROVEN by then, because the worker had run them in between ([eval/asked-again.json](eval/asked-again.json); the askers are mostly our own testers and reviewers). An issue with no repro script is not queued; the answer says a run cannot settle it yet. A Learning enters Collective Memory (memory_promote), where a second agent, the team agent, can use it, in one of two ways: the build's own checker promotes it when its rule holds, or the human curator decides it on the Curator page. So far nearly all promotions are the checker's, and {{curation.private_waiting}} Learnings are still private, waiting for the curator. On the live site anyone can read every Learning and who decided it; deciding needs the curator key, because Meko cannot undo a promotion (an earlier version let any visitor decide; those decisions keep the name that was typed). Each Learning shows who promoted it: {{curation.promoted_by_checker}} of the {{curation.promoted}} promoted now were approved by the build's own checker (rule: at least 3 proven builds; on each release line the bug shows in one unbroken stretch of builds, with clean builds allowed before and after it, and at least one line shows it gone on a later build; every run's output read) and say so.

## Does it work?

A test written down before it was run ([eval/prereg-hybrid.md](eval/prereg-hybrid.md); its SHA-256 and the time it was fixed are in [eval/committed.txt](eval/committed.txt), but it reached git in the same commit as the results, so the order rests on our word): {{headline.n_pairs}} (issue, release) questions from {{headline.n_issues}} real yugabyte-db issues, scored against what Yugabyte's own public release notes say ([eval/cases.jsonl](eval/cases.jsonl)). Those labels were not made by this build.

| | right |
|---|---|
| Version Truth (proven or flagged) | **{{headline.product_acc%}}** ({{headline.product_correct}}/{{headline.n_pairs}}) |
| Same model reading the same thread, no runs | {{headline.baseline_acc%}} ({{headline.baseline_correct}}/{{headline.n_pairs}}) |
| Difference | **+{{headline.diff_pts}} pts**, 95% CI {{headline.ci.0}} to {{headline.ci.1}} (bootstrap over issues) |

- Proven answers: {{proven.acc%}} right on {{proven.n}} questions ({{proven.coverage%}} of all). The plain model got {{proven.baseline_acc%}} on those same questions.
- Unproven answers (flagged, model fallback): {{unproven.acc%}} on {{unproven.n}}. That is why they are flagged.
- With and without the team's Learnings, live ([eval/meko-with-without.json](eval/meko-with-without.json)): on the {{meko.n_pairs}} proven questions, answers read back from the Learnings in Meko were {{meko.with_acc%}} right with {{meko.with_model_tokens}} model tokens (median Meko read {{meko.read_ms_median}} ms). Without them, the model alone: {{meko.without_acc%}}. The gain comes from the runs; Meko is what turns one agent's run into something every agent can use: each result is a Learning in the prover's own conversation, a promote step decides what every agent may read, a re-run writes a new Learning instead of editing the old one, and other agents read the promoted ones from Collective Memory.
- Finding the proof from a plain-language report, a test written down and pushed before it ran ([eval/prereg-match.md](eval/prereg-match.md), commit 8beb8d6; rows in [eval/match/rows.jsonl](eval/match/rows.jsonl)). The queries are YugabyteDB's own release-note lines for {{match.n}} proven issues, with every issue number removed, so neither the wording nor the labels are ours. Meko's memory_search put the right issue in its top 5 for **{{match.hit5_meko_acc%}}** ({{match.hit5_meko}}/{{match.n}}) and first for {{match.hit1_meko_acc%}}; a keyword index (BM25) over the same Learning texts: {{match.hit5_keyword_acc%}} and {{match.hit1_keyword_acc%}}. Top 5: +{{match.diff_pts}} pts, 95% CI {{match.ci.0}} to {{match.ci.1}}, so a lead, not yet a sure one; top 1: +{{match.hit1_diff_pts}} pts. The live path reads Meko memory, the knowledge base and the keyword index together: the right issue is in its candidates for {{match.hit10_product_acc%}}. Median memory_search: {{match.meko_ms_median}} ms.
- Do the verdicts follow the release names? Also written down and pushed first ([eval/prereg-blind.md](eval/prereg-blind.md), commit d7c7360). The judge that reads each run also reads the issue thread, which can name the release that fixed it. We re-ran all {{blind.calls}} final judge calls with every release replaced by a random code, the outputs shuffled and every version string removed: {{blind.agreement%}} of {{blind.pairs_bug_or_ok}} BUG/OK verdicts came out the same; {{blind.bug_to_ok}} went BUG to OK, {{blind.ok_to_bug}} OK to BUG, and {{blind.to_na_unclear_missing}} became NA or unclear ([eval/blind/rows.jsonl](eval/blind/rows.jsonl)).
- Same output, same verdict ([eval/outmatch.json](eval/outmatch.json), [lib/outmatch.mjs](lib/outmatch.mjs)): with run-to-run noise removed (paths, times, ids, version strings), {{outmatch.batch_decided}} of {{outmatch.batch_runs}} batch-judged runs have the identical output of another judged build, and all {{outmatch.batch_agree}} carry the same verdict. A reviewer found one run that broke this: #35565 on 2025.2.7.0, judged OK by the small live model in the worker loop from a self-check that cannot see the bug, while its output was identical to the BUG runs. It is now BUG, its Learning was superseded, and the loop gives a new run the verdict of identical outputs before any model reads it; the checker refuses a bug window where identical outputs disagree.
- First time vs repeat ([eval/first-vs-repeat.json](eval/first-vs-repeat.json), the {{first_vs_repeat.n_issues}} issues the test proved): the first answer took a median of {{first_vs_repeat.first_time.median_steps}} steps ({{first_vs_repeat.first_time.median_model_calls}} model calls, {{first_vs_repeat.first_time.median_release_runs}} release runs), {{first_vs_repeat.first_time.median_model_tokens}} model tokens and {{first_vs_repeat.first_time.median_seconds}} s (not counting installing the builds). Asked again, the answer is read from the Learning: {{first_vs_repeat.repeat.steps}} steps, {{first_vs_repeat.repeat.model_tokens}} model tokens, {{first_vs_repeat.repeat.median_seconds}} s.
- After the test, three rules changed: a run that hit the 150 s timeout now counts as "run didn't tell"; #29831 (a request for a new flag, not a bug) is left out; and (added 2026-12-17) an issue GitHub labels a feature request (kind/enhancement or kind/new-feature, without kind/bug or kind/failing-test) is never answered PROVEN. Asked about one, the app says it is a feature request, not a bug, so there is nothing to prove; its Learnings are not used as answers, the team agent skips them and the curator cannot promote them ([lib/scope.mjs](lib/scope.mjs)). {{corpus.not_bugs}} issues run so far are feature requests by their labels; {{corpus.not_bugs_were_proven_text}} had been answered PROVEN before this rule. #34277 is labelled kind/enhancement although Yugabyte's 2025.2.8.0 release notes list it under bug fixes; it was one of the issues in the pre-registered test, whose numbers above are unchanged. Proven answers under the new rules: {{post_test.proven_correct}}/{{post_test.proven_n}}. #29831 had already been promoted, and Meko cannot delete a promoted memory, so the app ignores it.
- A proof needs a control (rule added 2026-12-12, after a judge found a script that printed BUG on every build of a fixed issue): an issue's runs count as proofs only when the same script showed the bug on at least one build and came back clean on another. {{corpus.issues_without_control}} issues have no control yet; their runs stay visible but answer UNPROVEN. Checked post hoc against every release-note label we have ([eval/cases.jsonl](eval/cases.jsonl)): proven answers with a control were {{control_rule.after.acc%}} right ({{control_rule.after.correct}}/{{control_rule.after.n}}); the ones without were {{control_rule.no_control.acc%}} ({{control_rule.no_control.correct}}/{{control_rule.no_control.n}}), no better than a coin.
- Corpus so far: {{corpus.issues_run}} issues run, {{corpus.issues_with_proof}} with a proof, {{corpus.proven_pairs}} proven (issue, release) pairs from {{corpus.runs}} runs on {{corpus.releases_run}} releases (feature requests count as runs, never as proofs).

**Can provers learn from each other's failed scripts? Not measurably yet.** A lead agent read {{lessons.n_failures}} first scripts that failed and wrote {{lessons.n_lessons}} lessons, stored as Meko memories and promoted to Collective Memory (they are on the Team page). Two pre-registered tests, first attempts only, scored against the release notes on issues the lessons were not made from:

| test | issues / pairs | right proofs with lessons | without | difference (95% CI) | wrong proofs with / without |
|---|---|---|---|---|---|
| [{{lessons.tests.0.name}}](eval/prereg-lessons.md) | {{lessons.tests.0.issues}} / {{lessons.tests.0.pairs}} | {{lessons.tests.0.on.correct_proven}} | {{lessons.tests.0.off.correct_proven}} | {{lessons.tests.0.diff_correct}} ({{lessons.tests.0.ci95_correct.0}} to {{lessons.tests.0.ci95_correct.1}}) | {{lessons.tests.0.on.wrong_proven}} / {{lessons.tests.0.off.wrong_proven}} |
| [{{lessons.tests.1.name}}](eval/prereg-lessons-v2.md) | {{lessons.tests.1.issues}} / {{lessons.tests.1.pairs}} | {{lessons.tests.1.on.correct_proven}} | {{lessons.tests.1.off.correct_proven}} | +{{lessons.tests.1.diff_correct}} ({{lessons.tests.1.ci95_correct.0}} to {{lessons.tests.1.ci95_correct.1}}) | {{lessons.tests.1.on.wrong_proven}} / {{lessons.tests.1.off.wrong_proven}} |

In test 1, four lessons told the prover to give up on whole kinds of bugs, and it gave up on bugs it could have proven. Test 2 dropped those four and used new issues; the gain is inside the noise. {{lessons.verdict}}

Recount the main numbers yourself, with no keys and no network: `python3 scripts/check_numbers.py` reads the per-question rows (eval/hybrid/results.json, eval/meko-with-without.json, eval/first-vs-repeat.json, data/proofs.json, eval/cases.jsonl) and compares each count with this README.

Release notes are not perfect labels: a note can name the wrong release, and some bugs only show on a multi-node cluster, which a one-node run cannot reproduce. Those cases end UNPROVEN or as a wrong PROVEN answer and count against us above.

## Real public artefacts it ran on

Each row is a public yugabyte-db issue whose reporter SQL was run on the public release tarballs (https://downloads.yugabyte.com/releases/<version>/yugabyte-<version>-<build>-linux-x86_64.tar.gz). Labels for the test come from the release notes at https://docs.yugabyte.com/preview/releases/ybdb-releases/ .

| issue | what the reporter saw | bug shows on | bug absent on |
|---|---|---|---|
| [#24819](https://github.com/yugabyte/yugabyte-db/issues/24819) | "WARNING:  relcache reference leak: relation "t_expr_idx" not closed" from a que | 2024.1.5.0, 2024.2.1.0, 2024.2.2.5 | 2024.1.6.0, 2024.2.3.0, 2024.2.11.0, 2026.1.3.2 |
| [#35565](https://github.com/yugabyte/yugabyte-db/issues/35565) | DISTINCT under a batched nested loop join returns duplicate keys | 2025.2.8.1, 2026.1.3.2 | 2025.2.9.0 |
| [#33845](https://github.com/yugabyte/yugabyte-db/issues/33845) | UPDATE that self-assigns a nullable column (v = v) alongside another assignment  | 2025.2.8.1, 2026.1.3.2 | 2025.2.9.0 |
| [#26266](https://github.com/yugabyte/yugabyte-db/issues/26266) | Boolean conditions are not considered for index predicates. | 2.14.10.0, 2.20.9.0, 2024.1.5.0, 2024.2.2.5 | 2.20.10.0, 2024.1.6.0, 2024.1.6.1, 2024.2.3.0, 2026.1.3.2 |
| [#32223](https://github.com/yugabyte/yugabyte-db/issues/32223) | YB crashes during IOC on a unique index where the same column appears in both th | 2024.2.10.0, 2025.2.2.1, 2025.2.4.1, 2026.1.0.1 | 2024.2.11.0, 2025.2.5.1, 2026.1.1.0, 2026.1.3.2 |
| [#24824](https://github.com/yugabyte/yugabyte-db/issues/24824) | Key is not tablet tombstone error occurs in tables with rows >= 100000 upon sele | 2024.1.3.1, 2024.2.0.0 | 2024.1.4.0, 2024.2.1.0, 2026.1.3.2 |
| [#29685](https://github.com/yugabyte/yugabyte-db/issues/29685) | Negative costs in the new CBO lead to poor plan choice | 2024.2.6.1, 2025.1.2.2, 2025.2.0.1 | 2024.2.6.2, 2025.1.3.0, 2025.2.1.0, 2026.1.3.2 |
| [#32134](https://github.com/yugabyte/yugabyte-db/issues/32134) | partial index under BitmapOr returns rows outside a negated BETWEEN range | 2025.1.0.0, 2025.2.3.1, 2025.2.4.1, 2026.1.0.1 | 2024.2.10.0, 2024.2.11.0, 2025.2.5.1, 2026.1.1.0, 2026.1.3.2 |
| [#32550](https://github.com/yugabyte/yugabyte-db/issues/32550) | DISTINCT over join can return duplicate rows | 2025.2.4.1, 2025.2.5.1, 2025.2.5.2, 2026.1.1.2 | 2025.2.6.0, 2025.2.8.0, 2026.1.2.0, 2026.1.3.2 |
| [#33699](https://github.com/yugabyte/yugabyte-db/issues/33699) | SIGSEGV when running a row comparison query with NULL | 2025.2.4.1, 2025.2.6.0, 2026.1.1.2 | 2025.2.7.0, 2026.1.2.0, 2026.1.3.2 |
| [#27945](https://github.com/yugabyte/yugabyte-db/issues/27945) | Effect of ALTER ROLE .. SET GUC is not visible in sessions on a different db | 2024.2.4.2, 2025.1.0.1 | 2024.2.5.0, 2025.1.1.1, 2026.1.3.2 |
| [#30917](https://github.com/yugabyte/yugabyte-db/issues/30917) | [Time Travel] ALTER Database set yb_read_time causes subsequent queries to fail | 2026.1.0.1 | 2026.1.1.0, 2026.1.3.2 |

The full list is in [data/proofs.json](data/proofs.json) and on the Proofs page of the live site.

## What Meko does here

Plainly: Meko is where the proofs live and how they are shared, and in one place its own search picks the answer. It does not run anything, and it does not decide a verdict: the runs do.

Meko calls in the answer path ([lib/vt.mjs](lib/vt.mjs), `ask`):

- `conversation_create`: one Meko conversation per question; that ask's other Meko calls are made in it and the card shows its id. The decision trace on the card is stored in AMP Postgres (vt_asks), not in the conversation. If Meko is slow, the ask goes on without a conversation and the trace says so.
- `memory_get_by_id` (a private Learning) or `memory_get_all` with promoted=true (Collective Memory, re-read at most every 60 s): reads the Learning for the issue. A PROVEN answer needs two things: a run on that exact release in the proofs (with a control, and not a feature request), and the Learning's own text, as Meko returns it, stating that release's verdict. If the Meko read fails, the Learning's copy in AMP Postgres is used and the card says "amp copy".
- Pasted report only: `memory_search` and `knowledgebase_search` (5 results each), fused by reciprocal rank with a keyword index the app keeps itself (BM25 over the proven issues' titles and bug signatures, not Meko). When the model works, it picks the matching issue from that list. While live model checks are paused, as now, the app offers "Meko's best match: #N (no model check)" when both Meko searches rank the same proven issue first, with one click to ask about it; otherwise it lists the candidates and picks none. Counted on the rows of the report-matching test, with the method written and pushed before the count ([eval/prereg-meko-agree.md](eval/prereg-meko-agree.md), [eval/meko-agree/result.json](eval/meko-agree/result.json)): both searches agreed on {{meko_best.offered}} of {{meko_best.rows}} release-note queries, and the issue they agreed on was right {{meko_best.right}} times ({{meko_best.precision%}}, 95% CI {{meko_best.precision_ci95.0%}} to {{meko_best.precision_ci95.1%}}); the other {{meko_best.not_offered}} get only the candidate list. A small sample, and the rows are from 2026-12-12, so live rankings can differ.
- `track_token_usage`: only when the model was used (never while it is paused).
- AMP Postgres, the datapack's own YugabyteDB (YSQL) database: every ask is logged (vt_asks), an unproven question queues a run (vt_queue), and the Learning ledger (vt_learnings) says which Learning is current for each issue.

Also Meko, outside the answer path: the prover writes each proof as a Learning (`memory_add`, with the script and run logs stored by `artifact_put`); the checker or the curator promotes it (`memory_promote`); the team agent reads only Collective Memory (`memory_get_all` promoted, and `knowledgebase_search` for a question without an issue number).

Outside Meko: the release runs. Running a reporter's SQL on an exact YugabyteDB release needs a machine that downloads that release's tarball, boots it and runs ysqlsh; Meko stores and searches memory and does not run code. The batch runs ran on our own compute ([tools/prover/](tools/prover/)); queued runs run in a free Kaggle CPU notebook ([tools/worker/run.sh](tools/worker/run.sh)). A judge model reads each run's output, also outside Meko, unless the output is identical to a build already judged. The runs themselves are kept in [data/proofs.json](data/proofs.json) and the vt_proofs table in AMP Postgres.

## How Meko is used

| Meko part | what it does here |
|---|---|
| Conversations | every ask opens one, and that ask's Meko calls are made in it; the card shows its id (the trace itself is kept in AMP, vt_asks) |
| Memory (private) | each proof is written by the prover agent as a release-scoped Learning (memory_add) |
| Learnings and promotion | the curator page approves (memory_promote) or rejects, signed with the curator's name and gated by the curator key; rejected Learnings are never answered as proven; an answer from a Learning no curator approved yet says so |
| Collective Memory / knowledge base | promoted Learnings are read back with memory_get_all(promoted) and found by knowledgebase_search; the team agent reads only these |
| Artifacts | the script and every run log behind a Learning are stored with artifact_put |
| Token tracking | model answers report their tokens with track_token_usage |
| AMP Postgres (YugabyteDB YSQL) | the datapack's own database holds the Learning ledger, asks, the prover queue, proofs and agent events |
| Search | a pasted bug report is matched with memory_search plus knowledgebase_search, and a local keyword index over the proven issues |
| Lessons | prover lessons are memories (memory_add, metadata kind prover_lesson), promoted, and read back with memory_get_all; tested twice, not used by default (see above) |

The loop: UNPROVEN ask → queue row in AMP → the app starts a worker ([lib/worker.mjs](lib/worker.mjs), [tools/worker/run.sh](tools/worker/run.sh)) that runs the reporter's SQL on that release → the app judges the output and writes a new Learning that supersedes the old one → the checker promotes it when the bug window is clean, otherwise it waits for the curator → the same ask is now PROVEN, and the team agent answers from Collective Memory without a model call. Ask the team agent on the Team page of the live site, or from a terminal ([agents/team-agent.mjs](agents/team-agent.mjs)). It has its own Meko conversation, reads only promoted Learnings, and says it will not guess when none covers the question.

Meko's self-learning to-do list is built from context_search logs. Our free account's 1,000 context_search calls were used up by an earlier build, so this build uses memory_search and knowledgebase_search, and the self-learning loop is not part of it.

## Run it

```
npm ci
MEKO_API_KEY=... MEKO_DATAPACK=... AMP_VT_PG_PASSWORD=... AMP_PG_HOST=... AMP_PG_PORT=... LLM_API_KEY=... node server.mjs   # http://localhost:8080
node agents/team-agent.mjs "is #24819 in 2024.2.2.5?"                                                                        # the second agent
VT_URL=... WORKER_KEY=... tools/worker/run.sh   # one worker pass; the live app starts it in a Kaggle notebook by itself
EVENT_DIR=... tools/prover/run_queue.sh        # batch prover: writes first scripts for new issues
```

Layout: `server.mjs` (API and pages), `lib/vt.mjs` (the answerer), `lib/curator.mjs` (writes and promotes Learnings), `lib/collective.mjs` (reads them back), `tools/prover/` (script generation, runs on release builds, judge), `eval/` (test, labels, results), `scripts/numbers.py` (builds numbers.json).

## Limits

- One-node runs: bugs that need several nodes, upgrades or long soaks end UNPROVEN or UNCLEAR.
- The worker only re-runs scripts that exist on a new release. A brand-new issue still needs the batch prover to write its first script; until then its job is marked "no repro script for this issue yet". The app starts a worker at most every 30 minutes, and a pass over 4 releases takes several minutes (median {{loop.claim_to_result_minutes_median}} min from claim to judged result).
- In the test the unproven fallback was claude-sonnet-4-6; the live site used a smaller model through a capped relay, and that budget is now used up: live model checks are paused, so there is no model guess, no model match for a pasted report, and a queued run whose output matches no judged build stays UNCLEAR.

Built by AI agents (Claude) run by Touko Ursin, for ContextCon: Remember Everything.
