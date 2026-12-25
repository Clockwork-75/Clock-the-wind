# on GitHub: how fast the two big models are read
python3 -m venv /tmp/v && /tmp/v/bin/pip -q install omfiles s3fs numpy scipy eccodes 2>&1 | tail -1
A=$(( ($(date +%s)/3600-1)*3600000 )); B=$((A+9*86400000))
for m in gfs ecmwf icon; do ( timeout 400 /tmp/v/bin/python tools/rsh/om_models.py $m $A $B -45 -32.5 145.5 154.5 /tmp/$m.bin 2>&1 | sed "s/^/[$m] /" ) & done; wait; ls -la /tmp/*.bin
