"""A racing line with speeds and pedals for a new outline: writes game/src/trackdata.js and prints the corner table for game/src/lines.js.
   python3 src/lap/newtrack.py outline.json game/src/trackdata.js [grip]          needs numpy, scipy, shapely, casadi; about 8 s for 340 m, half a minute for 640 m
   python3 src/lap/newtrack.py --example outline.json                             writes the outline of an invented track, 340 m, to try it and as a pattern

outline.json has the form of data/track.json, all in metres, points listed in driving direction, the first one at the start line:
   centre, left, right    closed lines with the same number of points, 0.25 m apart; left = left of the driver
   right_wall             per point 1 = tyres on the right, 0 = open side with asphalt and lawn (one stretch at most)
   right_asphalt          outer edge of the asphalt on the open side, otherwise the same as right
   aprons                 {}
   origin                 [x, y], taken off everything (left out: origin of the present track). Keep the track within 130 m of the origin, the network sends no more"""
import json, os, sys, types, numpy as np
if sys.argv[1] == '--example':                       # polygon with round corners, 6 m wide, tyres everywhere
    V = np.array([(0, 0), (80, 0), (80, 20), (45, 20), (45, 38), (80, 38), (80, 60), (0, 60), (0, 38), (22, 29), (0, 18)], float) - (40, 30); R = 6.5; Q = []; START = -5, -30; HALF = 3
    for a, b, c in zip(np.roll(V, 1, 0), V, np.roll(V, -1, 0)):
        d, e = (b - a) / np.hypot(*(b - a)), (c - b) / np.hypot(*(c - b)); w = np.arctan2(d[0] * e[1] - d[1] * e[0], d @ e); m = b - d * R * np.tan(abs(w) / 2) + np.array([-d[1], d[0]]) * np.sign(w) * R; w0 = np.arctan2(*(b - d * R * np.tan(abs(w) / 2) - m)[::-1])
        Q += [m + R * np.array([np.cos(w0 + u), np.sin(w0 + u)]) for u in np.linspace(0, w, 60)]
    Q = np.array(Q); s = np.r_[0, np.cumsum(np.hypot(*(np.roll(Q, -1, 0) - Q).T))]; n = round(s[-1] / .25); C = np.stack([np.interp(np.arange(n) * s[-1] / n, s, np.r_[Q[:, k], Q[0, k]]) for k in (0, 1)], 1); C = np.roll(C, -int(np.hypot(*(C - START).T).argmin()), 0)
    T = np.roll(C, -2, 0) - np.roll(C, 2, 0); N = np.stack([-T[:, 1], T[:, 0]], 1) / np.hypot(*T.T)[:, None]; f = lambda a: np.round(a, 4).tolist()
    json.dump(dict(origin=[0, 0], centre=f(C), left=f(C + HALF * N), right=f(C - HALF * N), right_asphalt=f(C - HALF * N), right_wall=[1] * n, aprons={}), open(sys.argv[2], 'w')); print(f'{sys.argv[2]}: centre line {s[-1]:.1f} m, {n} points'); sys.exit()
HERE = os.path.dirname(os.path.abspath(__file__)); SRC, OUT = sys.argv[1:3]; MU = float(sys.argv[3]) if len(sys.argv) > 3 else 1.42; G = 9.81
def load(name):                                      # refline.py and ocp.py read a fixed path; here they get the file from the command line
    m = types.ModuleType(name); sys.modules[name] = m; exec(compile(open(f'{HERE}/{name}.py').read().replace('/work/work/track.json', SRC), name, 'exec'), m.__dict__); return m
q = types.ModuleType('qss'); q.qss = lambda k, ds, mu=1.2, m=219., vtop=13.4: (np.minimum(np.sqrt(mu * G / (np.abs(k) + 1e-6)), vtop), 0.); sys.modules['qss'] = q      # first guess of the speeds
ref_, ocp = load('refline'), load('ocp'); T = ref_.T; O = np.array(T.get('origin', [1298330., 5003410.]))

# the kart (second line: what a person can do. At most 20 % brake, a little grip in reserve, no brake in the bend, no dragging brake)
par = dict(m=219., mk=130., L=1.07, fr=.57, h=.27, Iz=26., mu=MU, C=1.45, apk=.131, rho=1.16, CdA=.65, crr=.022, meq=1.07, Feb=85., vtop=48.3 / 3.6, hpw=6.4, eta=.9, csp=.1, tr=1.1, hw_b=.685,
           bmax=.2, uf=.985, ur=.95, urb=.9, lam=.05, l1=.02); p = {**ocp.P0, **par}

# first pass from the centre line with nodes every 1.5 m, second pass around the line found, nodes every 0.5 m
r = ocp.solve(ref_.resample_closed(np.array(T['centre'])[::4], 1.5, smooth=25), p); assert r['ok'], r['status']; print(f"first pass {r['lap']:.3f} s")
ref = ocp.reref(r, .5); near = [np.argmin(((r['path'] - a) ** 2).sum(1)) for a in ref[0]]; X0 = r['X'][near].copy(); X0[:, :2] = 0; r = ocp.solve(ref, p, guess=(X0, r['U'][near].copy())); assert r['ok'], r['status']

