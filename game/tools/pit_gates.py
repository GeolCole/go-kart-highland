"""The pits as the kart track really uses them (0.10.3): puts both gates and a few loose things right in assets/struct.bin and assets/near.bin.
  struct.bin  the row of five tyres with its chain that closes the way out becomes a part of its own (mesh 3), the sign beside it moves behind the tyres, three loose tyres and a cone in front of the lanes go
  near.bin    five double piles that stood inside that row go, the two rows in the west of the yard are added
python3 tools/pit_gates.py GAMEFOLDER        safe to run twice; the files are written new, never into the old ones (hard links)"""
import sys, os, json, gzip, struct, numpy as np
G = sys.argv[1].rstrip('/') + '/'; HERE = os.path.dirname(os.path.abspath(__file__)) + '/'; sys.path.insert(0, HERE); from gpk import Pack
PITS = json.load(open(HERE + 'pit_gates.json'))
def raw(path):  # integers as they are stored, with the ranges beside them
    r = gzip.decompress(open(path, 'rb').read()); assert r[:4] == b'HKP1'; n = struct.unpack('<I', r[4:8])[0]; h = json.loads(r[8:8 + n]); b = r[8 + n:]; o = []
    for a in h['arrays']:
        t = dict(u8='u1', i8='i1', u16='<u2', i16='<i2', u32='<u4', f32='<f4')[a['type']]; c, k = a['comps'], a['count']; d = b[a['off']:a['off'] + a['len']]
        if a['enc'] == 'raw': x = np.frombuffer(d, t).reshape(k, c)
        else: by = np.dtype(t).itemsize; p = np.frombuffer(d, 'u1').reshape(c, by, k).astype(np.uint64); z = sum(p[:, j] << np.uint64(8 * j) for j in range(by)); x = np.cumsum(np.where(z & np.uint64(1), -(z >> np.uint64(1)).astype(np.int64) - 1, (z >> np.uint64(1)).astype(np.int64)), 1).T.astype(t)
        o.append([a, x])
    return h['meta'], o
def save(meta, A, path):
    P = Pack(**meta)
    for a, x in A: P.add(a['name'], x, delta=a['enc'] != 'raw', **{k: a[k] for k in ('min', 'max') if k in a})
    P.save(path + '.new'); os.replace(path + '.new', path)
# ---------------------------------------------------------------- struct.bin
m, A = raw(G + 'assets/struct.bin'); C = m['chunks']
if any(c['mesh'] == 3 for c in C): print('struct.bin: done before')
else:
    D = {a['name']: x for a, x in A}; I = D['idx'].reshape(-1, 3).astype(np.int64); pos = D['pos'].astype(np.int64).copy(); out = []; t0 = 0; new = []; gate = None
    for c in C:
        lo, hi = np.array(c['lo']), np.array(c['hi']); q = slice(c['v0'], c['v0'] + c['nv']); V = lo + pos[q] / 65535 * np.maximum(hi - lo, 1e-6); T = I[c['t0']:c['t0'] + c['nt']]; keep = np.ones(len(T), bool); W = V[T]
        if c['mesh'] == 0:
            for name, b in PITS['gone'].items():
                b = np.array(b); k = (W >= b[0] - .012).all((1, 2)) & (W <= b[1] + .012).all((1, 2)); keep &= ~k
                if k.any(): print('gone', name, int(k.sum()), 'triangles')
            b = np.array(PITS['sign']['box']); k = (V >= b[0] - .012).all(1) & (V <= b[1] + .012).all(1)
            if k.any():
                U = V[k] + np.array(PITS['sign']['move'] + [0]); assert (U >= lo - 1e-6).all() and (U <= hi + 1e-6).all(); pos[c['v0'] + np.flatnonzero(k)] = np.round((U - lo) / np.maximum(hi - lo, 1e-6) * 65535).astype(np.int64); print('sign moved,', int(k.sum()), 'points')
            # the closing row: everything within its outline, up to the chain, but not the northern post and the piece of chain between it and the first tyre
            p, e = np.array(PITS['out']['pivot']), np.array(PITS['out']['post']); d = (e - p) / np.hypot(*(e - p)); r = W[..., :2] - p; a = r @ d; s = np.abs(r[..., 0] * d[1] - r[..., 1] * d[0]); near = (s < .36).all(1) & (a > -.33).all(1) & (a < 3.5).all(1) & (W[..., 2] < .75).all(1); ctr = W.mean(1); rad = np.hypot(*(ctr[:, :2] - p).T)
            tyre = np.hypot(r[..., 0], r[..., 1]).max(1) < .33; low = W[..., 2].max(1) < .2; g = near & ((a.mean(1) > 0) | (tyre & low)) & keep
            if g.any(): gate = (c, T[g]); print('closing row:', int(g.sum()), 'triangles, box', W[g].min((0, 1)).round(2).tolist(), W[g].max((0, 1)).round(2).tolist()); keep &= ~g; assert abs(g.sum() - PITS['out']['count']) < 40, g.sum()
        T = T[keep]; out.append(T); new.append({**c, 't0': t0, 'nt': len(T)}); t0 += len(T)
    c, T = gate; out.append(T); new.append({**c, 'mesh': 3, 't0': t0, 'nt': len(T)}); m['chunks'] = new; J = np.concatenate(out).astype(np.uint32)
    for q in A:
        if q[0]['name'] == 'idx': q[1] = J.reshape(-1, 1)
        if q[0]['name'] == 'pos': q[1] = pos.astype(np.uint16)
    save(m, A, G + 'assets/struct.bin')
# ---------------------------------------------------------------- near.bin
m, A = raw(G + 'assets/near.bin'); D = {a['name']: (a, x) for a, x in A}; a, x = D['ty_pos']; lo, hi = np.array(a['min']), np.array(a['max']); P = lo + x / 65535 * (hi - lo); d = np.array(PITS['out']['post']) - PITS['out']['pivot']; L = np.hypot(*d); d = d / L; r = P - PITS['out']['pivot']; k = (np.abs(r[:, 0] * d[1] - r[:, 1] * d[0]) < .45) & (r @ d > -.4) & (r @ d < L)
if not k.any(): print('near.bin: done before')
else:
    assert k.sum() == 5, k.sum(); R = np.random.default_rng(11); N = []
    for q in PITS['rows']: p0, p1 = np.array(q['from']), np.array(q['to']); N += [p0 + (p1 - p0) * i / (q['n'] - 1) + R.uniform(-.012, .012, 2) for i in range(q['n'])]
    N = np.array(N); n = len(N); src = R.integers(0, 800, n)      # turn, tilt and size like other piles of the same kind
    for q in A:
        s = q[0]['name']
        if s == 'ty_pos': q[1] = np.concatenate([x[~k], np.round((N - lo) / (hi - lo) * 65535).astype(x.dtype)])
        elif s.startswith('ty_'): q[1] = np.concatenate([q[1][~k], q[1][src]])
    print('near.bin: 5 piles gone,', n, 'added'); save(m, A, G + 'assets/near.bin')
