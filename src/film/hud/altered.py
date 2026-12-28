"""Does the overlay follow changed lap data on its own? Three altered copies of the chase data, checked around every event."""
import sys; sys.path.insert(0,'/work/film'); import hud as H,numpy as np
D0=dict(np.load(H.FILMS['chase'])); C=np.array([H.BLUE,H.AMBER,H.RED]); near=lambda p:int(np.abs(C-p.astype(int)).sum(1).argmin())
def roll(x,n): return np.concatenate([np.repeat(x[:1],n,0),x[:-n]]) if n>0 else np.concatenate([x[-n:],np.repeat(x[-1:],-n,0)])
def var(k):
    d={a:b.copy() for a,b in D0.items()}
    if k=='pedals 4 frames later': d['thr'],d['brk']=roll(d['thr'],4),roll(d['brk'],4)
    if k=='pedals 3 frames earlier': d['thr'],d['brk']=roll(d['thr'],-3),roll(d['brk'],-3)
    if k=='lap 0.4 s slower': d['LAP']=np.array(float(d['LAP'])+.4)
    return d
for k in ('as it is','pedals 4 frames later','pedals 3 frames earlier','lap 0.4 s slower'):
    np.savez('/work/film/hud/_alt.npz',**var(k)); H.load('/work/film/hud/_alt.npz','chase'); bad=0; n=0
    for m in H.MARKS:
        for e in ('F','B','E','G'):
            if m[e]:
                for f in (m[e]-1,m[e]): n+=1; bad+=near(H.draw(f,'telemetry,trace')[726,1534,:3])!=H.ST[f]
    H.draw(H.EA+30); print(f'{k:26s} lifts',[m['F'] for m in H.MARKS],'full',[m['G'] for m in H.MARKS],'finish',H.FL,'clock stops at %.1f'%H.tenths(H.LAP),'| checked',n,'wrong',bad)
