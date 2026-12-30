"""Everything built (fences, buildings, bridges, signs) from assets/struct.bin as one OBJ file, x east, y north, z up: python3 tools/struct2obj.py [struct.obj]      needs numpy"""
import os, sys, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); import gpk_read
meta, a = gpk_read.read(HERE + '/../assets/struct.bin'); name = sys.argv[1] if len(sys.argv) > 1 else 'struct.obj'; n = 1; faces = 0
with open(name, 'w') as out:
    for i, q in enumerate(meta['chunks']):              # one block after the other: 16-bit positions inside the box lo..hi of the block
        lo, hi = np.array(q['lo']), np.array(q['hi']); v = lo + a['pos'][q['v0']:q['v0'] + q['nv']].astype(float) / 65535 * (hi - lo)
        t = a['idx'].reshape(-1)[q['t0'] * 3:(q['t0'] + q['nt']) * 3].reshape(-1, 3).astype(int) + n; n += len(v); faces += len(t)
        out.write('g part%d\n' % i); np.savetxt(out, v, 'v %.3f %.3f %.3f'); np.savetxt(out, t, 'f %d %d %d')
print(name, 'written:', faces, 'triangles in', len(meta['chunks']), 'parts')
