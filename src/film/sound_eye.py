"""First-person film: the same engine and tyre model as sound.py, heard from inside the driver's helmet. No samples, everything follows eyefilm.npz.

  python sound_eye.py                -> sound_eye.wav (48 kHz, 24 bit, stereo) and snd/stems_eye/*.wav
  python sound_eye.py --no-touches   -> without the impacts at start and finish and the ticks on the lift marks

The sound is exactly as long as the film data and fades out over the last 1.2 s (--fade). With --hold 3 the kart drives on for 3 s after the last frame, for a held last picture."""
import os, sys, time
B='/work/film/'; sys.path.insert(0,B)
import sound as Z, numpy as np
from scipy import signal as S
SR=48000; db=Z.db
# full-face helmet: nothing lost below 400 Hz, a slight boom under 250 Hz, more and more taken off above 1 kHz; the small bumps are the hollow between face and visor
HELMET=([25,60,110,190,300,430,560,750,1000,1400,2000,3000,4500,6500,9000,13000],[0,0,1.5,3,1.5,0,2,1.5,.5,0,-2,-5,-8.5,-13,-18,-24])
ENGINE,INTAKE,PIPE=(-.36,-.42,.30),(-.22,-.40,.44),(-.80,-.34,.25)        # metres from the kart centre: forward, left, up. The engine sits behind the right elbow
MIX=dict(exhaust=.66,jet=.50,intake=1.35,mech=3.5,chain=1.45,shake=1.5)
def helmet_wind(v,yaw,sr,seed=180):
    """air rolling round the helmet: level grows with about the 5th power of speed in energy, low rumble with buffeting, a little hiss at the visor edge"""
    n=len(v); u=np.clip(v/13.,0,1.7); c=Z.noise(n,seed,sr); gust=.8*Z.drift(n,sr,1.1,seed+1)+.6*Z.drift(n,sr,4.5,seed+2); out=[]
    for k,sd in ((1,-1.),(2,1.)):
        w=.72*c+.70*Z.noise(n,seed+2+k,sr); g=np.exp(.26*gust+.22*Z.drift(n,sr,7.,seed+10*k)-.06); side=np.exp(sd*.35*np.sin(yaw))
        lo=Z.bp(w,28,150,sr,1)*2.1*g*g**.6; mi=Z.bp(w,150,800,sr,1)*.80*g*side; hi=Z.bp(w,1200,5200,sr,1)*.105*(.3+.7*u)*g**.7*side; out.append((lo+mi+hi)*u**2.6)
    return np.stack(out,-1)*.078
def ears(x,az,sr,ild=(2.5,8.),itd=.33e-3,split=850.):
    """mono sound from direction az (sine of the angle, + = right) -> two ears under a helmet: small time difference, level difference mostly in the highs"""
    n=len(x); lo=Z.bp(x,None,split,sr,1); hi=x-lo; out=[]
    for e in (-1.,1.):
        q=np.zeros(n); y=lo*db(ild[0]/2*e*az)+hi*db(ild[1]/2*e*az); Z._delay(y,(.5e-3-itd/2*e*az)*sr,np.ones(n),q); out.append(q)
    return np.stack(out,-1)
