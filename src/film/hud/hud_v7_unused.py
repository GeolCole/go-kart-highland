"""Broadcast graphics for the kart lap films: a transparent 1920x1080 overlay for any frame.

    import hud
    rgba = hud.draw(330)                                   # uint8 (1080,1920,4), RGBA, straight (not premultiplied) alpha
    rgba = hud.draw(330, elements='clock,callout')         # only these parts; elements='' gives an empty, fully transparent frame
    rgba = hud.draw(198, view='eye')                       # frame 198 of the first-person film (reads eyefilm.npz); the view stays until changed
    rgba = hud.draw(330, view='tv')                        # trackside film (frames of lapfilm.npz): only a small clock and speed, then the lap time
    hud.load('/path/other.npz', view='eye')                # any other lap file with the same keys

    python hud.py batch 0 1775 outdir [film=chase|eye|tv] [npz=path] [elements=title,clock,...] [step=1]
    python hud.py events [film=eye]                        # lists the frames of every lift, tap and foot down found in the data

Parts: title clock map telemetry trace callout closing.    Every time and frame comes from the npz.
Card and speed panel share one state per frame (ST), so they can never disagree:
    amber from the lift, red while the brake is on, blue from the exact frame the foot goes down again.
The title carries the colour key. A film that starts 5 s or more before the line gets the large title, which closes into the clock;
a shorter run-up gets the small one, top right. The tv view has no title unless it is asked for by name.
Frames past the end repeat the last one, so a held last picture keeps the finished result card.
Reads plan/fonts, py/plandata.py and film/hud/lib (an empty stand-in for a system library that is missing on this machine).
"""
import sys, os, ctypes, numpy as np
B = '/work/'
os.environ.setdefault('OMP_NUM_THREADS', '1')
try: import skia
except ImportError:                                        # no libEGL on this machine: skia only draws on the CPU here, an empty stand-in is enough
    ctypes.CDLL(B + 'film/hud/lib/libEGL.so.1', mode=ctypes.RTLD_GLOBAL); import skia
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen
sys.path.insert(0, B + 'py')
from plandata import P, s as PS, thr as PTHR, brk as PBRK, left, right, ACT, L

W, H, FPS, M = 1920, 1080, 30, 54                          # frame, rate, outer margin
INK, WHITE, SOFT = (20, 23, 26), (255, 255, 255), (198, 205, 211)
BLUE, AMBER, RED = (27, 100, 190), (247, 164, 0), (220, 47, 49); SLOT = (150, 34, 37)
STATE = {0: (BLUE, WHITE, 'FULL THROTTLE'), 1: (AMBER, INK, 'LIFT'), 2: (RED, WHITE, 'BRAKE 20%')}
PLATE, R = .93, 8.                                         # opacity of the dark plates, corner radius
FILMS = {'chase': B + 'film/lapfilm.npz', 'eye': B + 'film/eyefilm.npz', 'tv': B + 'film/lapfilm.npz'}
QUIET = {'tv': {'clock', 'closing'}}                       # parts a view shows by itself; the others show everything
_UP = dict.fromkeys(('clock', 'title', 'callout', 'closing'), (0, -24)); SHIFT = {'chase': _UP, 'eye': {}, 'tv': {}}                         # move a part in one view only, pixels: {'map': (0, -20)}

# ------------------------------------------------------------------ wording of the race pack, one landmark of at most five words
CUE = {'T1': 'RD board ahead', 'T2': 'Castrol board ahead', 'T5-6': 'Flax bush on the right', 'T7': 'Inside tyres start curving', 'T8': 'Yellow Pirelli board ahead', 'T16-17': 'SLOW DOWN sign on the left'}
KEY = ((0, 'Full throttle'), (1, 'Lift'), (2, 'Brake'))    # colour key on the title
OFFSET = {'T1': (-14.7, -8.5), 'T2': (-7., 19.3), 'T5-6': (-16.4, -4.4), 'T7': (-2., 23.4), 'T8': (-18.9, 1.7), 'T16-17': (-10.3, -14.7)}       # number discs on the map, metres from the mark, clear of the moving dot

