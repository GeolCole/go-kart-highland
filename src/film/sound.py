"""Soundtrack for the lap film, synthesised from scratch (no samples). Everything follows lapfilm.npz.

  python sound.py                 -> sound_lap.wav (48 kHz, 24 bit, stereo) and snd/stems/*.wav
  python sound.py --no-touches    -> without the film touches (impacts at start and end, ticks on the lift marks)
  python sound.py --birds         -> with the distant bird layer (off by default)
  python sound.py --data eyefilm.npz --out x.wav --stems dir/   -> another film; a camera at the driver's head switches the engine to view='seat' by itself

Reusable:  engine(rpm_curve, load_curve, sr)   rpm (crank rev/min) and load (0..1), one value per output sample -> mono, about 1 m behind the kart
           tyres(lateral_g, speed, sr)         g and m/s, one value per output sample -> mono, same reference distance
           curve(x, fps, sr, n)                per-frame data -> per-sample curve;   rpm_from_speed(v) -> rev/min (clutch locked, one gear)
           place(x, src, cam, R, fps, sr, ...) puts a mono sound at a moving point and hears it from a moving camera (delay, Doppler, air, ground, walls, pan)
           warp(x, rate, sr_in)                variable-speed playback for slow motion: render in real time at sr_in=192000, then rate=.25 where the picture runs four times slower.
                                               Everything drops two octaves: at quarter speed the engine has little left above 1.5 kHz (21 dB under its body), so lay real-time wind, tyres or air over it
"""
import os, sys
B='/work/film/'; os.environ.setdefault('NUMBA_CACHE_DIR',B+'snd/nbcache'); os.environ.setdefault('OMP_NUM_THREADS','1'); os.environ.setdefault('NUMBA_NUM_THREADS','1')
import numpy as np
from scipy import signal as S
from scipy.interpolate import CubicSpline
from numba import njit
SR=48000; C0=343.; KMH_PER_HZ=.6328                                      # crank Hz = km/h / 0.6328
db=lambda d: 10.**(np.asarray(d,float)/20.)
sig=lambda u: 1/(1+np.exp(-np.asarray(u,float)))
smooth=lambda u: (lambda q: q*q*(3-2*q))(np.clip(u,0,1))
def rpm_from_speed(v): return np.asarray(v,float)*3.6/KMH_PER_HZ*60
def curve(x,fps,sr,n):
    """per-frame data (frame k at time k/fps) to one value per sample, smooth to the second derivative"""
    x=np.asarray(x,float); return CubicSpline(np.arange(len(x))/fps,x,axis=0)(np.minimum(np.arange(n)/sr,(len(x)-1)/fps))
def drift(n,sr,fc,seed):
    """slow random curve, unit rms, energy below about fc Hz"""
    r=np.random.default_rng(seed); q=max(8,int(np.ceil(n/sr*fc*5))+12); x=S.sosfiltfilt(S.butter(2,.4,output='sos'),r.normal(size=q+80))[40:-40]; x/=x.std()+1e-12; return CubicSpline(np.arange(q),x)(np.arange(n)/sr*fc*5+3)
def noise(n,seed,sr=SR): return np.random.default_rng(seed).normal(size=n)*np.sqrt(sr/SR)        # same loudness per Hz at every sample rate
def bp(x,lo,hi,sr,o=2):
    hi=min(hi or 1e9,.47*sr)
    if lo and hi<.46*sr: q=S.butter(o,[lo,hi],'band',fs=sr,output='sos')
    elif lo: q=S.butter(o,lo,'high',fs=sr,output='sos')
    else: q=S.butter(o,hi,'low',fs=sr,output='sos')
    return S.sosfilt(q,x)
def reson(x,f,q,sr): b,a=S.iirpeak(f,q,fs=sr); return S.lfilter(b,a,x)
def lowres(x,f,q,sr):
    w=2*np.pi*f/sr; al=np.sin(w)/(2*q); c=np.cos(w); a0=1+al; return S.lfilter(np.array([(1-c)/2,1-c,(1-c)/2])/a0,np.array([1,-2*c/a0,(1-al)/a0]),x)
