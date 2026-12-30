# Pictures for phones: every assets/tex/*.avif as WebP, at half size where the longer side is over 1024 (the size the phone level uses anyway).
# WebP because every iPhone since iOS 14 reads it; half size because a phone then never holds the full picture in memory. Only files that have changed are made again.
#   ../venv/bin/python build/phonetex.py          writes build/phone/tex/*.webp and list.json
import glob, os, json, hashlib, sys
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
R = os.path.dirname(os.path.abspath(__file__)); A = R + '/../assets/tex/'; O = R + '/phone/tex/'; os.makedirs(O, exist_ok=True)
LOSSLESS = {'gclass', 'cards', 'hands'}    # numbers, not colours
HALF = {'tyre'}                            # half size although it is not large (world.js, small())
Q = {'amb': 92, 'cz1': 92, 'cz2': 92, 'cz3': 92, 'cz4': 92, 'cz1a': 88, 'gdet': 92, 'ground': 90, 'skids': 78, 'tone': 82, 'film': 82, 'far0': 86, 'far1': 86, 'gnear': 82, 'gmid': 84, 'clouda': 84, 'cloudc': 88, 'tyre': 92}
def twigs(im):
    # twig cards: every channel has its own meaning, halved colours would eat the thin leaves. So without losses, in steps of 8, and one flat value where there is no leaf near by
    import numpy as np; a = np.asarray(im).astype(int); g = a[..., 1]; r = np.clip((a + 4) // 8 * 8, 0, 255); r[..., 1][g < 14] = 0; r[..., 1][g > 246] = 255; h, w = g.shape
    far = np.asarray(Image.fromarray((g > 14).astype(np.uint8) * 255).resize((w // 8, h // 8), Image.BOX).resize((w, h), Image.NEAREST)) == 0; r[..., 0][far] = 90; r[..., 2][far] = 128; return Image.fromarray(r.astype(np.uint8))
L = R + '/phone/list.json'; old = json.load(open(L)) if os.path.exists(L) else {}; new = {}; tot = tin = 0
for p in sorted(glob.glob(A + '*.avif')):
    if p.endswith('_h.avif'): continue          # half size already; the phone set is made from the full picture
    n = os.path.basename(p)[:-5]; b = open(p, 'rb').read(); h = hashlib.sha256(b).hexdigest()[:12] + ('L' if n in LOSSLESS else str(Q.get(n, 88))) + ('h' if n in HALF else ''); f = O + n + '.webp'
    if old.get(n) != h or not os.path.exists(f):
        im = Image.open(p); im = im.convert('RGB'); w, k = im.size, .5 if max(im.size) > 1024 or n in HALF else 1
        if k < 1: im = im.resize((int(w[0] * k), int(w[1] * k)), Image.LANCZOS)
        if n == 'cards': im = twigs(im)
        im.save(f + '.new', 'WEBP', method=4, **({'lossless': True, 'quality': 60} if n in LOSSLESS else {'quality': Q.get(n, 88)}))
        os.replace(f + '.new', f); print(f'{n:8s} {w[0]}x{w[1]} -> {im.size[0]}x{im.size[1]}  {len(b)//1024:5d} KB -> {os.path.getsize(f)//1024:5d} KB'); sys.stdout.flush()
    new[n] = h; tot += os.path.getsize(f); tin += len(b)
for f in glob.glob(O + '*.webp'):
    if os.path.basename(f)[:-5] not in new: os.remove(f)
json.dump(new, open(L, 'w')); print(f'{len(new)} pictures, {tin/1e6:.1f} -> {tot/1e6:.1f} MB')
