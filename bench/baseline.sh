#!/bin/sh
# Clean baselines, one run at a time. Usage: sh baseline.sh <out-dir>
out=${1:-results/baseline}
for p in small large; do
  for s in browse history overlays compare review; do
    timeout -s KILL 2400 node run.mjs --project $p --seq $s --runs 5 --out $out
  done
done
timeout -s KILL 900 node run.mjs --project small --seq merge --runs 5 --out $out
timeout -s KILL 600 node run.mjs --project large --seq merge --runs 1 --step-timeout 90000 --out $out
pkill -9 -f -- "--user-data-dir=.*profiles/warm"
echo BASELINE DONE