def minfir(f,g,sr,n=4096):
    """minimum-phase FIR from (Hz, dB) points on a log axis"""
    n=n*2**int(np.ceil(np.log2(max(sr/48000.,1))-1e-9)); w=np.fft.rfftfreq(n,1/sr); m=np.interp(np.log(np.maximum(w,1)),np.log(f),g)/20*np.log(10); c=np.fft.irfft(m,n); h=np.zeros(n); h[0]=1; h[1:n//2]=2; h[n//2]=1; return np.fft.irfft(np.exp(np.fft.rfft(c*h)),n)[:n//2]*np.r_[np.ones(n//2-256),np.hanning(512)[256:]]
def warp(x,rate,sr_in=SR):
    """play x (recorded at sr_in) at a changing speed: rate = film speed per output sample (1 = real time, .25 = four times slower) times sr_in/SR is the read step. Pitch falls with speed, as the ear expects of slow motion"""
    step=np.asarray(rate,float)*sr_in/SR; p=np.cumsum(step)-step[0]; hi=float(step.max()); y=np.asarray(x,float)
    if hi>1.02: y=S.sosfiltfilt(S.butter(8,min(.92/hi,.98),output='sos'),y,axis=0)
    k=np.clip(p.astype(int),1,len(y)-3); r=(p-k).reshape(-1,*([1]*(y.ndim-1))); a,b,c,e=y[k-1],y[k],y[k+1],y[k+2]; return (b+.5*r*(c-a+r*(2*a-5*b+4*c-e+r*(3*(b-c)+e-a))))*(p<len(y)-3).reshape(r.shape)
def eq(x,f,g,sr): return S.oaconvolve(x,minfir(f,g,sr))[:len(x)]

# ------------------------------------------------------------------------------------------------ engine
@njit(cache=True,fastmath=True)
def _cycles(n,sr,p0,ab,tr,td,asu,ts,ad,d0,dd,flow,jet,jl):
    """add one exhaust event per cycle: blow-down, back-suck when there is little charge, then the piston pushing the rest out"""
    for k in range(len(p0)):
        i0=int(np.ceil(p0[k])); m=int((d0[k]+dd[k])*sr)+2; nb=.38+.02*(td[k]/tr[k]-5.)
        for i in range(max(i0,0),min(i0+m,n)):
            t=(i-p0[k])/sr; e=1-np.exp(-t/tr[k]); b=ab[k]*e*e*np.exp(-t/td[k])/nb; s=0.
            if t<ts[k]: q=np.sin(np.pi*t/ts[k]); s=-asu[k]*q*q
            u=(t-d0[k])/dd[k]; d=ad[k]*np.sin(np.pi*u)**1.6 if 0<u<1 else 0.
            f=b+s+d; flow[i]+=f; jet[i]+=jl[k]*(np.abs(b)**1.25+.25*max(d,0.)**1.25)
@njit(cache=True,fastmath=True)
def _pipe(x,D,rv,rm,a):
    """header pipe: wave runs to the muffler and back; the valve end reflects well only when the valve is shut"""
    n=len(x); y=np.zeros(n); lp=0.
    for i in range(n):
        j=i-D[i]; v=0.
        if j>=1: k=int(j); r=j-k; v=y[k]*(1-r)+y[k+1]*r
        lp+=a*(v-lp); y[i]=x[i]+rm*rv[i]*lp
    return y
@njit(cache=True,fastmath=True)
def _hits(n,pos,amp,out):
    """unit impulses at fractional sample positions"""
    for k in range(len(pos)):
        i=int(np.floor(pos[k])); r=pos[k]-i
        if 0<=i<n-1: out[i]+=amp[k]*(1-r); out[i+1]+=amp[k]*r
def _modes(x,sr,F,T60,G):
    """ringing metal: sum of decaying modes"""
    y=np.zeros(len(x))
    for f,t,g in zip(F,T60,G):
        if f<.45*sr: r=np.exp(-6.91/(t*sr)); w=2*np.pi*f/sr; y+=g*S.lfilter([1,-1.],[1,-2*r*np.cos(w),r*r],x)*np.sqrt((1-r)*sr/SR)
    return y
def _body(sr,seed,tau=(.015,.017,.0075),edges=(560,2100),direct=.38,pre=.004,wet=1.):
    """short dense scatter: chambers, bodywork, driver and ground around the source; fills the gap between two firings the way a real machine does"""
    n=int(.12*sr); t=np.arange(n)/sr; r=np.random.default_rng(seed); h=np.zeros(n)
    for ta,lo,hi in zip(tau,(None,)+tuple(edges),tuple(edges)+(None,)):
        q=bp(r.normal(size=n)*(1-np.exp(-t/pre))*np.exp(-t/ta),lo,hi or .46*sr,sr,2); h+=q/np.sqrt((q*q).sum())*np.sqrt({None:560,560:1540,2100:1100}.get(lo,3000)/7100.)
    h*=wet/np.sqrt((h*h).sum())*np.sqrt(SR/sr); h[0]+=direct; return h/np.hypot(wet,direct)
# what the on-board recording measures minus what the raw model gives (dB): one fixed correction, on and off throttle alike
REF_EQ=([25,36,64,71,96,106,126,140,161,182,212,239,268,309,354,401,459,522,595,679,770,881,1008,1149,1311,1495,1707,1946,2221,2508,3300,4000,5000,6500,8000,10000,16000],[3.5,3.5,-0.5,2.6,-10.5,-14.2,-10.9,-9.8,-4.4,-2.3,-2.7,-1.6,2.2,-4.3,-0.5,0.8,-0.3,-0.8,-2.5,-4.2,-2.4,-1.6,-0.3,4.6,3.2,6.7,5.5,8.6,5.5,2.7,3.1,5.1,2.7,-1.1,-6.8,-17.2,-42])
# from the seat to a few metres behind: no phone low-pass at 550 Hz, exhaust outlet pointing at us, less bottom
CHASE_EQ=([25,45,75,105,150,220,300,480,600,780,1000,1500,2200,3000,4000,6000,8000,10000,16000],[-3,-1,0,2.5,1.5,-.5,0,0,3,1.5,4,5,5,4,2.5,1.5,3,7,15])
# the driver's own ears: the on-board balance without the telephone sound
SEAT_EQ=([25,45,110,300,480,650,1000,2000,4000,8000,16000],[-3,-1,-2,0,0,2.5,2.5,3,2,3,14])
EX_SOFT=2.6
def engine(rpm_curve,load_curve,sr,seed=1,view='chase',parts=False,cv=.14):
    """Single-cylinder four-stroke, 390 cc, from individual combustion events. view: 'chase' (behind), 'seat' (driver's ears), 'onboard' (as the phone recorded it, for comparison) or 'raw'. parts=True also returns the separate parts."""
    rpm=np.asarray(rpm_curve,float); n=len(rpm); load=np.clip(np.broadcast_to(np.asarray(load_curve,float),(n,)),0,1); r=np.random.default_rng(seed)
    f1=rpm/60*(1+.0011*drift(n,sr,2.5,seed+1)+.0007*drift(n,sr,11.,seed+2)); ph=np.cumsum(f1)/sr+r.uniform(0,2); idx=np.arange(n,dtype=float)
    a=1-np.exp(-1/(.045*sr)); Lo=S.lfilter([a],[1,a-1],load,zi=[load[0]*(1-a)])[0]; Lo=np.clip(Lo,0,1)
    K=np.arange(int(ph[0]//2)-1,int(ph[-1]//2)+2); nk=len(K); at=lambda q: np.interp(q,ph,idx,left=-1e9,right=1e9); smp=lambda q,x: np.interp(q,ph,x)
    g=np.clip(r.normal(size=(8,nk)),-2.2,2.2)
    L=smp(2*K+.3,Lo); fk=smp(2*K+.3,f1); g0=g[0].copy()
    for k in range(1,nk): g0[k]-=.35*g0[k-1]                                         # a strong cycle tends to follow a weak one
    slow=1+.07*drift(nk,36.,.7,seed+3)+.05*drift(nk,36.,3.,seed+13)
    # foot off: the cylinder is below atmospheric when the valve opens, so the pipe hears a sharp suck (not much weaker), and now and then a late soft burn
    on=L**1.15*(1+cv*g0)*slow; ab=np.hypot(on,.86*(1-L)**1.2*(1+.12*g[5])); late=np.where(r.uniform(size=nk)<.40,r.uniform(.08,.42,nk),.02)*(1-L)**1.5
    jit=(.0088*L+.0066*(1-L))*2*g[1]; p0=at(2*K+.36+jit)                              # timing scatter in revolutions
    tr=(.30*L+.33*(1-L))*1e-3*np.exp(.18*g[2]); td=(1.75*L+2.1*(1-L))*1e-3*np.exp(.14*g[3]); ad=(.30*L+.20*(1-L))*(1+.15*g[4]); ts=.16/fk; d0=.10/fk; dd=.56/fk
    flow=np.zeros(n); jet=np.zeros(n); _cycles(n,sr,p0,ab,tr,td,0*ab,ts,ad,d0,dd,flow,jet,(1+.16*g[6])*(.22+.78*L)); _cycles(n,sr,at(2*K+.47+.03*g[4]),late,tr*1.3,td*1.2,0*ab,ts,0*ab,d0,dd,flow,jet,.5+0*L)
    # one turn later (valve overlap, piston at the top again) a weaker pulse runs down the same pipe: this is why whole orders stand above half orders in the recording
    _cycles(n,sr,at(2*K+1.36+jit*.8+.008*g[7]),.27*ab*(1+.12*g[2]),tr*1.1,td,0*ab,ts,0*ab,d0,dd,flow,jet,.4*L)
    cyc=np.mod(ph,2); opn=sig((cyc-.37)/.02)*sig((1.02-cyc)/.03); rv=.93-.55*opn
    y=_pipe(flow,(1.42e-3+.42e-3*(1-Lo)+.03e-3*drift(n,sr,1.,seed+4))*sr,rv,-.70,1-np.exp(-2*np.pi*2600/sr))
    p=np.diff(y,prepend=y[0])*sr/900.
    low=lowres(lowres(p,470,1.05,sr),640,.85,sr)                                      # two muffler chambers
    top=bp(p,520,.45*sr,sr,1); top=.20*(reson(top,1080,3.,sr)+.8*reson(top,1720,4.,sr)+.7*reson(top,2650,4.5,sr)+.55*reson(top,3900,4.,sr))+.05*top   # chamber and shell modes that leak through
    w1=noise(n,seed+5,sr); js=np.interp(idx-.0012*sr,idx,jet); ka=1-np.exp(-1/(.0011*sr)); js=1.25*S.lfilter([ka],[1,ka-1],js); kb=1-np.exp(-1/(.008*sr)); js=(.42 if view=='chase' else .30)*js+(.75 if view=='chase' else .85)*S.lfilter([kb],[1,kb-1],js)+.10*Lo+.02;      # the hiss of one firing hangs in the air into the next
    jn=js*(bp(w1,650,5200,sr,1)*.50+reson(w1,1250,4,sr)*1.0+reson(w1,2300,5,sr)*.9)
    ex=low+top; jn=jn*.50; w4=noise(n,seed+12,sr); fl=np.interp(idx-.0006*sr,idx,flow).clip(0)                        # rough gas flow and a shaking tin box: the grumble between the lines
    ex=ex+(.16+.84*Lo)*(.30+.9*fl)*(bp(w4,48,190,sr,1)*1.0+bp(w4,190,560,sr,2)*.38)
    dry=dict(tau=(.0125,.013,.0055),direct=.62) if view=='chase' else {}                  # behind the kart and in the open the single firings stay clearer than at the seat
    def con(x,k,m=3):
        # three scatter responses, slowly traded, for the body of the sound only: above 900 Hz a fixed response would ring at fixed pitches, which the recording never does
        W=np.array([np.exp(1.1*drift(n,sr,1.6,seed+100*k+j)) for j in range(m)]); W/=np.sqrt((W*W).sum(0)); lo=S.sosfiltfilt(S.butter(2,900,fs=sr,output='sos'),x); return x-lo+sum(W[j]*S.oaconvolve(lo,_body(sr,seed+100*k+j+50,**dry))[:n] for j in range(m))
    ex=con(ex,1)
    # intake: gulp one revolution after the exhaust pulse; hiss past the nearly shut throttle
    gi=np.zeros(n); dm=np.zeros(n); pi_=at(2*K+1.30+.010*g[7]); hs=.52/fk; zero=np.zeros(nk); _cycles(n,sr,pi_,zero+1e-6,tr,td,zero,ts,(.24+.76*L)*(1+.13*g[7]),zero,hs,gi,dm,zero)
    pi=np.diff(gi,prepend=0)*sr/420.; w2=noise(n,seed+6,sr); it=-(.8*pi+1.3*reson(pi,132,2.2,sr)+1.5*reson(pi,365,3.5,sr)+.8*reson(pi,760,4,sr)); it=bp(it,30,1500,sr,1)+(gi*.55*(.2+.8*Lo)+.055*(1-Lo))*bp(w2,700,4200,sr,1)*.33; it=con(it,3)
    # mechanical: valves closing, piston and gear lash, all ringing the same castings
    ev=[(.02,.9),(1.05,.55),(1.64,.8),(.50,.3),(1.0,.35)]; pos=np.concatenate([at(2*K+q+.006*r.normal(size=nk)) for q,_ in ev]); am=np.concatenate([A*np.exp(.35*r.normal(size=nk))*(.65+.35*L if i==0 else 1.) for i,(_,A) in enumerate(ev)]); hit=np.zeros(n); _hits(n,pos,am,hit)
    me=_modes(hit,sr,[640,1180,1890,2740,3650,4980,6900],[.020,.014,.011,.008,.007,.005,.004],[.5,.9,1.,.9,.7,.5,.3])*.55
    # chain: 14 teeth on the clutch sprocket, so a line at order 14 and its double; drive torque pulses modulate it
    J=np.arange(int(ph[0]*14)+1,int(ph[-1]*14)); tooth=np.exp(.32*r.normal(size=len(J)))*(1+.25*np.sin(2*np.pi*J/98.+1)); slack=1+1.5*(1-np.interp(J/14.,ph,Lo)); cp=np.interp(J/14.+slack*(.0060*r.normal(size=len(J))+.0125*drift(len(J),1000.,18.,seed+14)),ph,idx); ch=np.zeros(n); _hits(n,cp,tooth,ch); tq=.55+.45*Lo*np.exp(-np.mod(cyc-.02,2)/.45)+.35*(1-Lo)
    ch=_modes(ch*tq*np.exp(.45*drift(n,sr,3.,seed+15))*(1-.30*(1-Lo)),sr,[610,930,1330,2050,3300,5200],[.012,.016,.012,.010,.006,.004],[.6,1.2,.8,.40,.35,.25])*.17
    # whole machine shaking once per turn, bodywork buzzing along with it
    hu=np.sin(2*np.pi*(ph+.012*drift(n,sr,4,seed+7)))*(1+.30*drift(n,sr,5,seed+8))+.30*np.sin(4*np.pi*ph+1.1+.3*drift(n,sr,3,seed+9)); w3=noise(n,seed+10,sr); bz=np.maximum(np.sin(2*np.pi*ph+2.0),0)**5*(1+.6*drift(n,sr,9,seed+11)).clip(0); bz=bz*bp(w3,900,3800,sr,1)*(.4+.9*np.exp(-((f1-64)/5.)**2))
    ex=ex/np.sqrt(1+(ex/EX_SOFT)**2)                                                      # strong pressure pulses round off: takes the needle off the peaks and adds grit only at full load
    og=.50 if view in ('chase','seat') else .70                                         # a choice, not a measurement: the recording drops only about 0.6 dB when the foot comes off (its automatic gain or tyre noise may hide the rest, unknown); the film is meant to show the lift
    P=dict(exhaust=ex*(og+(1-og)*Lo),jet=jn,intake=it*.62,mech=me*.42,chain=ch*1.5,shake=hu*.14+bz*.020)
    if view=='raw': y=sum(P.values()); return (y,P) if parts else y
    seat=dict(exhaust=1,jet=.5,intake=1.15,mech=1.,chain=1.,shake=1.6); W=dict(onboard=seat,seat=seat,chase=dict(exhaust=1,jet=1.,intake=.90,mech=1.,chain=1.2,shake=.9))[view]
    E=[REF_EQ]+dict(chase=[CHASE_EQ],seat=[SEAT_EQ]).get(view,[]); f=np.geomspace(16,.49*sr,160); G=sum(np.interp(np.log(f),np.log(e[0]),e[1]) for e in E); h=minfir(f,G,sr); P={k:S.oaconvolve(v*W[k],h)[:n] for k,v in P.items()}; y=sum(P.values()); return (y,P) if parts else y

# ------------------------------------------------------------------------------------------------ tyres
def _band(n,sr,fc,bw,seed,grain=22.,depth=.8):
    """noise band whose centre follows fc(t); the grain is the stick-slip patchiness of rubber on concrete"""
    r=np.random.default_rng(seed); z=S.sosfilt(S.butter(2,min(bw/2/(sr/2),.9),output='sos'),r.normal(size=n)+1j*r.normal(size=n)); z/=np.sqrt((np.abs(z[n//10:])**2).mean()+1e-20); g=np.exp(depth*drift(n,sr,grain,seed+1)-depth*depth); return np.real(z*np.exp(2j*np.pi*np.cumsum(fc)/sr))*g*1.4142
def tyres(lateral_g,speed,sr,seed=40,parts=False):
    """Slick rental-kart tyres on concrete: rolling hiss and rumble with speed, scrub with lateral g, a soft wandering squeal above about 1.2 g."""
    v=np.asarray(speed,float); n=len(v); g=np.abs(np.broadcast_to(np.asarray(lateral_g,float),(n,))); a=1-np.exp(-1/(.05*sr)); G=S.lfilter([a],[1,a-1],g,zi=[g[0]*(1-a)])[0]; u=np.clip(v/13.,0,2)
    w=noise(n,seed,sr); w2=noise(n,seed+1,sr); road=1+.22*drift(n,sr,6.,seed+2)+.15*drift(n,sr,.8,seed+3)
    roll=(bp(w,45,210,sr,1)*2.3+bp(w,210,900,sr,1)*.95+bp(w2,900,3200,sr,1)*.30)*np.clip(road,.2,2.5)*u**1.6*.048
    sc=np.clip((G-.30)/.95,0,1.5)**2.2*np.clip(u,0,1.4)**.7; m=lambda k,x: 1+x*drift(n,sr,.8,seed+20+k)+x*.35*drift(n,sr,7.,seed+30+k)
    scrub=0.
    for k,(f,b,d,gr) in enumerate(((560,420,-6,9),(1080,460,-8,11),(1600,150,-3,12),(1770,170,-3,14),(2350,330,-8,15),(2680,260,-8.5,13),(3650,800,-10,18),(5250,1100,-17,20))): scrub=scrub+_band(n,sr,f*m(k,.045)*(1-.10*np.clip(G-1.,0,.6)),b,seed+50+3*k,gr,.38)*float(db(d))
    scrub=scrub*sc*.026
    lv=smooth((G-1.10)/.34)*np.clip(u,0,1.3)*np.clip(1+.55*drift(n,sr,3.2,seed+80),0,2.2); base=1590*(1-.07*np.clip(G-1.2,0,.5))*(1+.040*drift(n,sr,.9,seed+81)+.012*drift(n,sr,8.,seed+82))
    sq=(_band(n,sr,base,46,seed+90,16,.6)+.8*_band(n,sr,base*(1.085+.02*drift(n,sr,.6,seed+83)),60,seed+93,19,.7)+.30*_band(n,sr,base*2.03,120,seed+96,22,.7)+.14*_band(n,sr,base*3.05,200,seed+99,24,.7))*lv*.024
    y=roll+scrub+sq; return (y,dict(roll=roll,scrub=scrub,squeal=sq)) if parts else y
def joints(pos,amp,sr,n,seed=70):
    """a wheel dropping over a saw cut: tyre carcass thump, a short slap and the frame answering. pos in samples."""
    r=np.random.default_rng(seed); k=len(pos); a=np.zeros(n); b=np.zeros(n); _hits(n,np.asarray(pos,float),amp*np.exp(.25*r.normal(size=k)),a); _hits(n,np.asarray(pos,float)+.0012*sr,amp*np.exp(.35*r.normal(size=k)),b)
    th=_modes(bp(a,None,420,sr,1),sr,[58,92,148,235],[.085,.060,.045,.030],[1.,1.,.8,.55])*1.5; fr=_modes(b,sr,[325,540,910,1460,2300],[.045,.032,.022,.014,.008],[.6,.6,.45,.35,.2])*.16; e=S.lfilter([1.],[1,-np.exp(-1/(.0035*sr))],b); sl=bp(e*noise(n,seed+1,sr),500,3200,sr,1)*.16
    return th+fr+sl

# ------------------------------------------------------------------------------------------------ space
@njit(cache=True,fastmath=True)
def _delay(x,d,g,out):
    """moving fractional delay (samples), cubic; the change of delay is the Doppler shift"""
    n=len(x)
    for i in range(len(out)):
        p=i-d[i]; k=int(np.floor(p)); r=p-k
        if 1<=k<n-2: a,b,c,e=x[k-1],x[k],x[k+1],x[k+2]; out[i]+=g[i]*(b+.5*r*(c-a+r*(2*a-5*b+4*c-e+r*(3*(b-c)+e-a))))
def _air(d,sr):
    """air absorption over d metres (20 C, 50 % humidity), exaggerated 2.5 times: scattering and grass take their share too"""
    f=np.array([60,125,250,500,1000,2000,4000,8000,16000.]); a=np.array([.0001,.0004,.001,.0019,.005,.010,.027,.095,.29]); return minfir(f,-np.minimum(a*d*2.5,60),sr,2048)
def _walls(src,face,cam,fps):
    """image of the source in the nearest piece of wall: path length to the camera, image position"""
    from scipy.spatial import cKDTree
    p=src[:,:2]; D,i=cKDTree(face).query(p); q=face[i]-p; q=gaussian(q,7); im=src.copy(); im[:,:2]=p+2*q; return im,np.hypot(*q.T)
def gaussian(x,s):
    from scipy.ndimage import gaussian_filter1d
    return gaussian_filter1d(np.asarray(x,float),s,axis=0,mode='nearest')
def place(x,src,cam,R,fps,sr,n,pre=0,d_ref=3.7,law=.66,walls=(),wall_gain=.50,ground_gain=.27,diffuse=.10,seed=60,heading=None,width=1.):
    """mono source sound x (its sample 0 is `pre` samples before film time 0) at positions src (frames x 3) -> stereo at the camera, n samples"""
    src=np.asarray(src,float); m=pre+n; up=lambda q: np.r_[np.full(pre,1.)[:,None]*q[:1] if q.ndim>1 else np.full(pre,q[0]),curve(q,fps,sr,n)] if pre else curve(q,fps,sr,n)
    dst=lambda s_: np.linalg.norm(s_-cam,axis=1); D=dst(src); far=float(D.max()); Ds=up(D); grid=[0.]+[q for q in (18,40,70,110,170) if q<far*1.6 and far>14]; X=x[:m]; X=np.r_[X,np.zeros(m-len(X))]
    if heading is not None:                                                          # the outlet points backwards: duller and a little quieter from in front
        h=np.c_[np.cos(heading),np.sin(heading),np.zeros(len(heading))]; c=np.einsum('ij,ij->i',h,(src-cam)/D[:,None]); k=smooth((up(c)+.6)/1.4); X=X*(.62+.38*k)*1.; X=X*k+(1-k)*eq(X,[200,600,2000,6000],[0,-2,-6,-10],sr)
    def absorb(Q,dd):
        if len(grid)==1: return Q
        Y=[S.oaconvolve(Q,_air(q,sr))[:m] if q else Q for q in grid]; j=np.clip(np.searchsorted(grid,dd,side='right')-1,0,len(grid)-2); w=np.clip((dd-np.take(grid,j))/(np.take(grid,j+1)-np.take(grid,j)),0,1); Y=np.array(Y); i=np.arange(m); return Y[j,i]*(1-w)+Y[j+1,i]*w
    def pan(s_):
        q=np.einsum('nij,ni->nj',R,s_-cam); return np.sin(np.arctan2(q[:,0],np.maximum(np.abs(q[:,2]),.5)))
    L=np.zeros(m); Rr=np.zeros(m); Xa=absorb(X,Ds); gl=lambda dd: (d_ref/np.maximum(dd,1.))**law
    def add(Q,s_,g,pw):
        dd=up(dst(s_)); y=np.zeros(m); _delay(Q,dd/C0*sr,gl(dd)*g,y); a=np.pi/4*(1+np.clip(up(pan(s_))*pw*width,-1,1)); L[:]+=y*np.cos(a)*1.4142; Rr[:]+=y*np.sin(a)*1.4142
    one=np.ones(m); add(Xa,src,one,.8); gr=src.copy(); gr[:,2]*=-1; gr[:,2]-=.05; add(bp(Xa,None,1800,sr,1),gr,one*ground_gain,.8)
    for f in walls: im,w=_walls(src,f,cam,fps); ok=smooth((dst(im)-D-.1)/.8); refl=bp(bp(Xa,140,None,sr,1),None,2300,sr,1); add(refl,im,wall_gain*up(gaussian(np.clip(1.25-w/9.,.15,1.)*ok*smooth((9-w)/3.),5)),1.3)
    if diffuse:                                                                      # what comes back from everything else: decorrelated, short, falls slowly with distance
        t=np.arange(int(.55*sr))/sr; r=np.random.default_rng(seed)
        for o in (L,Rr): h=sum(bp(r.normal(size=len(t))*(1-np.exp(-t/.012))*np.exp(-t/ta),lo,hi,sr,1)*g for ta,lo,hi,g in ((.085,120,700,1.),(.060,700,2500,.8),(.030,2500,7000,.35))); h*=np.sqrt(SR/sr)/np.sqrt((h*h).sum()); q=np.zeros(m); _delay(S.oaconvolve(Xa,h)[:m],Ds/C0*sr,gl(Ds)**.6*diffuse,q); o+=q
    return np.stack([L,Rr],-1)[pre:]
# ------------------------------------------------------------------------------------------------ air, place, touches
def wind(v,sr,seed=80):
    """air past the microphone: soft, low, follows speed; the two sides are only partly alike"""
    n=len(v); u=np.clip(np.asarray(v,float)/13.,0,1.7); c=noise(n,seed,sr); out=[]
    for k in (1,2):
        w=.6*c+.8*noise(n,seed+k,sr); g=np.exp(.40*drift(n,sr,2.2,seed+10*k)+.25*drift(n,sr,9.,seed+10*k+1)); lo=bp(w,35,260,sr,1)*1.6*g; mi=bp(w,260,1300,sr,1)*.50*(.4+.6*u)*g**.7; hi=bp(w,1300,6500,sr,1)*.16*u*g**.5; out.append((lo+mi+hi)*u**2.1)
    return np.stack(out,-1)*.078
def ambience(n,sr,seed=90,birds=False):
    """evening air: wind moving through trees at different places, a far low hum; birds only when asked for"""
    out=np.zeros((n,2))
    for k in range(5):
        pn=np.pi/4*(1+np.linspace(-.9,.9,5)[k]); w=noise(n,seed+7*k,sr); g=np.exp(.75*drift(n,sr,.16+.05*k,seed+7*k+1)+.30*drift(n,sr,1.3,seed+7*k+2)); f=[420,650,900,1300,1900][k]; q=(bp(w,f*.5,f*2.4,sr,1)+.14*bp(w,2800,6500,sr,1)*g**.6)*g*.35; out+=q[:,None]*np.array([np.cos(pn),np.sin(pn)])
    lo=np.stack([bp(noise(n,seed+60+k,sr),60,240,sr,2) for k in (0,1)],-1); out=out*.021+lo*.011
    if birds: out+=bird(n,sr,seed+200)
    return out
def bird(n,sr,seed):
    """a blackbird-like singer 60 to 90 m away: fluted glides, a thin twitter at the end of each phrase, long gaps"""
    r=np.random.default_rng(seed); x=np.zeros(n+sr); t0=.35
    while t0<n/sr-2:
        t=t0; 
        for _ in range(r.integers(4,7)):
            d=r.uniform(.11,.26); m=int(d*sr); u=np.arange(m)/m; f0=r.uniform(1750,2650); f=f0*(1+r.uniform(-.13,.13)*np.sin(np.pi*u*r.uniform(.6,1.3))+r.uniform(-.09,.09)*u+.004*np.sin(2*np.pi*r.uniform(22,38)*u*d)); e=np.sin(np.pi*u)**.7*(1+.25*np.sin(2*np.pi*r.uniform(8,20)*u*d)); i=int(t*sr); ph=2*np.pi*np.cumsum(f)/sr; x[i:i+m]+=(np.sin(ph)+.06*np.sin(2*ph))*e*r.uniform(.5,1.); t+=d+r.uniform(.02,.09)
        for _ in range(r.integers(3,8)):
            d=r.uniform(.025,.06); m=int(d*sr); u=np.arange(m)/m; f=r.uniform(3600,5600)*(1+r.uniform(-.25,.25)*u); i=int(t*sr); x[i:i+m]+=np.sin(2*np.pi*np.cumsum(f)/sr)*np.sin(np.pi*u)**2*r.uniform(.1,.35); t+=d+r.uniform(.005,.03)
        t0=t+r.uniform(2.6,5.5)
    x=S.oaconvolve(x[:n],_air(75,sr))[:n]; q=np.arange(int(.7*sr))/sr; out=[]
    for g in (.55,.9): h=r.normal(size=len(q))*np.exp(-q/.11); h/=np.sqrt((h*h).sum()); out.append(g*x+.55*S.oaconvolve(x,h)[:n])
    return np.stack(out,-1)*.0045
def impact(n,sr,at,gain,seed=95):
    """soft low impact: a falling sine you feel, its octave so a phone still has something, and a breath of air"""
    y=np.zeros((n,2)); m=int(1.8*sr); t=np.arange(m)/sr; f=40+26*np.exp(-t/.07); ph=2*np.pi*np.cumsum(f)/sr; a=(1-np.exp(-t/.006)); b=np.sin(ph)*np.exp(-t/.34)*a+.32*np.sin(2*ph+.4)*np.exp(-t/.16)*a+.12*np.sin(4*ph+1.)*np.exp(-t/.07)*a
    for c in (0,1): w=noise(m,seed+c,sr); q=b+(bp(w,None,170,sr,2)*1.3*np.exp(-t/.07)+bp(w,220,1100,sr,1)*.055*np.exp(-t/.42)*(1-np.exp(-t/.05)))*a; q=q*np.cos(np.pi/2*np.clip((t-1.3)/.5,0,1))**2; i=int(round(at*sr)); j=min(m,n-i); y[max(i,0):i+j,c]+=q[max(-i,0):j]*gain
    return y
def tick(n,sr,times,gain,seed=97):
    """a small wooden tick with a soft edge (1.5 ms), so it reads as a mark and not as a fault in the sound"""
    m=int(.09*sr); u=np.arange(m)/sr; q=sum(g*np.sin(2*np.pi*f*u)*np.exp(-u/t) for f,t,g in ((1480,.0085,.8),(2390,.0060,1.),(3700,.0030,.35)))*np.sin(np.pi/2*np.clip(u/.0015,0,1))**2; q/=np.abs(q).max(); y=np.zeros((n,2))
    for t in times: i=int(round(t*sr)); k=min(m,n-i); y[i:i+k]+=q[:k,None]*gain
    return y
# ------------------------------------------------------------------------------------------------ mix
def loudness(x,sr):
    """integrated loudness, ITU-R BS.1770 (gated)"""
    def shelf(): 
        f0,G,Q=1681.974450955533,3.999843853973347,.7071752369554196; K=np.tan(np.pi*f0/sr); Vh=10**(G/20); Vb=Vh**.4996667741545416; a0=1+K/Q+K*K; return [(Vh+Vb*K/Q+K*K)/a0,2*(K*K-Vh)/a0,(Vh-Vb*K/Q+K*K)/a0],[1,2*(K*K-1)/a0,(1-K/Q+K*K)/a0]
    def high(): f0,Q=38.13547087602444,.5003270373238773; K=np.tan(np.pi*f0/sr); a0=1+K/Q+K*K; return [1,-2,1],[1,2*(K*K-1)/a0,(1-K/Q+K*K)/a0]
    y=x
    for b,a in (shelf(),high()): y=S.lfilter(b,a,y,axis=0)
    w=int(.4*sr); h=int(.1*sr); c=np.cumsum(np.r_[0,(y*y).sum(1)]); z=np.array([(c[i+w]-c[i])/w for i in range(0,len(y)-w,h)]); L=-.691+10*np.log10(z+1e-15); k=L>-70; k&=L>-.691+10*np.log10(z[k].mean())-10; return -.691+10*np.log10(z[k].mean())
@njit(cache=True)
def _comp(e,sr,thr,ratio,att,rel):
    """slow level control on the power envelope, soft knee, returns gain"""
    g=np.ones(len(e)); s=0.; ka=1-np.exp(-1/(att*sr)); kr=1-np.exp(-1/(rel*sr)); p=0.; k2=1-np.exp(-1/(.030*sr))
    for i in range(len(e)):
        p+=k2*(e[i]-p); l=10*np.log10(p+1e-12)-thr; o=0. if l<-4 else (l if l>4 else (l+4)**2/16.); t=-o*(1-1/ratio); s+=(ka if t<s else kr)*(t-s); g[i]=10**(s/20)
    return g
def limiter(x,sr,ceil=-1.5,look=.004):
    """look-ahead true-peak limiter, returns gain"""
    from scipy.ndimage import minimum_filter1d
    pk=np.zeros(len(x)); 
    for c in range(x.shape[1]): u=S.resample_poly(x[:,c],4,1); pk=np.maximum(pk,np.abs(u[:len(x)*4]).reshape(-1,4).max(1))
    g=np.minimum(1.,float(db(ceil))/np.maximum(pk,1e-9)); w=int(look*sr)|1; g=minimum_filter1d(g,2*w+1); h=np.hanning(2*w+3)[1:-1]; return S.fftconvolve(np.pad(g,w,'edge'),h/h.sum(),'valid')
def write24(fn,x,sr,seed=0):
    import wave
    q=np.random.default_rng(seed); d=(q.random(x.shape)-q.random(x.shape)); y=np.clip(np.round(x*8388607+d),-8388608,8388607).astype('<i4'); b=y.reshape(-1,1).view(np.uint8).reshape(-1,4)[:,:3].tobytes()
    with wave.open(fn,'wb') as f: f.setnchannels(x.shape[1]); f.setsampwidth(3); f.setframerate(sr); f.writeframes(b)
def joint_times(d,fps):
    """when each wheel crosses each saw cut. Uses the same cuts the picture draws (snd/geo.npz); without that file, cuts along the lap with the same spread."""
    t=d['t']-d['t'][0]; yw=d['yaw']; h=np.c_[np.cos(yw),np.sin(yw)]; nl=np.c_[-np.sin(yw),np.cos(yw)]; K=np.c_[d['x'],d['y']]; out=[]; fn=B+'snd/geo.npz'; geo=np.load(fn) if os.path.exists(fn) else None
    for ax,(lo,g) in enumerate(((.53,.8),(-.52,1.05))):
        for sd in (.50,-.50):
            w=K+h*lo+nl*sd
            if geo is not None:
                from scipy.spatial import cKDTree
                c=geo['centre']; sc=geo['sc']; _,i=cKDTree(c).query(w); tg=np.roll(c,-1,0)-np.roll(c,1,0); tg/=np.hypot(*tg.T)[:,None]; e=w-c[i]; st=sc[i]+(e*tg[i]).sum(1); jn=(e*geo['nr'][i]).sum(1); u=np.unwrap((st+float(geo['skew'])*jn)*2*np.pi/sc[-1])*sc[-1]/2/np.pi; J=geo['joint'][:-1]; per=sc[-1]
            else: r=np.random.default_rng(55); L=float(np.interp(d['LAP'],d['t'],d['s'])-np.interp(0,d['t'],d['s'])); J=np.cumsum(r.uniform(4.6,10.5,400)); J=J[J<L-4]; per=L; u=d['s']+lo+.2*sd
            u=np.maximum.accumulate(gaussian(u,1.5)); a=np.random.default_rng(56).uniform(.45,1.25,len(J))
            for k in range(int(np.floor(u[0]/per)),int(np.ceil(u[-1]/per))+1):
                q=J+k*per; m=(q>u[0])&(q<u[-1]); out+=[(float(np.interp(z,u+np.arange(len(u))*1e-9,t)),b*g,sd) for z,b in zip(q[m],a[m])]
    return np.array(sorted(out))
GAIN=dict(engine=1.,tyres=1.,wind=1.,ambience=1.,effects=1.)
def build(data=B+'lapfilm.npz',out=B+'sound_lap.wav',touches=True,birds=False,sr=SR,stems=B+'snd/stems/',lufs=-16.,fps=30,gain=GAIN,view=None,log=print):
    import time
    T0=time.time(); d=dict(np.load(data)); N=len(d['t']); n=int(round(N*sr/fps)); pre=int(.8*sr); m=n+pre; t0=float(d['t'][0]); ext=lambda q: np.r_[np.full(pre,q[0]),curve(q,fps,sr,n)]
    v=np.maximum(ext(d['v']),0); thr=np.clip(ext(d['thr']),0,1); ay=ext(d['ay']); brk=np.clip(ext(d['brk']),0,1); cam=np.asarray(d['C'],float); R=np.asarray(d['R'],float); yw=d['yaw']; h=np.c_[np.cos(yw),np.sin(yw)]; K=np.c_[d['x'],d['y']]; at=lambda lo,z: np.c_[K+h*lo,np.full(N,z)]
    fn=B+'snd/geo.npz'; geo=np.load(fn) if os.path.exists(fn) else None; walls=(geo['faceL'],geo['faceR']) if geo is not None else ()
    close=float(np.median(np.linalg.norm(np.c_[K,np.full(N,.4)]-cam,axis=1))); view=view or ('seat' if close<1.8 else 'chase'); windy=1. if view=='chase' else 2.2
    eng=engine(rpm_from_speed(v),thr,sr,view=view); eng*=.16/np.sqrt((eng[pre:]**2).mean()); log('engine',round(time.time()-T0,1))
    P={}; P['engine']=place(eng,at(-.75,.28),cam,R,fps,sr,n,pre,walls=walls,heading=yw)
    ty,tp=tyres(np.hypot(ay,.45*brk),v,sr,parts=True); jt=joint_times(d,fps); jx=joints(jt[:,0]*sr+pre,jt[:,1]*np.interp(jt[:,0],np.arange(N)/fps,d['v'])/13.*.46,sr,m); P['tyres']=place((ty+jx)*1.,at(-.45,.12),cam,R,fps,sr,n,pre,walls=walls,wall_gain=.35,ground_gain=0.,diffuse=.08,width=1.2); log('tyres',round(time.time()-T0,1),len(jt),'wheel crossings')
    vc=np.linalg.norm(np.gradient(gaussian(cam,3),axis=0)*fps,axis=1); near=smooth((22-np.linalg.norm(np.c_[K,np.full(N,.4)]-cam,axis=1))/16); P['wind']=wind(curve(gaussian(np.minimum(vc,1.1*d['v'].max())*(.5+.5*near),9),fps,sr,n),sr)*windy; P['ambience']=ambience(n,sr,birds=birds)*(1.5-.8*curve(near,fps,sr,n))[:,None]
    fx=np.zeros((n,2)); LAP=float(d['LAP']) if 'LAP' in d else None; lift=[k for k in range(1,N) if d['thr'][k]<.95<=d['thr'][k-1]]        # same rule as the captions and the marks on the track
    if touches:
        for q in [0.]+([LAP] if LAP else []):
            if t0<=q<t0+N/fps: fx+=impact(n,sr,q-t0,.20)
        lt=[k/fps for k in lift if 0<=d['t'][k]<(LAP or 1e9)]; loc=S.sosfilt(S.butter(2,[1300,4200],'band',fs=sr,output='sos'),sum(P[k]*gain[k] for k in P).mean(1)); w=int(.15*sr)
        for q in lt: i=int(q*sr); fx+=tick(n,sr,[q],4.2*np.sqrt((loc[max(i-w,0):i+w]**2).mean()))                # just clear of the engine at that moment
        log('ticks at',np.round(np.array(lt)+t0,2))
    P['effects']=fx; P={k:q*gain[k] for k,q in P.items()}; log('layers',round(time.time()-T0,1),{k:round(float(loudness(q,sr)),1) if np.abs(q).max()>1e-6 else None for k,q in P.items()})
    hp=S.butter(2,27,'high',fs=sr,output='sos'); P={k:S.sosfilt(hp,q,axis=0) for k,q in P.items()}; f=np.ones(n); a,b=int(.12*sr),int(.70*sr); f[:a]=np.sin(np.pi/2*np.arange(a)/a)**2; f[-b:]=np.cos(np.pi/2*np.arange(b)/(b-1))**2
    x=sum(P.values())*f[:,None]; pw=(bp(x[:,0],110,None,sr,1)**2+bp(x[:,1],110,None,sr,1)**2)/2; g=_comp(pw,sr,10*np.log10(np.percentile(S.lfilter([1/4800.],[1,-(1-1/4800.)],pw)[::480],75))-1.5,1.4,.025,.45); G=f*g
    dry=sum(P.values()); G=f*g; G=G*float(db(lufs-loudness(dry*G[:,None],sr)))
    for _ in range(2): l=limiter(dry*G[:,None],sr); e=lufs-loudness(dry*(G*l)[:,None],sr); G=G*float(db(e))      # make up what the limiter takes
    l=limiter(dry*G[:,None],sr); G=G*l; mix=dry*G[:,None]; log('limiter at most',round(-20*np.log10(l.min()),1),'dB, active',round(100*np.mean(l<.98),1),'% of the time; loudness',round(float(loudness(mix,sr)),2),'sample peak',round(20*np.log10(np.abs(mix).max()),2)); write24(out,mix,sr)
    if stems:
        os.makedirs(stems,exist_ok=True)
        for k,q in P.items(): write24(stems+k+'.wav',q*G[:,None],sr,1)
    log('done',round(time.time()-T0,1),'s'); return mix,P,G
if __name__=='__main__':
    import argparse
    A=argparse.ArgumentParser(); A.add_argument('--no-touches',action='store_true'); A.add_argument('--birds',action='store_true'); A.add_argument('--out',default=B+'sound_lap.wav'); A.add_argument('--data',default=B+'lapfilm.npz'); A.add_argument('--lufs',type=float,default=-16.); A.add_argument('--no-stems',action='store_true'); A.add_argument('--stems',default=B+'snd/stems/'); A.add_argument('--view',default=None); A=A.parse_args()
    build(A.data,A.out,not A.no_touches,A.birds,lufs=A.lufs,stems=None if A.no_stems else A.stems,view=A.view)
