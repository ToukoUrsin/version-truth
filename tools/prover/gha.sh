#!/bin/bash
# One pass of the live prover on a GitHub Actions runner (.github/workflows/prover.yml).
# The runner is the sandbox: for each queued (issue, release) it downloads that release's tarball from
# downloads.yugabyte.com, boots a fresh single-node cluster, runs the reporter's SQL with ysqlsh, and a model
# reads the output (BUG / OK / unclear). New verdicts go to AMP (vt_proofs) and become private Meko Learnings
# that wait for a curator. The job log of this run is public and linked from the app.
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd); cd "$ROOT"
export PROVER_LOCAL=1 BATCH_LABEL="gha/run-${GITHUB_RUN_ID:-local}"
export RUN_URL="${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-ToukoUrsin/version-truth}/actions/runs/${GITHUB_RUN_ID:-0}"
EVD=${RUNNER_TEMP:-/tmp}/prover; B=$EVD/q$(date -u +%Y%m%d%H%M); mkdir -p "$EVD"
node tools/prover/queue.mjs pull "$B"
n=$(python3 -c "import json,sys;print(len(json.load(open(sys.argv[1]))))" "$B/jobs.json")
if [ "$n" = 0 ]; then echo "queue empty"; exit 0; fi
cat "$B/jobs.json"
node tools/prover/proofs_dump.mjs data/proofs.json
python3 tools/prover/prep_queue.py "$EVD" "$B"
for R in 1 2 3; do bash "$B/stage.sh" "$B" $R || true; done
echo "----- prover log -----"; cat "$B/pipe.log" || true
python3 tools/prover/build_proofs.py --batch "$B" data/proofs.json data/proofs.json
issues=$(cat "$B/changed.txt")
if [ -n "$issues" ]; then node scripts/push_proofs.mjs $issues; node scripts/seed_learnings.mjs $issues; fi
node tools/prover/queue.mjs done "$B"
echo "batch done: $n jobs, issues changed: ${issues:-none}"
