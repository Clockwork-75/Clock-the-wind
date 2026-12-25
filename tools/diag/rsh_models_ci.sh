# on GitHub: the RSH forecast package + BOM measurements, results left on the branch rsh-test
set -e
python3 -m venv /tmp/v && /tmp/v/bin/pip -q install omfiles s3fs numpy scipy eccodes 2>&1 | tail -1
( timeout 100 python3 -u tools/rsh/collect.py /tmp/obsrsh > /tmp/obs.log 2>&1 || echo "collect izlaz $?" >> /tmp/obs.log ) &
time CTW_PY=/tmp/v/bin/python timeout 560 node tools/rsh/build_package.mjs /tmp/rshdata || true
wait; echo "### BOM"; cut -c1-260 /tmp/obs.log | tail -75; ls -la /tmp/rshdata/models /tmp/obsrsh
rm -rf /tmp/pub; mkdir /tmp/pub; cp -r /tmp/rshdata/models /tmp/rshdata/latest.json /tmp/pub/; cp /tmp/obsrsh/obs.json /tmp/pub/; cd /tmp/pub; git init -q; git checkout -q -b rsh-test; git add .; git -c user.name=ctw-ci -c user.email=ci@users.noreply.github.com commit -qm test
git push -qf "https://x-access-token:$GITHUB_TOKEN@github.com/$GITHUB_REPOSITORY" rsh-test && echo objavljeno