# ------------------------------------------------------------------ lap data -> events
def runs(a): e = np.flatnonzero(np.diff(a)) + 1; return [(int(i), int(j), int(a[i])) for i, j in zip(np.r_[0, e], np.r_[e, len(a)])]
LEAD, HOLD, MARK20 = int(round(2.8 * FPS)), int(round(.8 * FPS)), int(round(1.5 * FPS))      # frames: card before the lift, blue after the foot goes down, 20 percent mark before a tap
def load(npz=None, view='chase'):
    """Read one film's lap data and find every event in it."""
    global COAST, D, T, S, V, THR, BRK, LAP, N, ST, F0, FL, MARKS, RUNS, WORD, KMH, F10, TA, TZ, TH, EA, VIEW, WIDE
    D = np.load(npz or FILMS[view]); VIEW = view; T, S, V, THR, BRK, LAP = D['t'], D['s'], D['v'], D['thr'], D['brk'], float(D['LAP']); N = len(T); at = lambda q: int(np.searchsorted(T, q - 1e-6))
    ST = np.where(BRK > .02, 2, np.where(THR < .95, 1, 0))                               # same rule as the printed plan: a lift starts where the throttle drops under 95 percent
    F0, FL, F10, EA = at(0), at(LAP), at(10.), at(LAP + .5); WIDE = T[0] <= -5.; TA, TZ = (-30, at(-.7)) if WIDE else (-30, at(T[0] + 4.8)); TH = TZ - 5          # line, finish, 10 s, result card, title in and out
    MARKS = []; COAST = set()
    for i, j, on in runs((ST > 0).astype(int)):
        if on and 0 < T[i] < LAP:
            a = min(ACT, key=lambda a: abs(a['lift'] - S[i])); b = np.flatnonzero(ST[i:j] == 2)
            MARKS.append(dict(n=a['n'], c=a['c'], brake=len(b) > 0, F=i, G=j, B=i + int(b[0]) if len(b) else None, E=i + int(b[-1]) + 1 if len(b) else None, part=float(THR[i:j].min()) > .15)); m = MARKS[-1]
            lo = max(i + int(np.argmin(THR[i:j])), m['E'] or 0); m['P'] = next((k for k in range(lo, j) if THR[k] > THR[lo] + .03), j); ST[m['P']:j] = 0; COAST.update(range(m['E'] or 0, m['P'] if m['E'] else 0))     # the exact frame the foot goes down again: blue from here on, on the card and in the panel
    for m in MARKS:
        if m['E'] and 0 < m['P'] - m['E'] < 12: ST[m['E']:m['P']] = 2                     # a coast of a few frames is nobody's reading time: the brake word stays until the foot goes down
    if not WIDE and MARKS: TZ = min(TZ, MARKS[0]['F'] - LEAD - 9); TH = TZ - 5          # the title has left before the first card comes
    RUNS = runs(ST); WORD = [next(('HALF LIFT' for m in MARKS if m['part'] and m['F'] <= i < m['P']), 'COAST' if i in COAST else STATE[k][2]) if k == 1 else STATE[k][2] for i, j, k in RUNS]     # where the data only eases off (turn 1), the word is HALF LIFT, not FOOT OFF
    KMH = np.zeros(N, int); KMH[0] = round(V[0] * 3.6)
    for i in range(1, N): KMH[i] = KMH[i - 1] if abs(V[i] * 3.6 - KMH[i - 1]) < .53 else round(V[i] * 3.6)                                        # a hair of hysteresis, so a digit never flickers
load(os.environ.get('LAPFILM'), os.environ.get('LAPVIEW', 'chase'))

# ------------------------------------------------------------------ easing
def u(f, a, n): return float(np.clip((f - a + 1) / n, 0, 1))                # first frame already moves
_q = np.linspace(0, 1, 400); _bx, _by = 3 * (1 - _q) ** 2 * _q * .36 + 3 * (1 - _q) * _q ** 2 * .16 + _q ** 3, 3 * (1 - _q) * _q ** 2 + _q ** 3      # cubic-bezier(.36,0,.16,1): gentle start, soft landing
def es(x): return float(np.interp(x, _bx, _by))            # every entrance and exit
def eio(x): return x * x * x * (x * (6 * x - 15) + 10)     # sliding digits, turn label, growing cards
def glint(f, a): return (.16, .11, .06, .02)[f - a] if 0 <= f - a < 4 else 0.      # the snap: the new state is complete on the exact frame, its plate shines for four frames

# ------------------------------------------------------------------ type: Inter outlines, true subpixel placement, kerning, tabular figures
class _Pen(BasePen):
    def __init__(s, gs): super().__init__(gs); s.p = skia.Path()
    def _moveTo(s, a): s.p.moveTo(a[0], -a[1])
    def _lineTo(s, a): s.p.lineTo(a[0], -a[1])
    def _curveToOne(s, a, b, c): s.p.cubicTo(a[0], -a[1], b[0], -b[1], c[0], -c[1])
    def _qCurveToOne(s, a, b): s.p.quadTo(a[0], -a[1], b[0], -b[1])
    def _closePath(s): s.p.close()
