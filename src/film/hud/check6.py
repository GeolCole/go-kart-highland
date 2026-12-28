"""every frame of one film: colour of card and panel against the raw pedal data, 20 percent mark, flashes, margins, sudden changes.   check6.py chase|eye|tv [live]"""
import sys,importlib.util,time,numpy as np; F='/work/film/'; v=sys.argv[1]
sp=importlib.util.spec_from_file_location('hudx',F+('hud.py' if 'live' in sys.argv else 'hud/hud_v6.py')); H=importlib.util.module_from_spec(sp); sp.loader.exec_module(H); H.load(view=v)
D=np.load(F+('eyefilm.npz' if v=='eye' else 'lapfilm.npz')); T,thr,brk,LAP=D['t'],D['thr'],D['brk'],float(D['LAP']); N=len(T)
# expected state, worked out here on its own from the pedals: red = brake on, amber = foot off or easing, blue = foot down or on its way down
exp=np.zeros(N,int); low=1.; down=True
for f in range(N):
    if thr[f]>=.95: low,down=1.,True
    else:
        if down and (f==0 or thr[f-1]>=.95): down=False; low=thr[f]
        if not down: low=min(low,thr[f]); down=thr[f]>low+.03 and brk[f]<=.02
    exp[f]=2 if brk[f]>.02 else 0 if down else 1
COL={0:H.BLUE,1:H.AMBER,2:H.RED}; near=lambda p,c: abs(p[:3].astype(int)-np.array(c)).max()<=4 and p[3]>=250
g=H.GEO.get(v,H.GEO['chase']); bad=[]; cards=0; dark=0; gone=0; t0=time.time(); prev=None; jump=[]; M=54; edge=0; lead={}
F0=int(np.searchsorted(T,-1e-6)); FL=int(np.searchsorted(T,LAP-1e-6)); px=1866-6; ph=H.H0+H.H1+H.H2+H.H3; py=1026-ph+H.H0-4
cx,cy=int(g.x+g.w-8),int(g.y+g.h-g.bh-6)
for f in range(N):
    o=H.draw(f,view=v); A=o[...,3]
    if (A[:M]>60).any() or (A[1080-M:]>60).any() or (A[:,:M]>60).any() or (A[:,1920-M:]>60).any(): edge+=1
    if v!='tv' and F0<=f<FL:
        if not near(o[py,px],COL[exp[f]]): bad.append(('panel',f,o[py,px].tolist(),exp[f]))
        p=o[cy,cx]
        if p[3]>200:
            if near(p,COL[exp[f]]) : cards+=1
            elif p[:3].max()<70: dark+=1; exp[f] and bad.append(('dark card while the foot is off',f))
            else: bad.append(('card',f,p.tolist(),exp[f]))
        else: exp[f] and bad.append(('no card while the foot is off',f)); gone+=1
        q20=o[int(1026-H.H3-(H.H2-H.BB)-H.BB*.2)-0,1866-H.QW+H.QP+60]; on=q20[:3].min()>200; want=any(m['brake'] and m['B']-36<=f<m['E'] for m in H.MARKS); never=not any(m['brake'] and m['B']-45<=f<m['E']+9 for m in H.MARKS)
        if want and not on or never and on: bad.append(('20 mark',f,on))
    if v=='tv' and A[:900].any() and f<H.EA: bad.append(('tv: something above the bottom strip',f))
    if v=='tv' and F0+2<f<FL and (o[960,64,3]<200): bad.append(('tv clock missing',f))
    s=o[::4,::4].astype(np.int16); 
    if prev is not None:
        d=np.abs(s-prev).max(2)>24; jump.append((d[:60,:75].mean(),d[:60,75:].mean(),d[135:,380:].mean(),d[135:,:120].mean()))
    prev=s
J=np.array(jump); ev=sorted([m[k] for m in H.MARKS for k in 'FPBE' if m[k]]); print(v,'frames',N,'%.0f per second'%(N/(time.time()-t0)),'| wrong',len(bad),bad[:12],'| frames with card in the state colour',cards,'announced dark',dark,'no card',gone,'| margin broken',edge)
if v!='tv':
    big=[(i+1,round(float(q),2)) for i,q in enumerate(J[:,1]) if q>.05]; print('large changes at the top:',[b for b in big if not any(e<=b[0]<=e+4 for e in ev)]); print('large changes in the panel:',[(i+1,round(float(q),2)) for i,q in enumerate(J[:,2]) if q>.12])
    for i,m in enumerate(H.MARKS): st=H.steps(i); print(m['n'],'card opens %.2f s before the lift'%((m['F']-st[0][1])/30.),'blue for %.2f s'%((st[-1][2]-st[-1][1])/30.),'steps',[(q[0],q[1]) for q in st])
