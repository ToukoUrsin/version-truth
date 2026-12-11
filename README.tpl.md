# Version Truth

**Is this yugabyte-db bug in my release? Proven, or flagged.**

Live: https://version-truth-yb.fly.dev · Film: {{film}} · Every number below comes from [public/numbers.json](public/numbers.json) (commit {{commit}}).

You give a yugabyte-db issue (number, link, or a pasted bug report) and the release you run. Version Truth answers one of two ways:

- **PROVEN.** An agent ran a script built from the reporter's own SQL (plus a self-check) on that exact YugabyteDB release build (the public release tarball, one node) and a judge read the output. The answer shows the run log, the script, and the release strip of every build that script ran on. It is read back from a Meko Learning, not from a model.
- **UNPROVEN.** No run covers that release yet. You still get the model's answer, marked as a proposal, and a prover job is queued in Postgres. When the run lands it becomes a private Meko Learning; a human approves it on the curator page and it is promoted to Collective Memory, where a second agent can use it.

## Does it work?

A test written down before it was run ([eval/prereg-hybrid.md](eval/prereg-hybrid.md)): {{headline.n_pairs}} (issue, release) questions from {{headline.n_issues}} real yugabyte-db issues, scored against what Yugabyte's own public release notes say ([eval/cases.jsonl](eval/cases.jsonl)). Those labels were not made by this build.

| | right |
|---|---|
| Version Truth (proven or flagged) | **{{headline.product_acc%}}** ({{headline.product_correct}}/{{headline.n_pairs}}) |
| Same model reading the same thread, no runs | {{headline.baseline_acc%}} ({{headline.baseline_correct}}/{{headline.n_pairs}}) |
| Difference | **+{{headline.diff_pts}} pts**, 95% CI {{headline.ci.0}} to {{headline.ci.1}} (bootstrap over issues) |

- Proven answers: {{proven.acc%}} right on {{proven.n}} questions ({{proven.coverage%}} of all). The plain model got {{proven.baseline_acc%}} on those same questions.
- Unproven answers (flagged, model fallback): {{unproven.acc%}} on {{unproven.n}}. That is why they are flagged.
- With and without Meko, live ([eval/meko-with-without.json](eval/meko-with-without.json)): on the {{meko.n_pairs}} proven questions, answers read back from the Meko Learnings were {{meko.with_acc%}} right with {{meko.with_model_tokens}} model tokens (median Meko read {{meko.read_ms_median}} ms). Without them, the model alone: {{meko.without_acc%}}.
- Corpus so far: {{corpus.issues_run}} issues run, {{corpus.issues_with_proof}} with a proof, {{corpus.proven_pairs}} proven (issue, release) pairs from {{corpus.runs}} runs on {{corpus.releases_run}} releases.

Release notes are not perfect labels: a note can name the wrong release, and some bugs only show on a multi-node cluster, which a one-node run cannot reproduce. Those cases end UNPROVEN or as a wrong PROVEN answer and count against us above.

## Real public artefacts it ran on