class Face:
    def __init__(s, w):
        f = TTFont(B + f'plan/fonts/Inter-{w}.ttf'); s.upm = f['head'].unitsPerEm; s.cap = f['OS/2'].sCapHeight / s.upm; s.cmap = f.getBestCmap(); s.gs = f.getGlyphSet(); s.adv = {g: a[0] for g, a in f['hmtx'].metrics.items()}; s.g = {}; s.t = {}
        def look(tab, tag):
            t = f[tab].table; return [getattr(x, 'ExtSubTable', x) for i in sorted({i for r in t.FeatureList.FeatureRecord if r.FeatureTag == tag for i in r.Feature.LookupListIndex}) for x in t.LookupList.Lookup[i].SubTable]
        s.tn = {}; [s.tn.update(x.mapping) for x in look('GSUB', 'tnum') if hasattr(x, 'mapping')]; s.ks = look('GPOS', 'kern')
    def kern(s, a, b):
        for x in s.ks:
            if a not in x.Coverage.glyphs: continue
            if x.Format == 1:
                for r in x.PairSet[x.Coverage.glyphs.index(a)].PairValueRecord:
                    if r.SecondGlyph == b: return r.Value1.XAdvance if r.Value1 and hasattr(r.Value1, 'XAdvance') else 0
            else:
                v = x.Class1Record[x.ClassDef1.classDefs.get(a, 0)].Class2Record[x.ClassDef2.classDefs.get(b, 0)].Value1
                return getattr(v, 'XAdvance', 0) if v else 0
        return 0
    def glyph(s, n):
        if n not in s.g: p = _Pen(s.gs); s.gs[n].draw(p); s.g[n] = p.p
        return s.g[n]
    def line(s, txt, tr=0., tab=False):
        k = (txt, tr, tab)
        if k not in s.t:
            q = [s.cmap[ord(c)] for c in txt]; q = [s.tn.get(g, g) for g in q] if tab else q; p = skia.Path(); x = 0.
            for i, g in enumerate(q):
                if i and not tab: x += s.kern(q[i - 1], g)
                p.addPath(s.glyph(g), x, 0.); x += s.adv[g] + tr * s.upm
            s.t[k] = (p, (x - tr * s.upm) / s.upm)
        return s.t[k]
FONT = {w: Face(n) for w, n in ((500, 'Medium'), (600, 'SemiBold'), (700, 'Bold'), (800, 'ExtraBold'))}
def width(t, size, w=800, tr=0., tab=False): return FONT[w].line(t, tr, tab)[1] * size
def cap(size, w=800): return FONT[w].cap * size
def paint(c, a=1., **k): return skia.Paint(Color=skia.Color(*c, int(round(255 * float(np.clip(a, 0, 1))))), AntiAlias=True, **k)
def text(c, x, y, t, size, w=800, col=WHITE, a=1., al='l', tr=0., tab=False, pnt=None):
    p, wd = FONT[w].line(t, tr, tab); x -= {'l': 0, 'c': .5, 'r': 1}[al] * wd * size; k = size / FONT[w].upm
    c.save(); c.translate(x, y); c.scale(k, k); c.drawPath(p, pnt or paint(col, a)); c.restore(); return wd * size
def rect(x, y, w, h): return skia.Rect.MakeXYWH(x, y, w, h)
def rr(x, y, w, h, r=R): return skia.RRect.MakeRectXY(rect(x, y, w, h), r, r)

# ------------------------------------------------------------------ shared pieces
def hudio(f, d=0): return es(u(f, F0 - 36 + d, 10)) * (1 - es(u(f, FL + 6, 8)))     # entrance and exit of the running graphics
def lerp(a, b, k): return tuple(p + (q - p) * k for p, q in zip(a, b)) if isinstance(a, tuple) else a + (b - a) * k
def mix(a, b, k): return tuple(int(round(p + (q - p) * k)) for p, q in zip(a, b))
def ltrb(x0, y0, x1, y1): return skia.RRect.MakeRectXY(skia.Rect.MakeLTRB(x0, y0, max(x1, x0 + .01), y1), R, R)

# ------------------------------------------------------------------ pedal pictogram: foot and pedal from the side, one drawing in four positions
def _shoe():
    p = skia.Path(); p.moveTo(3, -2); p.lineTo(80, -2); p.cubicTo(85, -2, 87, -9, 84, -15); p.cubicTo(80, -23, 68, -24, 60, -27); p.cubicTo(50, -31, 46, -38, 42, -45); p.cubicTo(41, -47, 40, -48, 38, -48)
    p.lineTo(12, -48); p.cubicTo(9, -48, 8, -47, 8, -44); p.cubicTo(8, -34, 0, -27, 0, -13); p.cubicTo(0, -8, 0, -2, 3, -2); p.close(); return p
SHOE = _shoe(); PIC = {'off': (47, 7, 15, -2.5, 0), 'half': (31, 0, 0, -17.5, -7), 'full': (11, 0, 0, -22.5, -9), 'brake': (36, 0, 0, -16.5, -7)}      # pedal angle, extra lift of the toe, gap between sole and pedal, shift to the optical centre
def pedal(c, kind, x, y, s, col):                          # x = left edge, y = floor; s = 1 fills 142 x 100 px
    an, toe, gap, dx, dy = PIC[kind]; st = lambda w: paint(col, 1., Style=skia.Paint.kStroke_Style, StrokeWidth=w, StrokeCap=skia.Paint.kRound_Cap)
    c.save(); c.translate(x, y); c.scale(s, s); c.translate(dx, dy); c.drawLine(44, -3.5, 139, -3.5, st(7)); c.translate(54, -11); c.save(); c.rotate(-an)
    if kind == 'brake': c.drawLine(50, 2, 90, 2, st(11)); c.drawLine(70, 4, 80, 38, st(7))
    else: c.drawLine(0, 0, 90, 0, st(9))
    c.restore(); c.rotate(-an - toe); c.translate(0, -6 - gap); c.drawPath(SHOE, paint(col)); c.restore()

