# Version Truth

**Is this yugabyte-db bug in my release? Proven, or flagged.**

Theme: **Challenge 2, Never Solve It Twice** (one agent proves a fix once; once its Learning is approved, by the build's checker or the human curator, every agent can read it). Live: https://version-truth-yb.fly.dev · Film: https://version-truth-yb.fly.dev/video · Every number below comes from [public/numbers.json](public/numbers.json) (commit 7731cbc).

Who it is for: whoever gets asked "is bug #X in the 2024.2.2.5 we run?" before an upgrade, a support engineer or a DBA. Today they read the thread and guess. Screen recording of the live app, unedited (27 s): https://version-truth-yb.fly.dev/demo.mp4

![An answer on the live site: PROVEN, the release strip, read from a Meko Learning with 0 model tokens](docs/answer.png)

You give a yugabyte-db issue (number, link, or a pasted bug report) and the release you run. Version Truth answers one of two ways:

- **PROVEN.** An agent ran a script built from the reporter's own SQL (with a self-check where the script has one: 45 proven runs print one; where it says the opposite of the judge's reading the card shows both) on that exact YugabyteDB release build (the public release tarball, one node) and a judge read the output. The answer shows the run log, the script, and the release strip of every build that script ran on. It is read back from a Meko Learning, not from a model. If that Learning is not approved yet, the answer is still PROVEN by the runs, and the card says so plainly: "PROVEN by runs; not yet approved for the team". Only the answering agent reads a private Learning; the team agent reads only approved ones. When the script switches a setting between values (off for a control run, then on), that setting is part of the test and is not listed as a condition of the bug (9 proven issues have such a script). 55 proven runs have a self-check statement that failed with an error (in 46 of them no self-check line printed at all); their cards say so ("Self-check failed to run", or "One self-check statement failed to run" when another one printed a line), with the error, and that the verdict is from the judge's reading of the output. The proof stands: a verdict always comes from the judge reading the whole output, never from the self-check line alone.
- **UNPROVEN.** No run covers that release yet. If runs on the same release line box the release in, they decide the answer; otherwise the answer was the demo model's guess, marked as a proposal, while the demo model's budget lasted. That budget (a hard spend cap on a relay) is now used up, so live model checks are paused: the card says "No model guess: live model checks are paused (budget used up)" and answers within seconds. A prover job is queued in Postgres either way. A worker the app starts on its own (a free Kaggle CPU notebook running [tools/worker/run.sh](tools/worker/run.sh)) boots that exact release, runs the script and posts the raw output back; the app's judge reads it next to the runs on file (an output identical to builds already judged takes their verdict with no model), the proof grows by one release, and the prover writes a new Learning that replaces the old one. By 2026-12-17 22:08 UTC (the Team page shows the live list) the worker had run 58 queued questions: 45 came back BUG or OK, 13 did not settle it, 43 new Learnings were written, the checker promoted 37 of them as their runs came back, and 39 are in Collective Memory now; 11 jobs could not run (no tarball, no boot, or no script yet), and the page says why ([eval/loop.json](eval/loop.json)). On the live site, 37 questions were first answered UNPROVEN and asked again later; 14 of them were PROVEN by then, because the worker had run them in between ([eval/asked-again.json](eval/asked-again.json); the askers are mostly our own testers and reviewers). An issue with no repro script is not queued; the answer says a run cannot settle it yet. A Learning enters Collective Memory (memory_promote), where a second agent, the team agent, can use it, in one of two ways: the build's own checker promotes it when its rule holds, or the human curator decides it on the Curator page. So far nearly all promotions are the checker's, and 135 Learnings are still private, waiting for the curator. On the live site anyone can read every Learning and who decided it; deciding needs the curator key, because Meko cannot undo a promotion (an earlier version let any visitor decide; those decisions keep the name that was typed). Each Learning shows who promoted it: 35 of the 37 promoted now were approved by the build's own checker (rule: at least 3 proven builds; on each release line the bug shows in one unbroken stretch of builds, with clean builds allowed before and after it, and at least one line shows it gone on a later build; every run's output read) and say so.

## Does it work?

A test written down before it was run ([eval/prereg-hybrid.md](eval/prereg-hybrid.md); its SHA-256 and the time it was fixed are in [eval/committed.txt](eval/committed.txt), but it reached git in the same commit as the results, so the order rests on our word): 102 (issue, release) questions from 30 real yugabyte-db issues, scored against what Yugabyte's own public release notes say ([eval/cases.jsonl](eval/cases.jsonl)). Those labels were not made by this build.

| | right |
|---|---|
| Version Truth (proven or flagged) | **68.6%** (70/102) |
| Same model reading the same thread, no runs | 49.0% (50/102) |
| Difference | **+19.6 pts**, 95% CI 9.8 to 29.4 (bootstrap over issues) |

- Proven answers: 87.3% right on 55 questions (53.9% of all). The plain model got 50.9% on those same questions.
- Unproven answers (flagged, model fallback): 46.8% on 47. That is why they are flagged.
- With and without the team's Learnings, live ([eval/meko-with-without.json](eval/meko-with-without.json)): on the 55 proven questions, answers read back from the Learnings in Meko were 87.3% right with 0 model tokens (median Meko read 930 ms). Without them, the model alone: 50.9%. The gain comes from the runs; Meko is what turns one agent's run into something every agent can use: each result is a Learning in the prover's own conversation, a promote step decides what every agent may read, a re-run writes a new Learning instead of editing the old one, and other agents read the promoted ones from Collective Memory.
- Finding the proof from a plain-language report, a test written down and pushed before it ran ([eval/prereg-match.md](eval/prereg-match.md), commit 8beb8d6; rows in [eval/match/rows.jsonl](eval/match/rows.jsonl)). The queries are YugabyteDB's own release-note lines for 153 proven issues, with every issue number removed, so neither the wording nor the labels are ours. Meko's memory_search put the right issue in its top 5 for **75.2%** (115/153) and first for 56.9%; a keyword index (BM25) over the same Learning texts: 69.9% and 49.0%. Top 5: +5.2 pts, 95% CI -2 to 12.4, so a lead, not yet a sure one; top 1: +7.8 pts. The live path reads Meko memory, the knowledge base and the keyword index together: the right issue is in its candidates for 83.7%. Median memory_search: 911 ms.
- Do the verdicts follow the release names? Also written down and pushed first ([eval/prereg-blind.md](eval/prereg-blind.md), commit d7c7360). The judge that reads each run also reads the issue thread, which can name the release that fixed it. We re-ran all 303 final judge calls with every release replaced by a random code, the outputs shuffled and every version string removed: 96.9% of 548 BUG/OK verdicts came out the same; 2 went BUG to OK, 1 OK to BUG, and 14 became NA or unclear ([eval/blind/rows.jsonl](eval/blind/rows.jsonl)).
- Same output, same verdict ([eval/outmatch.json](eval/outmatch.json), [lib/outmatch.mjs](lib/outmatch.mjs)): with run-to-run noise removed (paths, times, ids, version strings), 427 of 698 batch-judged runs have the identical output of another judged build, and all 427 carry the same verdict. A reviewer found one run that broke this: #35565 on 2025.2.7.0, judged OK by the small live model in the worker loop from a self-check that cannot see the bug, while its output was identical to the BUG runs. It is now BUG, its Learning was superseded, and the loop gives a new run the verdict of identical outputs before any model reads it; the checker refuses a bug window where identical outputs disagree.
- First time vs repeat ([eval/first-vs-repeat.json](eval/first-vs-repeat.json), the 15 issues the test proved): the first answer took a median of 7 steps (2 model calls, 5 release runs), 11750 model tokens and 71.6 s (not counting installing the builds). Asked again, the answer is read from the Learning: 2 steps, 0 model tokens, 0.93 s.
- After the test, three rules changed: a run that hit the 150 s timeout now counts as "run didn't tell"; #29831 (a request for a new flag, not a bug) is left out; and (added 2026-12-17) an issue GitHub labels a feature request (kind/enhancement or kind/new-feature, without kind/bug or kind/failing-test) is never answered PROVEN. Asked about one, the app says it is a feature request, not a bug, so there is nothing to prove; its Learnings are not used as answers, the team agent skips them and the curator cannot promote them ([lib/scope.mjs](lib/scope.mjs)). 7 issues run so far are feature requests by their labels; #1002 ("[YSQL] Add support for ALTER SEQUENCE") and #34277 ("[YSQL] Skip the read for an integer equality whose value the column type cannot hold") had been answered PROVEN before this rule. #34277 is labelled kind/enhancement although Yugabyte's 2025.2.8.0 release notes list it under bug fixes; it was one of the issues in the pre-registered test, whose numbers above are unchanged. Proven answers under the new rules: 39/40. #29831 had already been promoted, and Meko cannot delete a promoted memory, so the app ignores it.
- A proof needs a control (rule added 2026-12-12, after a judge found a script that printed BUG on every build of a fixed issue): an issue's runs count as proofs only when the same script showed the bug on at least one build and came back clean on another. 42 issues have no control yet; their runs stay visible but answer UNPROVEN. Checked post hoc against every release-note label we have ([eval/cases.jsonl](eval/cases.jsonl)): proven answers with a control were 95.0% right (421/443); the ones without were 55.2% (32/58), no better than a coin.
- Corpus so far: 278 issues run, 131 with a proof, 634 proven (issue, release) pairs from 1230 runs on 107 releases (feature requests count as runs, never as proofs).

**Can provers learn from each other's failed scripts? Not measurably yet.** A lead agent read 93 first scripts that failed and wrote 18 lessons, stored as Meko memories and promoted to Collective Memory (they are on the Team page). Two pre-registered tests, first attempts only, scored against the release notes on issues the lessons were not made from:

| test | issues / pairs | right proofs with lessons | without | difference (95% CI) | wrong proofs with / without |
|---|---|---|---|---|---|
| [Test 1: all 18 lessons](eval/prereg-lessons.md) | 45 / 142 | 46 | 58 | -12 (-30 to 7) | 3 / 7 |
| [Test 2: 14 lessons, new issues](eval/prereg-lessons-v2.md) | 45 / 148 | 59 | 56 | +3 (-10 to 16) | 5 / 5 |

In test 1, four lessons told the prover to give up on whole kinds of bugs, and it gave up on bugs it could have proven. Test 2 dropped those four and used new issues; the gain is inside the noise. Neither test shows a gain, so provers do not read the lessons by default. What does carry over between agents is the proofs themselves: an approved Learning answers the next agent with no new run (see "With and without Meko").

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

- `conversation_create`: one Meko conversation per question; that ask's other Meko calls are made in it and the card shows its id. If Meko is slow, the ask goes on without a conversation and the trace says so.
- `conversation_add_message` (added 2026-12-17): after the answer is sent, the ask's decision trace is written into that conversation, one message per step (the step's agent, action, time and note in its metadata) and one last message with the question and the answer ([lib/mekotrace.mjs](lib/mekotrace.mjs)). The card's "How we know" then reads it back with `conversation_get` and says "Trace read from Meko conversation <id>". Meko queues these writes, and they showed up in conversation_get 4 to 8 s later when we measured, so until every step is there (or if the Meko read fails, or for asks made before this change) the card shows the copy kept in AMP Postgres (vt_asks) and says so. Team-agent asks write their trace into their own conversation the same way; the Team page does not read it back.
- `memory_get_by_id` (a private Learning) or `memory_get_all` with promoted=true (Collective Memory, re-read at most every 60 s): reads the Learning for the issue. A PROVEN answer needs two things: a run on that exact release in the proofs (with a control, and not a feature request), and the Learning's own text, as Meko returns it, stating that release's verdict. If the Meko read fails, the Learning's copy in AMP Postgres is used and the card says "amp copy".
- Pasted report only: `memory_search` and `knowledgebase_search` (5 results each), fused by reciprocal rank with a keyword index the app keeps itself (BM25 over the proven issues' titles and bug signatures, not Meko). When the model works, it picks the matching issue from that list. While live model checks are paused, as now, the app offers "Meko's best match: #N (no model check)" when both Meko searches rank the same proven issue first, with one click to ask about it; otherwise it lists the candidates and picks none. Counted on the rows of the report-matching test, with the method written and pushed before the count ([eval/prereg-meko-agree.md](eval/prereg-meko-agree.md), [eval/meko-agree/result.json](eval/meko-agree/result.json)): both searches agreed on 12 of 153 release-note queries, and the issue they agreed on was right 10 times (83.3%, 95% CI 55.2% to 95.3%); the other 141 get only the candidate list. A small sample, and the rows are from 2026-12-12, so live rankings can differ. A judge's clear report of #35565 got no offer, because memory_search ranked another issue first, so we tested three other model-free rules on the same rows, with the rules and the decision pushed before the count ([eval/prereg-match-rule.md](eval/prereg-match-rule.md), [eval/match-rule/result.json](eval/match-rule/result.json)): two of the three searches agree on the first issue (64 right of 84 offered, 76.2%, 95% CI 66.1% to 84.0%), the knowledge base and the keyword index agree (20 of 33, 60.6%), and the fused top 1 with a margin (22 of 60, 36.7%). Each offers more right answers but is wrong more often than the current rule's 10 of 12, so by the rule we fixed first the current rule stays. The first candidate in the list is still the best match by search, marked as not a verdict.
- `track_token_usage`: once per ask, under that ask's conversation trace, tied to the answer message: the model tokens the ask used (0 while the model is paused, recorded as "LLM Response (no model call)").
- AMP Postgres, the datapack's own YugabyteDB (YSQL) database: every ask is logged (vt_asks), an unproven question queues a run (vt_queue), and the Learning ledger (vt_learnings) says which Learning is current for each issue.

Also Meko, outside the answer path: the prover writes each proof as a Learning (`memory_add`, with the script and run logs stored by `artifact_put`); the checker or the curator promotes it (`memory_promote`); the team agent reads only Collective Memory (`memory_get_all` promoted, and `knowledgebase_search` for a question without an issue number).

Outside Meko: the release runs. Running a reporter's SQL on an exact YugabyteDB release needs a machine that downloads that release's tarball, boots it and runs ysqlsh; Meko stores and searches memory and does not run code. The batch runs ran on our own compute ([tools/prover/](tools/prover/)); queued runs run in a free Kaggle CPU notebook ([tools/worker/run.sh](tools/worker/run.sh)). A judge model reads each run's output, also outside Meko, unless the output is identical to a build already judged. The runs themselves are kept in [data/proofs.json](data/proofs.json) and the vt_proofs table in AMP Postgres.

## How Meko is used

| Meko part | what it does here |
|---|---|
| Conversations | every ask opens one, and that ask's Meko calls are made in it; its decision trace is written there (conversation_add_message, one message per step and one for the answer) and the card reads it back (conversation_get); an AMP copy (vt_asks) is shown until Meko has every step |
| Memory (private) | each proof is written by the prover agent as a release-scoped Learning (memory_add) |
| Learnings and promotion | the curator page approves (memory_promote) or rejects, signed with the curator's name and gated by the curator key; rejected Learnings are never answered as proven; an answer from a Learning no curator approved yet says so |
| Collective Memory / knowledge base | promoted Learnings are read back with memory_get_all(promoted) and found by knowledgebase_search; the team agent reads only these |
| Artifacts | the script and every run log behind a Learning are stored with artifact_put |
| Token tracking | every ask records its model tokens with track_token_usage under its conversation trace (0 while the model is paused) |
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
- The worker only re-runs scripts that exist on a new release. A brand-new issue still needs the batch prover to write its first script; until then its job is marked "no repro script for this issue yet". The app starts a worker at most every 30 minutes, and a pass over 4 releases takes several minutes (median 4.5 min from claim to judged result).
- In the test the unproven fallback was claude-sonnet-4-6; the live site used a smaller model through a capped relay, and that budget is now used up: live model checks are paused, so there is no model guess, no model match for a pasted report, and a queued run whose output matches no judged build stays UNCLEAR.

Built by AI agents (Claude) run by Touko Ursin, for ContextCon: Remember Everything.
