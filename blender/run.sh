#!/usr/bin/env bash
# blender/run.sh script.py [args]  - headless build, log kept next to the renders
cd "$(dirname "$0")/.."; s=$1; shift
mkdir -p blender/renders
"/c/Program Files/Blender Foundation/Blender 5.0/blender.exe" -b --factory-startup --python-exit-code 1 --python "blender/$s" -- "$@" > "blender/renders/${s%.py}_$1.log" 2>&1
c=$?; grep -vE "Deprec|use_nodes|^$|\| Sample|Fra:" "blender/renders/${s%.py}_$1.log" | tail -12; exit $c