# ------------------------------------------------------------------ callout: top centre; lower and beside the clock in the first-person film, clear of the boards at the trackside
class Geo: pass
def geo(h, tab, ts, cs, ns, bh, pic, pad, x=None):         # height, number tab, action, landmark and number size, closing bar, scale of the pictogram, padding
    g = Geo(); g.h, g.tab, g.ts, g.cs, g.ns, g.bh, g.pic, g.pad = h, tab, ts, cs, ns, bh, pic, pad; g.tx = tab + pad * .8 + 142 * pic + pad * .8
    g.w = round(g.tx + max([width(q, ts) for q in ('LIFT, THEN BRAKE 20%', 'FULL THROTTLE')] + [width(q, cs, 600) for q in CUE.values()]) + pad * 1.2); g.x = (W - g.w) / 2 if x is None else x; g.y = M; return g
WC = round(56 + width('00.0', 66, tab=True) + 12 + width('s', 34, 600))      # width of the clock plate
GEO = {'chase': geo(140, 104, 52, 46, 72, 12, .9, 26), 'eye': geo(132, 92, 48, 43, 64, 12, .8, 24, M + WC + 20)}
def bar(c, g, p, col, base):                               # closes from both ends, meets the mark in the middle on the exact frame
    y = g.y + g.h - g.bh; h = g.w / 2 * p; c.drawRect(rect(g.x, y, g.w, g.bh), paint(*base)); c.drawRect(rect(g.x + g.w / 2 - 2, y, 4, g.bh), paint(base[0], .9)); q = paint(col); c.drawRect(rect(g.x, y, h, g.bh), q); c.drawRect(rect(g.x + g.w - h, y, h, g.bh), q)
def face(c, g, m, k, p, dx=0., low=0., gl=0.):                            # the finished look of one step, p = how far its bar has closed
    mc, mt = (RED, WHITE) if m['brake'] else (AMBER, INK); two, full = k in ('in', 'lift'), k == 'full'; bg, tx = {'in': (INK, WHITE), 'lift': (AMBER, INK), 'brake': (RED, WHITE), 'coast': (AMBER, INK), 'full': (BLUE, WHITE)}[k]; bg = mix(bg, WHITE, gl)
    inner = g.h - g.bh; timed = k in ('in', 'lift') or k == 'coast' and m['P'] - m['E'] > 12; mid = g.y + (inner if timed else g.h) / 2; x = g.x + g.tx + dx
    c.drawRect(rect(g.x, g.y, g.w, g.h), paint(bg, PLATE if k == 'in' else 1.))
    if k not in ('full', 'brake'): c.drawRect(rect(g.x, g.y, g.tab, inner - 4 if timed else g.h), paint(mc))           # a hairline keeps the number apart from the bar; a coast of a few frames gets no bar, it would only race
    text(c, g.x + g.tab / 2, g.y + inner / 2 + cap(g.ns) / 2, str(m['n']), g.ns, col=WHITE if full else mt, al='c')
    pedal(c, {'brake': 'brake', 'full': 'full', 'coast': 'off'}.get(k, 'half' if m['part'] else 'off'), g.x + g.tab + g.pad * .8 + dx, mid + 50 * g.pic, g.pic, tx)
    if two:                                                # the action and the landmark; with a brake tap both steps stand in order, the later one quieter once the first is on
        gap = g.cs * .52; one = mid + (cap(g.ts) - (gap + cap(g.cs, 600)) * (1 - low)) / 2; w1 = 'HALF LIFT' if m['part'] else 'LIFT,' if m['brake'] else 'LIFT'; text(c, x, one, w1, g.ts, col=tx)
        if m['brake']: text(c, x + width(w1, g.ts), one, ' THEN BRAKE 20%', g.ts, col=tx, a=.5 if k == 'lift' else 1.)
        if low < 1: text(c, x, one + gap + cap(g.cs, 600), CUE[m['c']], g.cs, 600, SOFT if k == 'in' else tx, a=(1 - low) ** 2)
    else: text(c, x, mid + cap(g.ts) / 2, {'brake': 'BRAKE 20%', 'coast': 'COAST', 'full': 'FULL THROTTLE'}[k], g.ts, col=tx)
    if timed: bar(c, g, p, AMBER if k == 'in' else RED if k == 'lift' and m['brake'] else BLUE, (WHITE, .16) if k == 'in' else (INK, .16))
def steps(i):                                              # dark announcement, then the states of the panel, frame for frame
    m = MARKS[i]; F, Q, E, G = m['F'], m['B'], m['E'], m['P']; A = max(F - LEAD, MARKS[i - 1]['P'] + HOLD + 5 if i else 0)
    return [q for q in [('in', A, F)] + ([('lift', F, Q), ('brake', Q, E if G - E >= 12 else G), ('coast', E if G - E >= 12 else G, G)] if m['brake'] else [('lift', F, G)]) + [('full', G, G + HOLD)] if q[2] > q[1]]
