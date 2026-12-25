#!/bin/bash
# the package → branch rsh-data (one commit, no history). A model that failed this time keeps its previous file.
set -e
A="https://x-access-token:$GITHUB_TOKEN@github.com/$GITHUB_REPOSITORY"; O=/tmp/rsh_old
rm -rf $O; git clone -q --depth 1 -b rsh-data "$A" $O 2>/dev/null || mkdir -p $O/models
python3 - "$1" $O <<'P'
import json, os, shutil, sys, time
n, o = sys.argv[1], sys.argv[2]; I = json.load(open(f'{n}/models/index.json')); have = {m['id'] for m in I['models']}
try: old = json.load(open(f'{o}/models/index.json'))['models']
except Exception: old = []
for m in old:
    f = f"{o}/models/{m['id']}.ctw"
    if m['id'] not in have and os.path.exists(f) and m['until'] / 1000 > time.time() + 48 * 3600: shutil.copy(f, f'{n}/models/'); I['models'].append(m); print('zadržan prethodni', m['id'])
order = ['dir_ecmwf', 'dir_ukmo', 'dir_icon', 'dir_gfs', 'dir_gem', 'dir_arpege', 'dir_aifs', 'marine']; I['models'].sort(key=lambda m: order.index(m['id']) if m['id'] in order else 99)
for f in ('models/index.json', 'latest.json'): json.dump(I, open(f'{n}/{f}', 'w'))
print('paket:', [m['id'] for m in I['models']])
P
cd "$1"; rm -rf .git; git init -q; git checkout -q -b rsh-data; git add models latest.json
git -c user.name=ctw-ci -c user.email=ci@users.noreply.github.com commit -qm "RSH paket $(date -u +%FT%TZ)"; git push -qf "$A" rsh-data && echo objavljeno
