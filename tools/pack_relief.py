"""Relief pictures for offline use in a few bundles (~5 MB) instead of 145 small files: GitHub Pages limits the number of requests
from one network, and a boat or a home with several devices reached it at once. Written at publishing, not kept in git.
paket.json = [[file, [[picture, bytes], …]], …]; a bundle is its pictures one after another."""
import json, os, sys
R = sys.argv[1] if len(sys.argv) > 1 else 'data/relief'; x = json.load(open(f'{R}/index.json')); lev = lambda p, l: [f'{p}_{a}_{b}' for a, b in l]
# the seabed and the topographic land; the photographic land is read only by those who choose it
packs, size = [[]], 0
for n in lev('s8', x['sea']) + ['topo/' + n for n in ['eu', 'ad'] + lev('r8', x['tiles']['8']) + lev('r9', x['tiles']['9']) + lev('r6', x['tiles']['6'])]:
    s = os.path.getsize(f'{R}/{n}.webp')
    if packs[-1] and size + s > 5.2e6: packs.append([]); size = 0
    packs[-1].append([n, s]); size += s
for i, p in enumerate(packs):
    with open(f'{R}/paket{i}.bin', 'wb') as f: [f.write(open(f'{R}/{n}.webp', 'rb').read()) for n, _ in p]
json.dump([[f'paket{i}.bin', p] for i, p in enumerate(packs)], open(f'{R}/paket.json', 'w'), separators=(',', ':')); print('reljef:', sum(map(len, packs)), 'slika u', len(packs), 'paketa')
