"""Test helper: put one freshly built model (e.g. dir_claef) into the downloaded live package: data/models/index.json."""
import json, sys, shutil
src, dst, mid, after = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
a = json.load(open(f'{src}/index.json')); b = json.load(open(f'{dst}/index.json'))
m = next(x for x in a['models'] if x['id'] == mid)
shutil.copy(f'{src}/{mid}.ctw', f'{dst}/{mid}.ctw')
ms = [x for x in b['models'] if x['id'] != mid]
k = next((i + 1 for i, x in enumerate(ms) if x['id'] == after), 0)
b['models'] = ms[:k] + [m] + ms[k:]
json.dump(b, open(f'{dst}/index.json', 'w'))
print('index:', [(x['id'], x['mb']) for x in b['models']])
