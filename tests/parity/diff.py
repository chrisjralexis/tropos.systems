# Pixel diff for parity screenshots. Usage: python3 -I tests/parity/diff.py <outDir>
import json, sys, os
from PIL import Image, ImageChops
out = sys.argv[1]
shots = json.load(open(os.path.join(out, 'shots.json')))
res = {}
for view, s in shots.items():
    a, b = Image.open(s['proto']).convert('RGB'), Image.open(s['react']).convert('RGB')
    h = max(a.height, b.height); w = max(a.width, b.width)
    pa, pb = Image.new('RGB', (w, h), 'white'), Image.new('RGB', (w, h), 'white')
    pa.paste(a, (0, 0)); pb.paste(b, (0, 0))
    d = ImageChops.difference(pa, pb).convert('L').point(lambda x: 255 if x > 40 else 0)
    changed = d.histogram()[255]
    res[view] = {'diff_pct': round(100 * changed / (w * h), 3), 'proto_h': a.height, 'react_h': b.height}
json.dump(res, open(os.path.join(out, 'parity.json'), 'w'), indent=1)
for k, v in res.items(): print(f"{v['diff_pct']:7.3f}%  {k}  (h {v['proto_h']} vs {v['react_h']})")
