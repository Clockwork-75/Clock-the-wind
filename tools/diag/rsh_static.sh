#!/bin/bash
# static charts for Clock the RSH → branch rsh-static
set -e; cd "$(dirname "$0")/../.."; O=/tmp/rshs; mkdir -p $O; python3 -m venv /tmp/ve; /tmp/ve/bin/pip install -q rasterio shapely pyogrio geopandas numpy
B=https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson; curl -sfLo /tmp/50.json $B/ne_50m_land.geojson & curl -sfLo /tmp/10.json $B/ne_10m_land.geojson & wait
/tmp/ve/bin/python tools/basemap/build_world.py /tmp/50.json /tmp/10.json $O/world.json 110,-48,180,-9 & /tmp/ve/bin/python -u tools/rsh/build_static.py $O; wait; ls -la $O
cd $O; git init -q; git checkout -qb rsh-static; git add .; git -c user.name=ctw-ci -c user.email=ci@users.noreply.github.com commit -qm "karte za Clock the RSH"; git push -qf "https://x-access-token:$GH_TOKEN@github.com/$GITHUB_REPOSITORY" rsh-static && echo objavljeno na rsh-static
