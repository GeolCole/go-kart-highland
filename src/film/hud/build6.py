"""builds hud/hud_v6.py from the first-pass backup: every section that changes is replaced as a whole"""
import re,ast
P='/work/film/hud/'; s=open(P+'hud_v5_backup.txt').read()
def sect(a,b,new):                      # replace from marker a up to marker b
    global s; i=s.index(a); j=s.index(b,i+1); s=s[:i]+new+s[j:]
def sub(a,b,n=1):
    global s; assert s.count(a)==n,(s.count(a),a[:70]); s=s.replace(a,b)

# ---- head
sect('"""Broadcast','import sys, os','''"""Broadcast graphics for the kart lap films: a transparent 1920x1080 overlay for any frame.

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
''')
sub("FILMS = {'chase': B + 'film/lapfilm.npz', 'eye': B + 'film/eyefilm.npz'}","FILMS = {'chase': B + 'film/lapfilm.npz', 'eye': B + 'film/eyefilm.npz', 'tv': B + 'film/lapfilm.npz'}\nQUIET = {'tv': {'clock', 'closing'}}                       # parts a view shows by itself; the others show everything")
sub("SHIFT = {'chase': {}, 'eye': {}}  ","SHIFT = {'chase': {}, 'eye': {}, 'tv': {}}")

sub('SLOT = (104, 24, 27)','SLOT = (150, 34, 37)')
# ---- wording
sect('# ------------------------------------------------------------------ wording of the printed phone card','OFFSET = {','''# ------------------------------------------------------------------ wording of the race pack, one landmark of at most five words
CUE = {'T1': 'Green RD board ahead', 'T2': 'Red Castrol board ahead', 'T5-6': 'Flax bush on the right', 'T7': 'Inside tyres start curving', 'T8': 'Yellow Pirelli board ahead', 'T16-17': 'Just past turn 16 tyres'}
KEY = ((0, 'Foot down'), (1, 'Foot off'), (2, 'Brake'))    # colour key on the title
''')

# ---- events
sub("LEAD, HOLD = int(round(1.6 * FPS)), 32                      # frames before the lift, frames of the full-throttle confirmation","LEAD, HOLD, MARK20 = int(round(2.8 * FPS)), int(round(.8 * FPS)), int(round(1.5 * FPS))      # frames: card before the lift, blue after the foot goes down, 20 percent mark before a tap")
sub("ap = [q['s_apex'] for q in COR]; edge = [0.] + [(a + b) / 2 for a, b in zip(ap[:-1], ap[1:])]\n","")
sub("from plandata import P, s as PS, thr as PTHR, brk as PBRK, left, right, ACT, COR, L","from plandata import P, s as PS, thr as PTHR, brk as PBRK, left, right, ACT, L")
sub("RUNS, WORD, KMH, F10, TRUNS, TA, TZ, TH, EA, VIEW, INTRO","RUNS, WORD, KMH, F10, TA, TZ, TH, EA, VIEW, WIDE")
sub("ST = np.where(BRK > .02, 2, np.where(THR < .95, 1, 0)); RUNS = runs(ST)              # same rule as the printed plan: a lift starts where the throttle drops under 95 percent","ST = np.where(BRK > .02, 2, np.where(THR < .95, 1, 0))                               # same rule as the printed plan: a lift starts where the throttle drops under 95 percent")
sub("F0, FL, F10, TA, TZ, EA = at(0), at(LAP), at(10.), at(-5.2), at(-1.4), at(LAP + .5); TH = TZ - 5; INTRO = T[0] <= -5.2                                   # line, finish, 10 s, title in and out, result card","F0, FL, F10, EA = at(0), at(LAP), at(10.), at(LAP + .5); WIDE = T[0] <= -5.; TA, TZ = (at(max(T[0] + .1, -5.9)), at(-.7)) if WIDE else (0, at(T[0] + 4.8)); TH = TZ - 5          # line, finish, 10 s, result card, title in and out")
sub("part=float(THR[i:j].min()) > .15))","part=float(THR[i:j].min()) > .15)); m = MARKS[-1]\n            lo = max(i + int(np.argmin(THR[i:j])), m['E'] or 0); m['P'] = next((k for k in range(lo, j) if THR[k] > THR[lo] + .03), j); ST[m['P']:j] = 0     # the exact frame the foot goes down again: blue from here on, on the card and in the panel")
sub("    WORD = [next(('HALF LIFT' for m in MARKS if m['part'] and m['F'] <= i < m['G'])","    RUNS = runs(ST); WORD = [next(('HALF LIFT' for m in MARKS if m['part'] and m['F'] <= i < m['P'])")
sub("    TRUNS = runs(np.array([int(np.searchsorted(edge, q, 'right')) for q in np.clip(S, .01, L)]))\n","")

# ---- shared pieces
sub("def ltrb(x0,","def mix(a, b, k): return tuple(int(round(p + (q - p) * k)) for p, q in zip(a, b))\ndef ltrb(x0,")

# ---- callout
sect('# ------------------------------------------------------------------ callout, top centre','# ------------------------------------------------------------------ telemetry stack',open(P+'p2/s_callout.py').read())
sect('# ------------------------------------------------------------------ telemetry stack','# ------------------------------------------------------------------ lap time and turn',open(P+'p2/s_telemetry.py').read())
sect('# ------------------------------------------------------------------ lap time and turn','# ------------------------------------------------------------------ map\n',open(P+'p2/s_clock.py').read())
sub("g = es(u(f, MARKS[i - 1]['G'] + 6 if i else F0 - 24, 9)) * (1 - es(u(f, m['G'], 7)))","g = es(u(f, MARKS[i - 1]['P'] + 6 if i else F0 - 24, 9)) * (1 - es(u(f, m['P'], 7)))")
sect('def card(c, q, p, a):','# ------------------------------------------------------------------ the frame',open(P+'p2/s_cards.py').read())

# ---- frame
sub("ON = set(PARTS) if elements is None else","ON = (QUIET.get(VIEW) or set(PARTS)) if elements is None else")
sub("'title', (TA, TZ) if INTRO else 'off')","'title', (TA, TZ))")
sub("'full', m['G'], 'eases off only' if m['part'] else '')","'foot down', m['P'], '(t=%.2f)' % T[m['P']], 'over 95 percent', m['G'], 'eases off only' if m['part'] else '')")
ast.parse(s); open(P+'hud_v6.py','w').write(s); print('built',len(s))
