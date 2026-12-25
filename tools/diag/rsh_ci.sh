#!/bin/bash
# Clock the RSH on three devices + the Adriatic app against the released one; everything at once
W=http://localhost:8080; bash tools/rsh/assemble.sh
git fetch -q --depth 1 origin rsh-data && git archive FETCH_HEAD models latest.json | tar x -C rsh/data; ls -la rsh/data/models
mkdir -p data/models /tmp/old; L=https://clockwork-75.github.io/Clock-the-wind/data; curl -sSL -o data/models/index.json $L/models/index.json; curl -sSL -o data/models/points.json $L/models/points.json
for id in $(python3 -c "import json;print(' '.join(m['id'] for m in json.load(open('data/models/index.json'))['models']))"); do curl -sSL -o data/models/$id.ctw $L/models/$id.ctw & done; wait
git fetch -q --depth 1 origin main && git archive FETCH_HEAD | tar x -C /tmp/old && cp -r data/models /tmp/old/data/; (cd /tmp/old && python3 -m http.server 8081 >/dev/null 2>&1 &); sleep 1
timeout 420 node tools/diag/adria_same.cjs $W/ http://localhost:8081/ >/tmp/r0 2>&1 &
for d in iphone ipad mac; do timeout 420 node tools/diag/rsh_check.cjs $W/ $d >/tmp/r-$d 2>&1 & done; wait; cat /tmp/r0 /tmp/r-*