LOW = 38                                                   # pixels the card loses once the foot is up
def callout(c, f):
    base = GEO.get(VIEW, GEO['chase'])
    for n, m in enumerate(MARKS):                          # a card that leaves is gone before the next one comes, they never overlap
        st = steps(n); A, Z = st[0][1], st[-1][2]
        if not A <= f < Z + 6: continue
        i = max(k for k, q in enumerate(st) if f >= q[1]); pr = lambda q: float(np.clip((f - q[1]) / max(q[2] - q[1], 1), 0, 1))
        low = eio(u(f, m['F'] + 3, 9)) if f >= m['F'] + 3 else 0.; g = Geo(); g.__dict__.update(base.__dict__); g.h = base.h - LOW * low; g.pic = lerp(base.pic, base.pic * .82, low)
        come, go = es(u(f, A, 7)), es(u(f, Z, 6)); c.save(); c.translate(-18 * (1 - come), -10 * go); c.saveLayerAlpha(None, int(round(255 * come * (1 - go)))); c.clipRRect(ltrb(g.x, g.y, g.x + g.w, g.y + g.h), True)
        face(c, g, m, st[i][0], pr(st[i]), low=low, gl=glint(f, st[i][1]) if i else 0.); c.restore(); c.restore()

# ------------------------------------------------------------------ telemetry stack, right edge: state as a band, speed, the two pedals, the trace
QW, QP, H0, H1, H2, H3, BB = 290, 20, 50, 134, 150, 80, 130      # width, inner padding, heights of the four tiers, height of the pedal bars
BACKT, AHEAD = 2., 3.                                      # seconds of trace behind and ahead of the kart
NAVY = mix(INK, BLUE, .5)                                  # quiet blue for the area under the throttle line
def telemetry(c, f):
    a = hudio(f, 6)
    if a <= 0: return
    tr = 'trace' in ON; h = H0 + H1 + H2 + (H3 if tr else 0); x, y = W - M - QW, H - M - h; r, x0 = x + QW - QP, x + QP
    c.save(); c.translate((1 - a) * 40, 0); c.saveLayerAlpha(None, int(255 * a)); c.clipRRect(rr(x, y, QW, h), True); c.drawRect(rect(x, y, QW, h), paint(INK, PLATE))
    i = next(k for k, q in enumerate(RUNS) if q[0] <= f < q[1])
    col, tx, _ = STATE[RUNS[i][2]]; c.drawRect(rect(x, y, QW, H0), paint(mix(col, WHITE, glint(f, RUNS[i][0]) if i else 0.))); text(c, x0 - 1, y + H0 / 2 + cap(31) / 2, WORD[i], 31, col=tx)      # the state colour lives in this band only
    b = y + H0 + H1 / 2 + cap(129) / 2; text(c, x0 - 4, b, str(KMH[f]), 129, tr=-.025, tab=True); text(c, r + 2, b, 'km/h', 32, 600, SOFT, al='r')
    w, y1 = (QW - 2 * QP - 10) / 2, y + H0 + H1            # brake left, throttle right, like the pedals; the full height is 100 percent
    for bx, lab, v, col in ((x0, 'Brake', BRK[f] * .2, RED), (x0 + w + 10, 'Throttle', THR[f], BLUE)):
        c.drawRect(rect(bx, y1, w, BB), paint(WHITE, .13)); c.drawRect(rect(bx, y1 + BB * (1 - v), w, BB * v), paint(col)); text(c, bx + (w - width(lab, 28, 700)) / 2, y1 + 11 + cap(28, 700), lab, 28, 700)
    k = max([es(u(f, m['B'] - MARK20, 9)) * (1 - es(u(f, m['E'], 9))) for m in MARKS if m['brake']], default=0.)     # the target for the tap, only while it matters
    if k > 0: yt = y1 + BB * .8; c.drawRect(rect(x0, yt - 1.5, w * k, 3), paint(WHITE)); text(c, x0 + (w - width('20%', 40, 700)) / 2, yt - 9, '20%', 40, 700, a=k)
    if tr:
        yb, k, xn = y + h, QW / (BACKT + AHEAD), x + QW * BACKT / (BACKT + AHEAD); g = np.arange(-int(BACKT * FPS) - 1, int(AHEAD * FPS) + 2) / FPS; X = xn + g * k; th, br = (np.interp(T[f] + g, T, q) for q in (THR, BRK))       # beyond the first and last frame of the film the pedals simply hold
        for i0, i1, on in runs(np.where(br > .02, 2, np.where(th < .995, 1, 0))):       # amber where the foot is up; a dark red slot where the brake is on, filled to its true height below
            if on: c.drawRect(skia.Rect.MakeLTRB(X[i0], yb - H3, X[min(i1, len(X) - 1)], yb), paint(AMBER if on == 1 else SLOT))
        for v, col in ((th, NAVY), (br * .2, RED)): q = skia.Path(); q.moveTo(X[0], yb); [q.lineTo(px, yb - H3 * pv) for px, pv in zip(X, v)]; q.lineTo(X[-1], yb); q.close(); c.drawPath(q, paint(col))
        q = skia.Path(); [(q.lineTo if j else q.moveTo)(px, yb - 2.5 - (H3 - 5) * pv) for j, (px, pv) in enumerate(zip(X, th))]; c.drawPath(q, paint(BLUE, Style=skia.Paint.kStroke_Style, StrokeWidth=5, StrokeJoin=skia.Paint.kRound_Join))
        c.drawRect(skia.Rect.MakeLTRB(x, yb - H3, xn, yb), paint(INK, .5)); c.drawRect(rect(xn - 5, yb - H3, 10, H3), paint(INK)); c.drawRect(rect(xn - 2.5, yb - H3, 5, H3), paint(WHITE))
    c.restore(); c.restore()

