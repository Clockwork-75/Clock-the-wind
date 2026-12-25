#!/bin/bash
# Clock the RSH source checks, all at once, each with its own time limit
cd "$(dirname "$0")"; L=(rsh_probe[0-9]*.py)
for f in "${L[@]}"; do timeout 100 python3 -u $f >/tmp/$f.txt 2>&1 & done; wait
for f in "${L[@]}"; do echo "### $f"; cat /tmp/$f.txt; done
