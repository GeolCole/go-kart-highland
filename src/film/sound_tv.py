"""The lap cut like TV coverage: at every cut the listener jumps to the camera of that shot. No samples; same engine and tyre model as sound.py.

  python sound_tv.py        -> sound_tv.wav (48 kHz, 24 bit, stereo, as long as lapfilm.npz) and snd/stems_tv/*.wav
  options: --out x.wav  --lufs -16  --fade 60 (cross-fade at the cuts, ms)  --no-touches  --no-stems

Reads tv/edit.json (order and length of the shots) and tv/<shot>.npz (cameras) fresh every time, nothing is fixed to times. Parts of the chase film and of the first-person film come from
their finished stems (snd/stems, snd/stems_eye: run sound.py and sound_eye.py first if the lap data has changed). Trackside and flying cameras: distance, direction, travel time and Doppler from the
real camera path. nose and wheel sit on the kart. No ticks: this film shows no lift marks."""
import os, sys, json, time
B='/work/film/'; sys.path.insert(0,B)
import sound as Z, numpy as np
from scipy import signal as S, io as _io
from scipy.io import wavfile
SR=48000; FPS=30; H=SR//FPS; EYE=132                    # first-person film: its picture 0 is picture 132 of the chase film
LAY=('engine','tyres','wind','ambience')
# cameras on the kart: how much of tyres and wind the microphone gets, how dull the engine is there, how wide the picture (full width would pull the wheel camera 8 dB to one side)
MOUNT={'nose':dict(view='onboard',eng=[(60,2),(300,0),(1200,-3),(3000,-7),(8000,-12)],ty=1.5,wind=2.6,tyre=(.35,0.,.12),width=1.),
       'wheel':dict(view='onboard',eng=[(60,0),(400,0),(1500,1.5),(4000,1),(9000,-2)],ty=2.3,wind=1.8,tyre=(-.52,-.55,.12),width=.5)}
def rd24(p):
    fs,x=wavfile.read(p); assert fs==SR,p; return x.astype(np.float64)/(2**31 if x.dtype==np.int32 else 32768. if x.dtype==np.int16 else 1.)