# ------------------------------------------------------------------ lap time, top left: the title closes into it and it opens into the result card; in the tv view small, bottom left, with the speed beside it
TITLE, TL1, TL2 = 'The fastest lap', 'Highlands outdoor kart track, Cromwell', 'Target {:.1f} seconds'
CW2 = 44 + width(TITLE, 122, tr=-.025) + 48; CARD1, CLOCK = (M, M, CW2, 300), (M, M, WC, 92)      # x, y, width, height
TVC = (M, H - M - 80, round(48 + width('00.0', 56, tab=True) + 10 + width('s', 30, 600)), 80); TVS = (TVC[0] + TVC[2] + 10, TVC[1], round(48 + width('00', 56, tab=True) + 10 + width('km/h', 30, 600)), 80)
FLASH = (1., 1., 1., 1., .97, .9, .76, .58, .4, .23, .1, .03)                                     # white for a moment when the lap starts and when it ends: twelve frames, 0.4 s; the digits change colour faster than the plate, so they stay readable
def tenths(q): return int(q * 10 + 1e-6) / 10
def flash(f): return next((FLASH[f - a] for a in (F0, FL) if 0 <= f - a < len(FLASH)), 0.)
def clock(c, f):
    tv = VIEW == 'tv'; hand, a = WIDE and not tv and 'title' in ON, es(u(f, F0 - 36, 9)); out = es(u(f, FL + 14, 8)); last = 'closing' in ON and EA < N
    if tv and 0 < (v := hudio(f, 2)):                      # speed beside the small clock
        x, y, w, h = TVS; c.save(); c.translate((v - 1) * 40, 0); c.saveLayerAlpha(None, int(255 * v)); c.drawRRect(rr(*TVS), paint(INK, PLATE)); b = y + h / 2 + cap(56) / 2
        text(c, x + 24, b, str(KMH[f]), 56, tab=True); text(c, x + w - 24, b, 'km/h', 30, 600, SOFT, al='r'); c.restore(); c.restore()
    if (f < TH if hand else a <= 0) or (f >= EA if last else out >= 1): return
    Q, z, us, gap = (TVC, 56, 30, 10) if tv else (CLOCK, 66, 34, 12); c.save()
    if not last: c.saveLayerAlpha(None, int(255 * (1 - out)))
    if not hand: c.translate((a - 1) * 40, 0); c.saveLayerAlpha(None, int(255 * a))
    w = flash(f); c.drawRRect(rr(*(lerp(CARD1, Q, eio(u(f, TH, 11))) if hand else Q)), paint(mix(INK, WHITE, w), PLATE + (1 - PLATE) * w)); q = es(u(f, TH + 4, 9)) if hand else 1.
    b = Q[1] + Q[3] / 2 + cap(z) / 2; one, w3, ws = width('0', z, tab=True), width('0.0', z, tab=True), width('s', us, 600); wd = w3 + one * eio(u(f, F10 - 9, 10)); xr = Q[0] + (Q[2] + wd - gap - ws) / 2; t = f'{tenths(min(max(T[f], 0), LAP)):.1f}'     # always centred; just before 10.0 it moves over by half a digit to make room
    d = float(np.clip((w - .35) / .3, 0, 1)); ink = mix(WHITE, INK, d); text(c, xr, b, t[-3:], z, col=ink, al='r', tab=True, a=q); text(c, xr + gap, b, 's', us, 600, mix(SOFT, INK, d), q * (1 - es(u(f, EA - 5, 5)) if last else q))
    if len(t) > 3: text(c, xr - w3, b, t[:-3], z, col=ink, al='r', tab=True, a=es(u(f, F10, 6)))
    if not hand: c.restore()
    if not last: c.restore()
    c.restore()

# ------------------------------------------------------------------ map
MH, DISC = 318, 22.; _lo = np.minimum(left.min(0), right.min(0)); _hi = np.maximum(left.max(0), right.max(0)); MS = MH / (_hi - _lo)[1]
def discpos(m): q = m['B'] if m['brake'] else m['F']; return np.array([D['x'][q], D['y'][q]]) + np.array(OFFSET[m['c']])
MX0 = M + max(0., DISC - min((discpos(m)[0] - _lo[0]) * MS for m in MARKS)); MY0 = H - M
def mp(p): return MX0 + (p[0] - _lo[0]) * MS, MY0 - (p[1] - _lo[1]) * MS
def poly(Q, close=True):
    p = skia.Path(); [(p.lineTo if i else p.moveTo)(*mp(q)) for i, q in enumerate(Q)]; close and p.close(); return p