def build(data=B+'eyefilm.npz',out=B+'sound_eye.wav',stems=B+'snd/stems_eye/',touches=True,lufs=-16.,fps=30,hold=0.,fade=1.2,sr=SR,log=print):
    T0=time.time(); d=dict(np.load(data)); N0=len(d['t']); H=int(round(hold*fps)); N=N0+H; n=int(round(N*sr/fps)); pre=int(.8*sr); m=n+pre; t0=float(d['t'][0]); k=np.arange(1,H+1)/fps
    e=lambda q: np.r_[q,np.repeat(np.asarray(q)[-1:],H,0)]; dirn=np.array([np.cos(d['yaw'][-1]),np.sin(d['yaw'][-1])]); go=lambda q: np.r_[q,q[-1]+(k*d['v'][-1])[:,None]*np.r_[dirn,np.zeros(q.shape[1]-2)]]      # after the last frame the kart simply drives on
    yaw=e(d['yaw']); K=go(np.c_[d['x'],d['y']]); C=go(np.asarray(d['C'],float)); R=e(np.asarray(d['R'],float)); ext=lambda q: np.r_[np.full(pre,q[0]),Z.curve(e(q) if len(q)==N0 else q,fps,sr,n)]
    v=np.maximum(ext(d['v']),0); thr=np.clip(ext(d['thr']),0,1); ay=ext(d['ay']); brk=np.clip(ext(d['brk']),0,1); u=v/13.; hd=np.c_[np.cos(yaw),np.sin(yaw)]; nl=np.c_[-np.sin(yaw),np.cos(yaw)]
    at=lambda p: np.c_[K+hd*p[0]+nl*p[1],np.full(N,p[2])]; geo=np.load(B+'snd/geo.npz')
    def direction(src):                                                    # sine of the side angle seen from the turning head, and distance
        q=np.einsum('nij,ni->nj',R,src-C); r=np.linalg.norm(q,axis=1); return q[:,0]/r,r
    _,E=Z.engine(Z.rpm_from_speed(v),thr,sr,view='seat',parts=True); ref=np.sqrt((sum(E.values())[pre:]**2).mean()); E={q:x*MIX[q]*.16/ref for q,x in E.items()}; hel=lambda x: Z.eq(x,*HELMET,sr); log('engine',round(time.time()-T0,1))
    r=np.random.default_rng(61); L=np.zeros((m,2)); near=np.zeros((m,2)); tq=np.arange(int(.20*sr))/sr
    lowp=Z.bp(E['exhaust'],None,170,sr,2); body=lowp*.60+E['shake']                                            # through frame and seat: felt in the middle, not from the side
    pipe=hel(Z.eq(E['exhaust']+E['jet'],[200,700,1500,4000,9000],[0,-.5,-2.5,-4,-6],sr))                        # the outlet points away and the seat is in between
    src=[(pipe,PIPE,(3.,9.)),(hel(E['intake']),INTAKE,(5.,13.)),(hel(E['mech']+E['chain']),ENGINE,(5.,13.))]
    for x,p,i_ in src: s_,_=direction(at(p)); L+=ears(x,ext(s_)*.95,sr,i_)
    air=sum(x for x,_,_ in src)
    for c in (0,1): h=sum(Z.bp(r.normal(size=len(tq))*(1-np.exp(-tq/.004))*np.exp(-tq/ta),lo,hi,sr,1)*g for ta,lo,hi,g in ((.026,110,800,1.),(.0035,800,2600,.45),(.0025,2600,7000,.2))); h/=np.sqrt((h*h).sum()); L[:,c]+=S.oaconvolve(air,h)[:m]*.34      # everything around the driver throws some of it back
    L+=body[:,None]
    # walls: the engine comes back from the belts on the side they stand on; the path changes all the time, which is the hollow sweep you hear when a wall is close
    ws=[]; mid=at((-.5,-.38,.30))
    for f,sd in ((geo['faceL'],-1.),(geo['faceR'],1.)):
        im,_=Z._walls(mid,f,C,fps); s_,dd=direction(im); _,w=Z._walls(C,f,C,fps); w=Z.gaussian(w,2); ws.append(w); close=(.30+.70*Z.smooth((2.1-w)/1.2))*Z.smooth((9-w)/3.); g=ext(Z.gaussian(.98/np.maximum(dd,.8)*close,2)); q=np.zeros(m); Z._delay(Z.bp(Z.bp(air,170,None,sr,1),None,5200,sr,1),ext(dd-.75)/Z.C0*sr,g,q); near+=ears(q,ext(np.clip(s_,-1,1)),sr,(5.,13.))*1.25
    hiss=np.zeros((m,2))
    for c,(w,sd) in enumerate(zip(ws,(-1.,1.))):
        a=ext(Z.smooth((1.62-w)/.85)); x=Z.noise(m,300+c,sr); s_pos=np.cumsum(v)/sr; fl=1+.22*np.interp(s_pos,np.arange(0,s_pos[-1]+2,.55),np.random.default_rng(310+c).normal(size=int((s_pos[-1]+2)/.55)+1)[:len(np.arange(0,s_pos[-1]+2,.55))]); hiss+=ears((Z.bp(x,260,1100,sr,1)*.8+Z.bp(x,1100,3800,sr,1)*.42)*a*u**2*fl.clip(.2),np.full(m,sd*.9),sr,(5.,11.))*.060
    P=dict(engine=L[pre:],walls=(near+hiss)[pre:]); log('walls',round(time.time()-T0,1),'loudness of the reflection %.1f, of the air rush %.1f'%(Z.loudness(near[pre:],sr),Z.loudness(hiss[pre:],sr)))
    # tyres: hiss from the loaded outside wheels through the helmet, growl and knocks through the seat
    _,Y=Z.tyres(np.hypot(ay,.45*brk),v,sr,parts=True); out_=-np.tanh(ay/.6)*.45; airb=hel(Y['roll']*.55+Y['scrub']*1.7+Y['squeal']*1.3); G=S.lfilter([1-np.exp(-1/(.06*sr))],[1,-np.exp(-1/(.06*sr))],np.abs(ay)); grind=Z.bp(Z.noise(m,320,sr),55,300,sr,2)*np.exp(.45*Z.drift(m,sr,19.,321))*Z.smooth((G-.55)/.8)*np.clip(u,0,1.3)*.030
    seat=Z.eq(Y['roll']*1.0+Y['scrub']*1.0+grind*1.9,[30,60,95,150,240,400,700,1500,4000],[0,4,2,3.5,1,0,-6,-16,-30],sr)
    dx=dict(d,x=K[:,0],y=K[:,1],yaw=yaw,v=e(d['v']),t=np.r_[d['t'],d['t'][-1]+k],s=np.r_[d['s'],d['s'][-1]+k*d['v'][-1]]); jt=Z.joint_times(dx,fps); vj=np.interp(jt[:,0],np.arange(N)/fps,dx['v'])/13.
    bz=e(d['z'])-0.; acc=np.gradient(np.gradient(bz))*fps*fps; pk=[i for i in range(2,N-2) if acc[i]>acc[i-1] and acc[i]>=acc[i+1] and acc[i]>.9*acc.std()]; ja=np.array([acc[i]/acc.std() for i in pk]); jp=np.array(pk)/fps                       # the small jolts the picture shows
    hits=np.r_[jt[:,0],jp]*sr+pre; amp=np.r_[jt[:,1]*vj*.80,.16*ja*np.interp(jp,np.arange(N)/fps,dx['v'])/13.]; o=np.argsort(hits); bump=Z.joints(hits[o],amp[o],sr,m,seed=330); bump=Z.eq(bump,[30,60,120,260,600,1500,4000],[3,3,1.5,0,-3,-9,-20],sr)
    h=np.zeros(m); rr=np.random.default_rng(331); q=np.repeat(hits[o],3)+rr.exponential(.012,3*len(o))*sr; Z._hits(m,q,np.repeat(amp[o],3)*np.exp(.5*rr.normal(size=len(q)))*rr.choice([-1,1],len(q)),h); rat=hel(Z._modes(h,sr,[690,1120,1830,2650,3900],[.030,.024,.017,.012,.008],[.6,1.,.9,.6,.35]))*.30        # floor tray and pedals answer with a short dry rattle
    pad=hel(Z.bp(Z.noise(m,340,sr),700,2600,sr,1)*np.clip(brk,0,1)*(1+.45*np.sin(2*np.pi*np.cumsum(v)/sr/.86)))*.030                                        # pads on the disc, once per turn of the axle
    P['tyres']=(ears(airb,out_,sr)*1.45+(seat*1.6+bump*1.25)[:,None]+ears(rat+pad,np.full(m,.15),sr)*1.3)[pre:]; log('tyres',round(time.time()-T0,1),len(jt),'wheel crossings',len(pk),'small jolts')
    P['wind']=helmet_wind(v,ext(d['head_yaw']) if 'head_yaw' in d else 0*v,sr)[pre:]*2.5; P['ambience']=np.stack([hel(q) for q in Z.ambience(n,sr).T],-1)*.7
    fx=np.zeros((n,2)); LAP=float(d['LAP']); lift=[i for i in range(1,N0) if d['thr'][i]<.95<=d['thr'][i-1]]
    if touches:
        for q in (0.,LAP):
            if t0<=q<t0+N0/fps: fx+=Z.impact(n,sr,q-t0,.20)
        loc=S.sosfilt(S.butter(2,[1300,4200],'band',fs=sr,output='sos'),sum(P.values()).mean(1)); w=int(.15*sr)
        for i in lift:
            if 0<=d['t'][i]<LAP: j=int(i/fps*sr); fx+=Z.tick(n,sr,[i/fps],4.2*np.sqrt((loc[max(j-w,0):j+w]**2).mean()))
        log('ticks at',[round(float(d['t'][i]),2) for i in lift])
    P['effects']=fx; hp=S.butter(2,27,'high',fs=sr,output='sos'); P={q:S.sosfilt(hp,x,axis=0) for q,x in P.items()}; log('layers',{q:round(float(Z.loudness(x,sr)),1) for q,x in P.items()})
    f=np.ones(n); a=int(.30*sr); f[:a]=np.sin(np.pi/2*np.arange(a)/a)**2; b=int((hold or fade)*sr); f[-b:]=np.cos(np.pi/2*np.arange(b)/(b-1))**(4 if hold else 2)
    dry=sum(P.values()); x=dry*f[:,None]; body_=slice(0,n-b); pw=(Z.bp(x[:,0],110,None,sr,1)**2+Z.bp(x[:,1],110,None,sr,1)**2)/2; g=Z._comp(pw,sr,10*np.log10(np.percentile(S.lfilter([1/4800.],[1,-(1-1/4800.)],pw)[body_][::480],75))-1.5,1.4,.025,.45); g[-b:]=g[-b]; G=f*g; G=G*float(db(lufs-Z.loudness(dry*G[:,None],sr)))
    for _ in range(2): l=Z.limiter(dry*G[:,None],sr); G=G*float(db(lufs-Z.loudness(dry*(G*l)[:,None],sr)))
    l=Z.limiter(dry*G[:,None],sr); G=G*l; mix=dry*G[:,None]; log('limiter at most',round(-20*np.log10(l.min()),1),'dB, active',round(100*np.mean(l<.98),1),'% of the time; loudness',round(float(Z.loudness(mix,sr)),2),'sample peak',round(20*np.log10(np.abs(mix).max()),2),'length',n/sr); Z.write24(out,mix,sr)
    if stems:
        os.makedirs(stems,exist_ok=True)
        for q,x in P.items(): Z.write24(stems+q+'.wav',x*G[:,None],sr,1)
    log('done',round(time.time()-T0,1),'s'); return mix,P,G
if __name__=='__main__':
    import argparse
    A=argparse.ArgumentParser(); A.add_argument('--no-touches',action='store_true'); A.add_argument('--out',default=B+'sound_eye.wav'); A.add_argument('--data',default=B+'eyefilm.npz'); A.add_argument('--stems',default=B+'snd/stems_eye/'); A.add_argument('--no-stems',action='store_true'); A.add_argument('--lufs',type=float,default=-16.); A.add_argument('--hold',type=float,default=0.); A.add_argument('--fade',type=float,default=1.2); A=A.parse_args()
    build(A.data,A.out,None if A.no_stems else A.stems,not A.no_touches,A.lufs,hold=A.hold,fade=A.fade)
