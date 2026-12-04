#!/bin/sh
# The baselines for two builds, one workflow at a time, alternating, so both
# see the projects as they are now. Each build is served on 5199 in turn (the
# warm profile's IndexedDB belongs to that origin), and the service worker is
# cleared at every switch.
#   sh compare.sh <before-dist> <after-dist> <out-dir>
before=$1; after=$2
mkdir -p "${3:-results/compare}"
out=$(cd "${3:-results/compare}" && pwd)
root=$(cd .. && pwd)
mkdir -p $out/before $out/after
serve() {
  pkill -f -- "vite preview --outDir $root" ; sleep 1
  (cd $root && PORT=5199 pnpm exec vite preview --outDir "$1" > $out/serve.log 2>&1 &)
  for i in $(seq 60); do curl -s -o /dev/null http://localhost:5199/ && break; sleep 1; done
  timeout -s KILL 120 node clear-sw.mjs
  pkill -9 -f -- "--user-data-dir=.*profiles/warm"
}
run() { # build-label dist project seq runs [extra args]
  label=$1; dist=$2; shift 2
  serve "$dist"
  echo "== $label $*"
  timeout -s KILL 2400 node run.mjs --project $1 --seq $2 --runs $3 --out $out/$label $4 $5
  pkill -9 -f -- "--user-data-dir=.*profiles/warm"
}
for p in small large; do
  for s in browse history overlays compare review; do
    run before $before $p $s 5
    run after $after $p $s 5
  done
done
run before $before small merge 5
run after $after small merge 5
run before $before large merge 1 --step-timeout 90000
run after $after large merge 1 --step-timeout 240000
pkill -f -- "vite preview --outDir $root"
echo COMPARE DONE
