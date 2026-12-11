#!/bin/bash
# usage: run_jobs.sh jobs.tsv   (lines: VER-BUILD <tab> JOBID <tab> sqlfile)
set -u
J=$1; HERE=$(pwd); mkdir -p out
log(){ echo "$(date -u +%H:%M:%S) $*" | tee -a $HERE/out/run.log; }
log "host $(hostname) nproc=$(nproc) mem=$(free -g | awk '/Mem/{print $2}')G locale=$(locale -a | grep -i en_us | head -1)"
start_yb(){ ./bin/yugabyted start --base_dir=$BD --advertise_address=127.0.0.1 --ui=false >> $HERE/out/yugabyted-$V.log 2>&1 || ./bin/yugabyted start --base_dir=$BD --advertise_address=127.0.0.1 >> $HERE/out/yugabyted-$V.log 2>&1
  for i in $(seq 1 90); do ./bin/ysqlsh -h 127.0.0.1 -U yugabyte -tAc 'select 1' >/dev/null 2>&1 && return 0; sleep 2; done; return 1; }
stop_yb(){ ./bin/yugabyted stop --base_dir=$BD >/dev/null 2>&1; pkill -9 -f yb-master; pkill -9 -f yb-tserver; pkill -9 -f postgres; sleep 2; }
for VB in $(cut -f1 $J | sort -u); do
  V=${VB%-*}; B=${VB#*-}
  W=/tmp/yb/$V; rm -rf /tmp/yb; mkdir -p $W; cd $W
  t0=$(date +%s)
  if ! curl -fsSL -o yb.tgz "https://downloads.yugabyte.com/releases/$V/yugabyte-$V-$B-linux-x86_64.tar.gz"; then
    log "$V download FAILED"; awk -F'\t' -v vb=$VB '$1==vb{print $2}' $HERE/$J | while read id; do echo "HARNESS: release $VB download failed" > $HERE/out/$id.txt; done; cd $HERE; continue; fi
  tar xzf yb.tgz; rm -f yb.tgz; D=$(ls -d yugabyte-*/ | head -1); cd $D
  ./bin/post_install.sh >/dev/null 2>&1
  BD=/tmp/ybd; rm -rf $BD
  if ! start_yb; then log "$V boot FAILED"; awk -F'\t' -v vb=$VB '$1==vb{print $2}' $HERE/$J | while read id; do echo "HARNESS: release $VB failed to boot" > $HERE/out/$id.txt; done; stop_yb; cd $HERE; rm -rf /tmp/yb /tmp/ybd; continue; fi
  t1=$(date +%s); log "$V up in $((t1-t0))s"
  k=0
  while IFS=$'\t' read id f; do
    k=$((k+1)); DB=j$k
    ./bin/ysqlsh -h 127.0.0.1 -U yugabyte -c "create database $DB" >/dev/null 2>&1
    s=$(date +%s)
    timeout 150 ./bin/ysqlsh -h 127.0.0.1 -U yugabyte -d $DB -X -a -v ON_ERROR_STOP=0 -f $HERE/$f < /dev/null 2>&1 | head -c 30000 > $HERE/out/$id.txt; rc=${PIPESTATUS[0]}
    e=$(date +%s)
    alive=0; for i in $(seq 1 20); do ./bin/ysqlsh -h 127.0.0.1 -U yugabyte -tAc 'select 1' >/dev/null 2>&1 && { alive=1; break; }; sleep 2; done
    restarted=0
    if [ $alive = 0 ]; then stop_yb; start_yb && restarted=1; fi
    echo "HARNESS_META release=$V rc=$rc secs=$((e-s)) alive_after=$alive restarted=$restarted" >> $HERE/out/$id.txt
    log "$V $id rc=$rc $((e-s))s alive=$alive"
  done < <(awk -F'\t' -v vb=$VB '$1==vb{print $2"\t"$3}' $HERE/$J)
  stop_yb; cd $HERE; rm -rf /tmp/yb /tmp/ybd
done
log done