P = r['path'] - O; X = r['X']; o = r['out']; k0 = int(np.argmin(np.hypot(*(P - (np.array(T['centre'][0]) - O)).T))); P, X, o, dt, head = (np.roll(a, -k0, 0) for a in (P, X, o, np.asarray(r['dt']), r['head']))     # node 0 at the start line
N = len(P); seg = np.hypot(*np.diff(np.vstack([P, P[:1]]), axis=0).T); L = float(seg.sum()); s = np.r_[0, np.cumsum(seg)][:-1]; t = np.r_[0, np.cumsum(dt)][:-1]; v = X[:, 2] * 3.6; ay = o[:, 5]; R4 = lambda a: round(float(a), 4)
thr = np.clip(X[:, 6], 0, 1); brk = np.where(X[:, 7] > .012, X[:, 7], 0)
def runs(on, gap=0):                                 # stretches where something holds, in driving order; the first node is on a straight
    out = []
    for i in np.flatnonzero(on): out[-1].append(i) if out and i - out[-1][-1] <= gap + 1 else out.append([i])
    return out
# what the driver has to do: every stretch of more than 1 m where the foot is not flat on the throttle
ACT = []
for c in runs(thr < .95, 2):
    i, j = c[0], min(c[-1] + 1, N - 1)
    if s[j] - s[i] < 1: continue
    m = i + int(v[i:j + 1].argmin()); a = dict(n=len(ACT) + 1, c=f'C{len(ACT) + 1}', kind='lift', lift=R4(s[i]), full=R4(s[j]), t_lift=R4(t[i]), dur=R4(t[j] - t[i]), v_in=R4(v[i]), v_min=R4(v[m]), s_vmin=R4(s[m]), v_out=R4(v[j]), miss=R4(((1 - thr[c]) * dt[c]).sum()), tmin=R4(thr[c].min()))
    b = [x for x in c if brk[x] > .02]; a['half'] = bool(a['tmin'] > .15); a['kind'] = 'brake' if b else 'half' if a['half'] else 'lift'
    if b: a.update(on=R4(s[b[0]]), off=R4(s[b[-1]]), t_on=R4(t[b[0]]), bdur=R4(t[b[-1]] - t[b[0]]), bpk=R4(brk[b].max()), bmean=R4(brk[b].mean()), v_on=R4(v[b[0]]), v_off=R4(v[b[-1]]))
    ACT.append(a)
# corners: side force above 0.55 g to one side for more than 5 m; apex = nearest to the inside tyres
COR = []; TAB = []; ref = np.array(T['left']) - O, np.array(T['right']) - O; gap = [np.array([np.hypot(*(e - a).T).min() for a in P]) - .685 for e in ref]
for sg in (1, -1):
    for c in runs(ay * sg > .55):
        if s[c[-1]] - s[c[0]] < 5: continue
        cl = gap[0 if sg > 0 else 1]; a = c[int(cl[c].argmin())]; m = c[int(v[c].argmin())]
        COR.append(dict(n=0, side='L' if sg > 0 else 'R', s0=R4(s[c[0]]), s1=R4(s[c[-1]]), s_apex=R4(s[a]), apex=[round(float(x), 3) for x in P[a]], v_apex=R4(v[a]), v_min=R4(v[m]), clear=R4(cl[a]), peak_g=R4(np.abs(ay[c]).max())))
        if v[m] < .93 * v.max(): TAB.append(dict(side=sg, a=round(s[m]), turn=round(s[c[0]])))       # the computer drivers choose a line only where speed is lost
COR.sort(key=lambda c: c['s_apex']); TAB.sort(key=lambda e: e['a'])
for n, c in enumerate(COR): c['n'] = n + 1
for n, e in enumerate(TAB): e['from'] = e['turn'] - 18; e['to'] = max(e['a'] + 4, min(e['a'] + 24, (TAB[n + 1]['turn'] if n + 1 < len(TAB) else round(L)) - 3))

i = lambda a, k: np.round(np.asarray(a) * k).astype(int).ravel().tolist(); mm = lambda a: i(np.asarray(a) - O, 1000)
d = dict(L=round(L, 4), lap=R4(r['lap']), n=N, m=len(T['centre']), P=i(P, 1000), hd=i(np.unwrap(head), 1e5), v=i(X[:, 2], 1e4), vy=i(X[:, 3], 1e4), r=i(X[:, 4], 1e4), steer=i(X[:, 5], 1e5), thr=i(thr, 1e4), brk=i(brk, 1e4), brkraw=i(brk, 1e4),
         t=i(t, 1e5), s=i(s, 1e4), ay=i(ay, 1e4), ax=i(o[:, 6], 1e4), af=i(o[:, 3], 1e5), ar=i(o[:, 4], 1e5), left=mm(T['left']), right=mm(T['right']), centre=mm(T['centre']), asph=mm(T['right_asphalt']), wall=[int(k) for k in T['right_wall']], ACT=ACT, COR=COR, par=par)
open(OUT, 'w').write('// made by src/lap/newtrack.py\nexport default ' + json.dumps(d, separators=(',', ':')) + ';\n')
print(f"line {L:.4f} m, {N} nodes, lap {r['lap']:.3f} s, {v.min():.1f} to {v.max():.1f} km/h, {len(COR)} corners, foot off at {', '.join(str(round(a['lift'])) for a in ACT) or 'no place'} m")
print('export const CORNERS = [' + ', '.join("{ id: 'C%d', side: %d, a: %d, turn: %d, from: %d, to: %d }" % (n + 1, e['side'], e['a'], e['turn'], e['from'], e['to']) for n, e in enumerate(TAB)) + '];')