_ps = np.where(PBRK > .02, 2, np.where(PTHR < .95, 1, 0))
def mapstatic():
    s = skia.Surface(W, H); c = s.getCanvas(); c.clear(0); a, b = poly(left[::3]), poly(right[::3]); out = b if abs(np.cross(right[:-1], right[1:]).sum() if right.shape[1] == 3 else (right[:-1, 0] * right[1:, 1] - right[1:, 0] * right[:-1, 1]).sum()) > abs((left[:-1, 0] * left[1:, 1] - left[1:, 0] * left[:-1, 1]).sum()) else a
    t = skia.Path(); t.addPath(a); t.addPath(b); t.setFillType(skia.PathFillType.kEvenOdd)
    c.drawPath(out, skia.Paint(Color=skia.Color(*INK, 110), AntiAlias=True, MaskFilter=skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, 6))); c.drawPath(out, paint(INK, .82)); c.drawPath(t, paint((238, 236, 231)))
    Q = np.vstack([P, P[:1]])
    for i, j, k in runs(_ps): c.drawPath(poly(Q[i:j + 1], False), paint(STATE[k][0], Style=skia.Paint.kStroke_Style, StrokeWidth=8, StrokeJoin=skia.Paint.kRound_Join))
    a, b = (min(q, key=lambda r: np.hypot(*(r - P[0]))) for q in (left, right)); g = skia.Path(); g.moveTo(*mp(a)); g.lineTo(*mp(b)); c.drawPath(g, paint(INK, Style=skia.Paint.kStroke_Style, StrokeWidth=4))      # start line
    return s.makeImageSnapshot()
MAPIMG = mapstatic()
def minimap(c, f):
    a = hudio(f, 3)
    if a <= 0: return
    c.save(); c.translate((a - 1) * 40, 0); c.saveLayerAlpha(None, int(255 * a)); c.drawImage(MAPIMG, 0, 0)
    for i, m in enumerate(MARKS):
        g = es(u(f, MARKS[i - 1]['P'] + 6 if i else F0 - 24, 9)) * (1 - es(u(f, m['P'], 7)))
        if g > 0:
            X, Y = mp(discpos(m)); col, tx = (RED, WHITE) if m['brake'] else (AMBER, INK)
            c.save(); c.translate(X, Y); c.scale(g, g); c.drawCircle(0, 0, DISC, paint(WHITE)); c.drawCircle(0, 0, DISC - 3.5, paint(col)); text(c, 0, cap(29) / 2, str(m['n']), 29, col=tx, al='c'); c.restore()
    X, Y = mp((D['x'][f], D['y'][f])); c.drawCircle(X, Y, 12, paint(INK)); c.drawCircle(X, Y, 8, paint(WHITE)); c.restore(); c.restore()

# ------------------------------------------------------------------ opening title and result card
def strip(c, x, y, w, h, p):                               # the pedal strip of the whole lap, as printed under the plan
    c.save(); c.clipRect(rect(x, y, w * p, h), True)
    for i, j, k in runs(_ps): a, b = PS[i] / L, (PS[j] / L if j < len(PS) else 1.); c.drawRect(rect(x + w * a, y, w * (b - a) + (.5 if j < len(PS) else 0), h), paint(STATE[k][0]))
    c.restore()
def rise(c, f, a, z, x, y, t, size, w=600, col=WHITE, tr=0.):          # a line slides up out of its own baseline, leaves upwards
    p, q = es(u(f, a, 10)), es(u(f, z, 8))
    if p > 0 and q < 1: c.save(); c.clipRect(rect(0, y - size * .86, W, size * 1.12), True); text(c, x, y + size * 1.1 * (1 - p - q), t, size, w, col, a=min(1., 1.6 * p) * (1 - q), tr=tr); c.restore()
def card(c, q, p, a):                                      # plate with the pedal strip of the lap along its lower edge
    c.save(); c.clipRRect(ltrb(q[0], q[1], q[0] + q[2] * p, q[1] + q[3]), True); c.drawRect(rect(*q), paint(INK, PLATE)); strip(c, q[0], q[1] + q[3] - 16, q[2], 16, a); c.restore()
KU = sum(width(t, 1.) for _, t in KEY)
def keys(c, x, y, w, h, pad, p):                           # colour key: three solid fields, the same space around every word, as large as the width allows
    z = (w - 6 * pad) / KU; c.save(); c.clipRect(rect(x, y, w * p, h), True)
    for k, t in KEY: col, tx, _ = STATE[k]; wd = width(t, z) + 2 * pad; c.drawRect(rect(x, y, wd + .5, h), paint(col)); text(c, x + pad, y + h / 2 + cap(z) / 2, t, z, col=tx); x += wd
    c.restore()