def k_env(x,win,sr=SR):
    """K-weighted loudness of every window of `win` seconds, in steps of 50 ms"""
    return np.array([Z.loudness(x[i:i+int(win*sr)],sr) for i in range(0,max(1,len(x)-int(win*sr)+1),sr//20)])
def build(out=B+'sound_tv.wav',stems=B+'snd/stems_tv/',lufs=-16.,xf=.060,touches=True,log=print):
    T0=time.time(); d=dict(np.load(B+'lapfilm.npz')); E=json.load(open(B+'tv/edit.json')); N=len(d['t']); n=N*H; assert E[0]['first']==0 and E[-1]['last']==N-1 and all(p['last']+1==q['first'] for p,q in zip(E,E[1:])),'gaps in edit.json'
    pre=int(.8*SR); m=n+pre; ext=lambda q: np.r_[np.full(pre,q[0]),Z.curve(q,FPS,SR,n)]; v=np.maximum(ext(d['v']),0); thr=np.clip(ext(d['thr']),0,1); ay=ext(d['ay']); brk=np.clip(ext(d['brk']),0,1)
    lap={k:rd24(B+f'snd/stems/{k}.wav') for k in LAY+('effects',)}; eye={k:rd24(B+f'snd/stems_eye/{k}.wav') for k in LAY+('walls',)}; eye['engine']=eye['engine']+eye.pop('walls'); assert len(lap['engine'])==n,'run sound.py first'
    eng={'chase':Z.engine(Z.rpm_from_speed(v),thr,SR,view='chase')}; eng['onboard']=Z.engine(Z.rpm_from_speed(v),thr,SR,view='onboard') if any(e['name'] in MOUNT for e in E) else None; eng={k:x*.16/np.sqrt((x[pre:]**2).mean()) for k,x in eng.items() if x is not None}
    ty,_=Z.tyres(np.hypot(ay,.45*brk),v,SR,parts=True); jt=Z.joint_times(d,FPS); ty=ty+Z.joints(jt[:,0]*SR+pre,jt[:,1]*np.interp(jt[:,0],np.arange(N)/FPS,d['v'])/13.*.46,SR,m); amb=Z.ambience(n,SR); geo=np.load(B+'snd/geo.npz'); walls=(geo['faceL'],geo['faceR']); log('sources',round(time.time()-T0,1),'s')
    P={k:np.zeros((n,2)) for k in LAY}; w=int(xf*SR); G=Z.GAIN; rep=[]
    for e in E:
        a,b=e['first'],e['last']+1; i0,i1=a*H-w//2,b*H+w//2; j0,j1=max(i0,0),min(i1,n); q={}
        if e['film']=='lap': q={k:lap[k][j0:j1] for k in LAY}
        elif e['film']=='eye': o=EYE*H; assert j0-o>=0; q={k:np.r_[eye[k][j0-o:j1-o],np.zeros((max(0,j1-o-len(eye[k])),2))] for k in LAY}
        else:
            z=np.load(B+f"tv/{e['name']}.npz"); f0,f1=max(a-6,0),min(b+6,N); s=slice(f0,f1); C,R=np.asarray(z['C'][s],float),np.asarray(z['R'][s],float); yw=z['yaw'][s]; K=np.c_[z['x'][s],z['y'][s]]; M=f1-f0; nn=M*H; pp=min(pre+f0*H,int(.6*SR)); cut=slice(pre+f0*H-pp,pre+f1*H); hd=np.c_[np.cos(yw),np.sin(yw)]; nl=np.c_[-np.sin(yw),np.cos(yw)]; at=lambda p: np.c_[K+hd*p[0]+nl*p[1],np.full(M,p[2])]
            put=lambda x,p,**kw: Z.place(x[cut],at(p),C,R,FPS,SR,nn,pp,**kw)[j0-f0*H:j1-f0*H]; t=MOUNT.get(e['name']); vc=Z.gaussian(np.linalg.norm(np.gradient(Z.gaussian(C,3),axis=0),axis=1)*FPS,6); q['ambience']=amb[j0:j1]*G['ambience']
            if t: q['engine']=put(Z.eq(eng['onboard'],*map(list,zip(*t['eng'])),SR),(-.42,-.36,.30),law=.5,walls=walls,wall_gain=.6,width=t['width'])*G['engine']; q['tyres']=put(ty,t['tyre'],law=.5,walls=walls,wall_gain=.3,ground_gain=0.,diffuse=.06,width=1.1*t['width'])*t['ty']*G['tyres']; wd=t['wind']; q['ambience']=q['ambience']*.5
            else: q['engine']=put(eng['chase'],(-.75,0.,.28),walls=walls,heading=yw)*G['engine']; q['tyres']=put(ty,(-.45,0.,.12),walls=walls,wall_gain=.35,ground_gain=0.,diffuse=.08,width=1.2)*G['tyres']*1.15; wd=.7; q['ambience']=q['ambience']*1.5
            q['wind']=Z.wind(Z.curve(vc,FPS,SR,nn),SR,seed=80+a)[j0-f0*H:j1-f0*H]*wd*G['wind']
        x=sum(q.values()); L=k_env(x[max(0,a*H-j0):],min(1.,(b-a)/FPS)); top=float(L.max()); g=float(Z.db(np.clip(lufs+1.0-top,-14,14))); u=np.ones(j1-j0)      # the loudest second of every shot is equally loud; coming nearer and driving away stay audible within the shot
        ramp=np.sin(np.pi/2*(np.arange(w)+.5)/w)
        if i0>=0: u[:w]=ramp
        if i1<=n: u[-w:]=ramp[::-1]
        for k in LAY: P[k][j0:j1]+=q[k]*(g*u)[:,None]
        rep.append((e['name'],a,b,round(top,1),round(20*np.log10(g),1))); log('%-7s %5.1f-%5.1f s  loudest second before %.1f LUFS, gain %+.1f dB'%(e['name'],a/FPS,b/FPS,top,20*np.log10(g)))
    fx=np.zeros((n,2)); LAP=float(d['LAP']); t0=float(d['t'][0])
    if touches:
        for q in (0.,LAP):
            i=int((q-t0)*SR); one=Z.impact(n,SR,q-t0,.20); s=slice(i,min(n,i+int(.8*SR))); r=lap['effects'][s]; k=float((one[s]*r).sum()/(one[s]**2).sum()); fx+=one*k      # as loud as in the chase film
    P['effects']=fx; hp=S.butter(2,27,'high',fs=SR,output='sos'); P={k:S.sosfilt(hp,x,axis=0) for k,x in P.items()}; f=np.ones(n); a,b=int(.12*SR),int(.70*SR); f[:a]=np.sin(np.pi/2*np.arange(a)/a)**2; f[-b:]=np.cos(np.pi/2*np.arange(b)/(b-1))**2
    dry=sum(P.values()); x=dry*f[:,None]; pw=(Z.bp(x[:,0],110,None,SR,1)**2+Z.bp(x[:,1],110,None,SR,1)**2)/2; g=Z._comp(pw,SR,10*np.log10(np.percentile(S.lfilter([1/4800.],[1,-(1-1/4800.)],pw)[::480],75))-1.5,1.4,.025,.45); G_=f*g; G_=G_*float(Z.db(lufs-Z.loudness(dry*G_[:,None],SR)))
    for _ in range(2): l=Z.limiter(dry*G_[:,None],SR,ceil=-3.); G_=G_*float(Z.db(lufs-Z.loudness(dry*(G_*l)[:,None],SR)))
    l=Z.limiter(dry*G_[:,None],SR,ceil=-3.); G_=G_*l; mix=dry*G_[:,None]; log('limiter at most %.1f dB, active %.1f %% of the time; loudness %.2f LUFS, sample peak %.2f dBFS, %d samples'%(-20*np.log10(l.min()),100*np.mean(l<.98),Z.loudness(mix,SR),20*np.log10(np.abs(mix).max()),n)); Z.write24(out,mix,SR)
    if stems:
        os.makedirs(stems,exist_ok=True)
        for k,x in P.items(): Z.write24(stems+k+'.wav',x*G_[:,None],SR,1)
    log('done',round(time.time()-T0,1),'s'); return mix,P,G_,rep
if __name__=='__main__':
    import argparse
    A=argparse.ArgumentParser(); A.add_argument('--out',default=B+'sound_tv.wav'); A.add_argument('--stems',default=B+'snd/stems_tv/'); A.add_argument('--no-stems',action='store_true'); A.add_argument('--lufs',type=float,default=-16.); A.add_argument('--fade',type=float,default=60.); A.add_argument('--no-touches',action='store_true'); A=A.parse_args()
    build(A.out,None if A.no_stems else A.stems,A.lufs,A.fade/1000.,not A.no_touches)
