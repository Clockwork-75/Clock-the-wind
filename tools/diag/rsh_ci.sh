#!/bin/bash
# one CI entry for the Clock the RSH checks (CHECK: rsh in clockw-check.yml); edit freely on the branch
for k in "" 2 3; do timeout 280 python3 tools/diag/rsh_probe$k.py >/tmp/p$k.txt 2>&1 & done; wait; for k in "" 2 3; do echo "### $k"; cat /tmp/p$k.txt; done
mkdir -p shots