KH, KS = 112, 88; KW = W - M - round(GEO['eye'].x + GEO['eye'].w + 20)      # height of the key on the large and on the small title; the small one fills the row beside the card
def opening(c, f):
    hand = 'clock' in ON and VIEW != 'tv'                  # with the clock on, the clock takes over the plate and closes it
    if not TA <= f < TZ + 9: return
    if WIDE:
        x, y, w, h = CARD1; tx, b = x + 44, y + 44 + cap(122); fold = 1 - es(u(f, TH - 9, 9)) if hand else 1.
        if not hand or f < TH:
            c.saveLayerAlpha(None, int(255 * (1 - (0 if hand else es(u(f, TZ, 8)))))); c.save(); c.clipRRect(ltrb(x, y, x + w * es(u(f, TA, 10)), y + h + KH * fold), True); c.drawRect(rect(x, y, w, h + KH), paint(INK, PLATE)); keys(c, x, y + h, w, KH, 44, es(u(f, TA + 4, 12))); c.restore(); c.restore()
        rise(c, f, TA + 3, TZ - 9, tx - 5, b, TITLE, 122, 800, tr=-.025); rise(c, f, TA + 6, TZ - 9, tx, b + 70, TL1, 42); rise(c, f, TA + 9, TZ - 9, tx, b + 126, TL2.format(tenths(LAP)), 42, col=SOFT)
    else:
        x, y = W - M - KW, M; q = es(u(f, TZ, 8)); c.save(); c.translate(0, -10 * q); c.saveLayerAlpha(None, int(round(255 * (1 - q)))); c.clipRRect(ltrb(x, y, x + KW, y + 92 + KS), True); c.drawRect(rect(x, y, KW, 92 + KS), paint(INK, PLATE)); keys(c, x, y + 92, KW, KS, 28, es(u(f, TA + 4, 12)))
        rise(c, f, TA + 3, TZ + 20, x + 26, y + 46 + cap(60) / 2, TITLE, 60, 800, tr=-.02); c.restore(); c.restore()
def closing(c, f):
    if f < EA: return
    tv = VIEW == 'tv'; C1, z, pad = (TVC, 56, 24) if tv else (CLOCK, 66, 28); top = H - M - 350 if tv else M
    x, t, hand = M + 44, f'{tenths(LAP):.1f}', 'clock' in ON; k = eio(u(f, EA, 12)); wt = width(t, 236, tr=-.03, tab=True); CARD2 = (M, top, 44 + 14 + wt + width('seconds', 60, 600) + 48, 350)     # as wide as its text
    y, b = top + 44 + cap(236), C1[1] + C1[3] / 2 + cap(z) / 2; card(c, lerp(C1, CARD2, k) if hand else CARD2, 1. if hand else es(u(f, EA, 10)), es(u(f, EA + 8, 14)))
    if hand: text(c, lerp(M + pad, x - 6, k), lerp(b, y, k), t, lerp(z, 236, k), tr=round(-.03 * k, 4), tab=True)
    else: rise(c, f, EA + 3, N + 99, x - 6, y, t, 236, 800, tr=-.03)
    rise(c, f, EA + 8, N + 99, x + 14 + wt, y, 'seconds', 60, col=SOFT); pc = round(100 * float((THR[F0:FL] >= .95).mean())); nb = sum(m['brake'] for m in MARKS)
    rise(c, f, EA + 11, N + 99, x, y + 72, f'{len(MARKS)} lifts, {nb} brake taps, {pc}% full throttle', 42)

# ------------------------------------------------------------------ the frame
PARTS = dict(map=minimap, clock=clock, title=opening, telemetry=telemetry, trace=None, callout=callout, closing=closing); ON = set(PARTS); _S = skia.Surface(W, H)
def draw(frame, elements=None, view=None):
    global ON
    if view and view != VIEW: load(view=view)
    f = int(np.clip(frame, 0, N - 1)); ON = (QUIET.get(VIEW) or set(PARTS)) if elements is None else {q for q in (elements.replace(' ', '').split(',') if isinstance(elements, str) else elements) if q}
    if ON - set(PARTS): raise ValueError(f'unknown parts {sorted(ON - set(PARTS))}, choose from {list(PARTS)}')
    c = _S.getCanvas(); c.clear(0)
    for k, fn in PARTS.items():
        if k in ON and fn: c.save(); c.translate(*SHIFT[VIEW].get(k, (0, 0))); fn(c, f); c.restore()
    return _S.makeImageSnapshot().toarray(colorType=skia.ColorType.kRGBA_8888_ColorType)

if __name__ == '__main__':
    k = dict(q.split('=', 1) for q in sys.argv[1:] if '=' in q); a = [q for q in sys.argv[1:] if '=' not in q]
    k['film'] = k.get('film', k.get('view', 'chase')); load(k.get('npz'), k['film'])
    if a and a[0] == 'batch':
        import cv2; os.makedirs(a[3], exist_ok=True)
        for f in range(int(a[1]), min(int(a[2]), N - 1) + 1, int(k.get('step', 1))): cv2.imwrite(f'{a[3]}/{f:05d}.png', draw(f, k.get('elements'))[:, :, [2, 1, 0, 3]], [cv2.IMWRITE_PNG_COMPRESSION, 1])
    else:
        print('film', VIEW, 'frames', N, 'start line', F0, 'finish', FL, 'result card', EA, 'title', (TA, TZ))
        for m in MARKS: print(m['n'], m['c'], 'lift', m['F'], '(t=%.2f)' % T[m['F']], *(('brake', m['B'], 'to', m['E'] - 1) if m['brake'] else ()), 'foot down', m['P'], '(t=%.2f)' % T[m['P']], 'over 95 percent', m['G'], 'eases off only' if m['part'] else '')
