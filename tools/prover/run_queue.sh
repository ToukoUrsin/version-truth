#!/bin/bash
# One pass of the prover worker: questions the app answered UNPROVEN were queued in AMP (vt_queue).
# This pulls them, runs the reporter's SQL on those exact YugabyteDB releases (drun sandboxes),
# rebuilds the proofs, and writes each new result as a private Meko Learning for a curator to approve.
# usage: EVENT_DIR=... tools/prover/run_queue.sh
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd); EV=${EVENT_DIR:?set EVENT_DIR}
B=${BATCH_ROOT:-$EV/up3/queue}/q$(date -u +%Y%m%d%H%M)
cd "$ROOT"
node tools/prover/queue.mjs pull "$B"
n=$(python3 -c "import json,sys;print(len(json.load(open(sys.argv[1]))))" "$B/jobs.json")
if [ "$n" = 0 ]; then rmdir "$B" 2>/dev/null || rm -rf "$B"; echo "queue empty"; exit 0; fi
python3 tools/prover/prep_queue.py "$EV" "$B"
for R in 1 2 3; do bash "$B/stage.sh" "$B" $R; done
python3 tools/prover/build_proofs.py "$EV" data/proofs.json
node scripts/push_proofs.mjs
issues=$(python3 -c "import json,sys;print(' '.join(sorted({str(j['issue']) for j in json.load(open(sys.argv[1]))})))" "$B/jobs.json")
node scripts/seed_learnings.mjs $issues
node tools/prover/queue.mjs done "$B"
echo "batch $B done"
