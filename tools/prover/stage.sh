#!/bin/bash
# usage: stage.sh SHARD_DIR ROUND   (ROUND 1 also runs gen)
set -u; D=$1; R=$2; cd $D
[ -n "${LLM_KEY:-}${LLM_BASE_URL:-}" ] || export LLM_KEY=$(claude-cliproxy-key 2>/dev/null)
log(){ echo "$(date -u +%FT%TZ) $*" >> $D/pipe.log; }
if [ $R = 1 ] && [ ! -s llm/gen.out.jsonl ]; then
  python3 driver.py gen && node llm.mjs llm/gen.in.jsonl llm/gen.out.jsonl >> pipe.log 2>&1 && python3 driver.py ingest_gen >> pipe.log 2>&1 || { log gen failed; exit 1; }
fi
python3 driver.py mkround $R >> pipe.log 2>&1
n=$(wc -l < rounds/r$R/jobs.tsv); log "round $R jobs $n"
[ "$n" = 0 ] && { log nothing to run; exit 0; }
if [ -n "${PROVER_LOCAL:-}" ]; then (cd rounds/r$R && bash run_jobs.sh jobs.tsv) 2>&1 | tee -a pipe.log   # GitHub Actions: this runner is the sandbox
else (cd rounds/r$R && drun --setup "$(cat ../../setup.sh)" --timeout 230 -- bash run_jobs.sh jobs.tsv) >> pipe.log 2>&1; fi
log "drun r$R exit $?"
python3 driver.py ingest_out $R >> pipe.log 2>&1
python3 driver.py judge $R >> pipe.log 2>&1
rm -f llm/r$R-judge.out.jsonl
node llm.mjs llm/r$R-judge.in.jsonl llm/r$R-judge.out.jsonl >> pipe.log 2>&1
python3 driver.py ingest_judge $R >> pipe.log 2>&1
log "stage $R done"
