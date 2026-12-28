"""New opening for a finished mix: light wind and the distant engine are clearly there from the first picture and rise evenly over the whole dive.
Built from the stems of that mix (engine, tyres, ambience as they are, only louder; a new bed of light wind). From --end seconds on every sample stays exactly the old one.
python sound_open.py in.wav stems/ out.wav [--first -27] [--dive 132] [--end 5.6] [--wind -36] [--tyre .45]"""
import sys, argparse, numpy as np, scipy.io.wavfile as w; B='/work/film/'; sys.path.insert(0,B); import sound as Z
A=argparse.ArgumentParser(); A.add_argument('inp'); A.add_argument('stems'); A.add_argument('out'); A.add_argument('--first',type=float,default=-27.); A.add_argument('--dive',type=float,default=132); A.add_argument('--end',type=float,default=5.6); A.add_argument('--fps',type=float,default=30); A.add_argument('--wind',type=float,default=-36.); A.add_argument('--top',type=float,default=None); A.add_argument('--tyre',type=float,default=.45); A=A.parse_args()
sr,raw=w.read(A.inp); assert raw.dtype==np.int32 and sr==48000; old=raw.astype(float)/2**31; n=int(A.end*sr); t=np.arange(n)/sr; P={k:w.read(A.stems+'/%s.wav'%k)[1][:n+sr].astype(float)/2**31 for k in ('engine','tyres','wind','ambience','effects')}
assert np.abs(sum(P.values())[:n]-old[:n]).max()<1e-5,'the stems do not belong to this mix'
dB=lambda q: 10*np.log10(q+1e-16); lin=lambda q: 10**(q/20)
def sm(p,s=.16):                                                       # smooth power, .16 s Gaussian, on a 100 Hz grid
    h=sr//100; q=p[:len(p)//h*h].reshape(-1,h).mean(1); r=int(4*s*100); k=np.exp(-.5*(np.arange(-r,r+1)/(s*100))**2); q=np.convolve(np.pad(q,r,'reflect'),k/k.sum(),'valid'); return np.interp(np.arange(len(p))/h-.5,np.arange(len(q)),q)
def sg(x,s): h=sr//100; q=x[::h]; r=int(4*s*100); k=np.exp(-.5*(np.arange(-r,r+1)/(s*100))**2); return np.interp(np.arange(len(x))/h,np.arange(len(q)),np.convolve(np.pad(q,r,'edge'),k/k.sum(),'valid'))
ss=lambda x: (lambda u:u*u*(3-2*u))(np.clip(x,0,1)); pw=lambda x: (x[:n]**2).mean(1)
f0=np.ones(n); a=int(.12*sr); f0[:a]=np.sin(np.pi/2*np.arange(a)/a)**2; f1=np.ones(n); b=int(.03*sr); f1[:b]=np.sin(np.pi/2*np.arange(b)/b)**2; fade=np.where(f0>1e-9,f1/np.maximum(f0,1e-9),(a/b)**2); fade[0]=(a/b)**2      # the old mix fades in over .12 s, the new one over .03 s
eng,ty=(P[k][:n]*fade[:,None] for k in ('engine','tyres')); amb=P['ambience'][:n]*fade[:,None]; rest=(P['wind']+P['effects'])[:n]*fade[:,None]
T=A.dive/A.fps+.5; top=A.top if A.top is not None else dB(pw(old)[int((T-.1)*sr):int((T+.5)*sr)].mean()); goal=A.first+(top-A.first)*np.clip(t/T,0,1)                    # straight line in dB from the first picture until the kart is there
back=1-ss((t-(T-.35))/(A.end-.15-T+.35))                                                                        # 1 during the dive, 0 before --end: from there on nothing is touched
wv=Z.wind(np.full(n,8.5)+1.2*np.sin(2*np.pi*t/3.7+.6),sr,seed=180); wv*=lin(A.wind)/np.sqrt((wv**2).mean()); wv*=(f1*(1-.55*ss(t/T))*back)[:,None]              # light wind at the camera, steps back while the kart comes closer
ga=lin(10*(1-ss(t/(.6*T)))*back); fix=pw(wv)+pw(amb*ga[:,None])+pw(rest); ge=np.zeros(n)
for _ in range(6): need=np.maximum(lin(goal)**2-sm(fix+pw(ty*lin(A.tyre*ge)[:,None])),.25*lin(goal)**2); ge=sg(np.clip(dB(need/(sm(pw(eng))+1e-16)),0,20),.12)*back      # the engine carries the rise; the tyres get less than half of it (dB), so they stay as far below or above it as in the lap
kart=eng*lin(ge)[:,None]+ty*lin(A.tyre*ge)[:,None]; x=kart+amb*ga[:,None]+rest+wv
LV=np.zeros(n)
for _ in range(3): lv=sg(np.clip(goal-dB(sm(pw(x),.12)),-3,4),.10)*back; x*=lin(lv)[:,None]; LV+=lv                      # what is left of the bumps
h_=sr//2; row=lambda q: ' '.join('%5.1f'%dB(((q*lin(LV)[:,None])[i*h_:(i+1)*h_]**2).mean()) for i in range(11)); print('s, half seconds      ',' '.join('%5.1f'%(i*.5) for i in range(11))); print('engine          dBFS ',row(eng*lin(ge)[:,None])); print('tyres                ',row(ty*lin(A.tyre*ge)[:,None])); print('light wind           ',row(wv)); print('trees, surroundings  ',row(amb*ga[:,None]))
k=int((A.end-.1)*sr); assert np.abs(x[k:]-old[k:n]).max()<2e-6,np.abs(x[k:]-old[k:n]).max(); q=np.random.default_rng(3); d=q.random((k,2))-q.random((k,2)); new=raw.copy(); new[:k]=(np.clip(np.round(x[:k]*8388607+d),-8388608,8388607).astype(np.int64)*256).astype(np.int32)
import wave
y=(new>>8).astype('<i4').reshape(-1,1).view(np.uint8).reshape(-1,4)[:,:3].tobytes()
with wave.open(A.out,'wb') as f: f.setnchannels(2); f.setsampwidth(3); f.setframerate(sr); f.writeframes(y)
_,c=w.read(A.out); print('same samples from %.2f s on:'%(k/sr),bool((c[k:]==raw[k:]).all()),'| length',len(c)/sr,'s | top %.1f dB, gain of the engine at 0, 1, 2, 2.75, 3.5, 4.4 s:'%top,' '.join('%.1f'%ge[int(v*sr)] for v in (0,1,2,2.75,3.5,4.4)))
