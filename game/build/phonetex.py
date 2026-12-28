# Pictures for phones: every assets/tex/*.avif as WebP, at half size where the longer side is over 1024 (the size the phone level uses anyway).
# WebP because every iPhone since iOS 14 reads it; half size because a phone then never holds the full picture in memory. Only files that have changed are made again.
#   ../venv/bin/python build/phonetex.py          writes build/phone/tex/*.webp and list.json
import glob, os, json, hashlib, sys
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
R = os.path.dirname(os.path.abspath(__file__)); A = R + '/../assets/tex/'; O = R + '/phone/tex/'; os.makedirs(O, exist_ok=True)
LOSSLESS = {'gclass'}                      # numbers, not colours
Q = {'amb': 92, 'cz1': 92, 'cz2': 92, 'cz3': 92, 'cz4': 92, 'cz1a': 88, 'gdet': 92, 'ground': 90, 'skids': 78, 'tone': 82, 'film': 82, 'far0': 86, 'far1': 86, 'gnear': 82, 'gmid': 84, 'clouda': 84, 'cloudc': 88}
L = R + '/phone/list.json'; old = json.load(open(L)) if os.path.exists(L) else {}; new = {}; tot = tin = 0
for p in sorted(glob.glob(A + '*.avif')):
    if p.endswith('_h.avif'): continue          # half size already; the phone set is made from the full picture
    n = os.path.basename(p)[:-5]; b = open(p, 'rb').read(); h = hashlib.sha256(b).hexdigest()[:12] + ('L' if n in LOSSLESS else str(Q.get(n, 88))); f = O + n + '.webp'
    if old.get(n) != h or not os.path.exists(f):
        im = Image.open(p); im = im.convert('RGB'); w, k = im.size, .5 if max(im.size) > 1024 else 1
        if k < 1: im = im.resize((int(w[0] * k), int(w[1] * k)), Image.LANCZOS)
        im.save(f + '.new', 'WEBP', method=4, **({'lossless': True, 'quality': 60} if n in LOSSLESS else {'quality': Q.get(n, 88)}))
        os.replace(f + '.new', f); print(f'{n:8s} {w[0]}x{w[1]} -> {im.size[0]}x{im.size[1]}  {len(b)//1024:5d} KB -> {os.path.getsize(f)//1024:5d} KB'); sys.stdout.flush()
    new[n] = h; tot += os.path.getsize(f); tin += len(b)
for f in glob.glob(O + '*.webp'):
    if os.path.basename(f)[:-5] not in new: os.remove(f)
json.dump(new, open(L, 'w')); print(f'{len(new)} pictures, {tin/1e6:.1f} -> {tot/1e6:.1f} MB')