Each row is a public yugabyte-db issue whose reporter SQL was run on the public release tarballs (https://downloads.yugabyte.com/releases/<version>/yugabyte-<version>-<build>-linux-x86_64.tar.gz). Labels for the test come from the release notes at https://docs.yugabyte.com/preview/releases/ybdb-releases/ .

| issue | what the reporter saw | bug shows on | bug gone on |
|---|---|---|---|
| [#24819](https://github.com/yugabyte/yugabyte-db/issues/24819) | "WARNING:  relcache reference leak: relation "t_expr_idx" not closed" from a que | 2024.1.5.0, 2024.2.2.5 | 2024.1.6.0, 2024.2.3.0, 2026.1.3.2 |
| [#35565](https://github.com/yugabyte/yugabyte-db/issues/35565) | DISTINCT under a batched nested loop join returns duplicate keys | 2025.2.8.1, 2026.1.3.2 | 2025.2.9.0 |
| [#33845](https://github.com/yugabyte/yugabyte-db/issues/33845) | UPDATE that self-assigns a nullable column (v = v) alongside another assignment  | 2025.2.8.1, 2026.1.3.2 | 2025.2.9.0 |
| [#26266](https://github.com/yugabyte/yugabyte-db/issues/26266) | Boolean conditions are not considered for index predicates. | 2.20.9.0, 2024.1.5.0, 2024.2.2.5 | 2.20.10.0, 2024.1.6.0, 2024.2.3.0, 2026.1.3.2 |
| [#32223](https://github.com/yugabyte/yugabyte-db/issues/32223) | YB crashes during IOC on a unique index where the same column appears in both th | 2024.2.10.0, 2025.2.4.1, 2026.1.0.1 | 2024.2.11.0, 2025.2.5.1, 2026.1.1.0, 2026.1.3.2 |
| [#24824](https://github.com/yugabyte/yugabyte-db/issues/24824) | Key is not tablet tombstone error occurs in tables with rows >= 100000 upon sele | 2.20.8.1, 2.20.9.0, 2024.1.3.1, 2024.2.0.0 | 2024.1.4.0, 2024.2.1.0, 2026.1.3.2 |
| [#29685](https://github.com/yugabyte/yugabyte-db/issues/29685) | Negative costs in the new CBO lead to poor plan choice | 2024.2.6.1, 2025.1.2.2, 2025.2.0.1 | 2024.2.6.2, 2025.1.3.0, 2025.2.1.0, 2026.1.3.2 |
| [#32134](https://github.com/yugabyte/yugabyte-db/issues/32134) | partial index under BitmapOr returns rows outside a negated BETWEEN range | 2025.2.4.1, 2026.1.0.1 | 2024.2.10.0, 2024.2.11.0, 2025.2.5.1, 2026.1.1.0, 2026.1.3.2 |
| [#32550](https://github.com/yugabyte/yugabyte-db/issues/32550) | DISTINCT over join can return duplicate rows | 2025.2.5.2, 2026.1.1.2 | 2025.2.6.0, 2026.1.2.0, 2026.1.3.2 |
| [#33699](https://github.com/yugabyte/yugabyte-db/issues/33699) | SIGSEGV when running a row comparison query with NULL | 2025.2.6.0, 2026.1.1.2 | 2025.2.7.0, 2026.1.2.0, 2026.1.3.2 |
| [#27945](https://github.com/yugabyte/yugabyte-db/issues/27945) | Effect of ALTER ROLE .. SET GUC is not visible in sessions on a different db | 2024.2.4.2, 2025.1.0.1 | 2024.2.5.0, 2025.1.1.1, 2026.1.3.2 |
| [#30917](https://github.com/yugabyte/yugabyte-db/issues/30917) | [Time Travel] ALTER Database set yb_read_time causes subsequent queries to fail | 2026.1.0.1 | 2026.1.1.0, 2026.1.3.2 |
| [#36130](https://github.com/yugabyte/yugabyte-db/issues/36130) | UPDATE/DELETE by key with a different integer width parameter fails under force_ | 2025.2.8.1, 2025.2.9.0, 2026.1.3.2 | none |

The full list is in [data/proofs.json](data/proofs.json) and on the Proofs page of the live site.

## How Meko is used

| Meko part | what it does here |
|---|---|
| Conversations | every ask opens one; the decision trace on the answer card is that conversation |
| Memory (private) | each proof is written by the prover agent as a release-scoped Learning (memory_add) |
| Learnings and promotion | the curator page approves (memory_promote) or rejects; rejected Learnings are never answered as proven |
| Collective Memory / knowledge base | promoted Learnings are read back with memory_get_all(promoted) and found by knowledgebase_search; the team agent reads only these |
| Artifacts | the script and every run log behind a Learning are stored with artifact_put |
| Token tracking | model answers report their tokens with track_token_usage |
| AMP Postgres (YugabyteDB YSQL) | the datapack's own database holds the Learning ledger, asks, the prover queue, proofs and agent events |
| Search | a pasted bug report is matched with memory_search plus knowledgebase_search |

The loop: UNPROVEN ask → queue row in AMP → [tools/prover/run_queue.sh](tools/prover/run_queue.sh) runs the reporter's SQL on those releases → new private Learning → human approves → the same ask is now PROVEN, and the team agent ([agents/team-agent.mjs](agents/team-agent.mjs)) answers from Collective Memory without a model call.

Meko's own self-learning tools (selflearning_status, _shortfalls) are readable on our free account, but selflearning_verify returns the free-tier limit, so the loop above is our own and does not use them.

## Run it

```
npm ci
MEKO_API_KEY=... MEKO_DATAPACK=... AMP_VT_PG_PASSWORD=... AMP_PG_HOST=... AMP_PG_PORT=... LLM_API_KEY=... node server.mjs   # http://localhost:8080
node agents/team-agent.mjs "is #24819 in 2024.2.2.5?"                                                                        # the second agent
EVENT_DIR=... tools/prover/run_queue.sh                                                                                       # one prover pass
```

Layout: `server.mjs` (API and pages), `lib/vt.mjs` (the answerer), `lib/curator.mjs` (writes and promotes Learnings), `lib/collective.mjs` (reads them back), `tools/prover/` (script generation, runs on release builds, judge), `eval/` (test, labels, results), `scripts/numbers.py` (builds numbers.json).

## Limits

- One-node runs: bugs that need several nodes, upgrades or long soaks end UNPROVEN or UNCLEAR.
- The prover runs in sandboxes, not on the live site; queued jobs are run in batches.
- In the test the unproven fallback was claude-sonnet-4-6; the live site uses a smaller model through a capped relay.

Built by AI agents (Claude) run by Touko Ursin, for ContextCon: Remember Everything.
