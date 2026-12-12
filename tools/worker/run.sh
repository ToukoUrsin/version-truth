#!/bin/bash
# The prover worker. The app answers "UNPROVEN" when no run covers the release you asked about, and queues the question.
# This claims queued questions from the live app, runs each issue's repro script on that exact YugabyteDB release
# (official tarball, fresh single node, tools/prover/run_jobs.sh), and posts the raw output back. The app judges the
# output, adds the run to the proof, writes a new Meko Learning that supersedes the old one, and the checker promotes it
# when the bug window is clean. The app starts it in a free Kaggle CPU notebook when a runnable question waits
# (lib/worker.mjs maybeKick); it runs anywhere with bash, curl and python3. Needs VT_URL and WORKER_KEY.
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd); WD=$(mktemp -d); cd "$WD"
api(){ curl -fsS --retry 4 --retry-connrefused --retry-delay 15 -X POST -H "x-worker-key: $WORKER_KEY" -H 'content-type: application/json' --data-binary @- "$VT_URL/api/worker/$1"; }
echo "{\"max\": ${MAX_JOBS:-4}}" | api claim > claim.json
python3 -I "$ROOT/tools/worker/prep.py" claim.json
if [ ! -s jobs.tsv ]; then echo "queue empty"; exit 0; fi
cat jobs.tsv | cut -f1,2
bash "$ROOT/tools/prover/run_jobs.sh" jobs.tsv || true
for id in $(cut -f2 jobs.tsv); do
  python3 -I "$ROOT/tools/worker/body.py" "$id" | api result | head -c 600; echo
done
