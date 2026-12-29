#!/usr/bin/env bash
# Bakes every asset, one Blender at a time (16 GB laptop).
cd "$(dirname "$0")"
[ $# -eq 0 ] && set -- probe companion truck drone house station
for a in "$@"; do
  s=$(date +%s)
  if [ "$a" = probe ] || [ "$a" = drone ]; then ./run.sh $a.py bake; else ./run.sh props.py $a bake; fi 2>&1 | grep -E "TRIS|EXPORT|rror|line "
  echo "$a took $(( $(date +%s) - s ))s"
done
