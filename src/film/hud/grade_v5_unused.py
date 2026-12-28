"""Finishing: log frames from the render machines -> graded, composited 1080p film frames.
grade(rgb_linear, line_rgb, line_a, frame, ...) -> uint8 sRGB image"""
import sys,os,numpy as np,cv2,subprocess,PyOpenColorIO as OC; from codec import dec
B='/work/'; cv2.setNumThreads(2)
C=OC.Config.CreateFromFile(B+'venv_bpy/lib/python3.13/site-packages/bpy/5.3/datafiles/colormanagement/config.ocio')
def agx(look='AgX - Medium High Contrast'):
    p=OC.LegacyViewingPipeline(); p.setDisplayViewTransform(OC.DisplayViewTransform(src='Linear Rec.709',display='sRGB',view='AgX')); p.setLooksOverrideEnabled(True); p.setLooksOverride(look); return p.getProcessor(C).getDefaultCPUProcessor()
VT=agx(); LUM=np.array([.2126,.7152,.0722],np.float32)
def view(x): y=np.ascontiguousarray(x.astype(np.float32)).copy(); VT.applyRGB(y); return y
def bloom(x,k=.055,warm=(1.05,1.,.93)):
    """energy-conserving glare: a pyramid of blurs, wide tails, weighted towards highlights"""
    h,w=x.shape[:2]; y=np.minimum(x,18.); acc=np.zeros_like(x); cur=y; tot=0
    for i,wt in enumerate((.20,.24,.22,.18,.10,.06)):
        cur=cv2.resize(cur,(max(2,cur.shape[1]//2),max(2,cur.shape[0]//2)),interpolation=cv2.INTER_AREA); b=cv2.GaussianBlur(cur,(0,0),1.6); acc+=wt*cv2.resize(b,(w,h),interpolation=cv2.INTER_LINEAR if i<2 else cv2.INTER_CUBIC); tot+=wt
    return x*(1-k)+acc*(k/tot)*np.array(warm,np.float32)
_g={}
SHADE=0.      # how much of the blue is taken out of the shade (0 = none, .38 = a good third); signs and the painted line are left alone
LIT=1.15; TOE=.75      # LIT: how bright the painted line may get in glare (2.2 washed it out against the sun); TOE: opens the darkest tones a little
def vign(h,w,s=.16):
    if ('v',h,w) not in _g: Y,X=np.mgrid[0:h,0:w].astype(np.float32); r=np.hypot((X-w/2)/(w/2),(Y-h/2)/(h/2)*.75); _g['v',h,w]=(1-s*np.clip(r-.35,0,None)**2*1.6)[...,None].astype(np.float32)
    return _g['v',h,w]
def grain(h,w,f,s=.012):
    if 'gr' not in _g: rng=np.random.default_rng(5); n=rng.normal(size=(8,1200,2048)).astype(np.float32); _g['gr']=np.stack([(lambda q:q/q.std())(cv2.GaussianBlur(a,(0,0),.62)) for a in n])
    r=np.random.default_rng(1000+f); a=_g['gr'][r.integers(8)]; y,x=r.integers(0,1200-h+1),r.integers(0,2048-w+1); q=a[y:y+h,x:x+w]; q=q[:,::-1] if r.random()<.5 else q; return (q*s)[...,None]
def ribbon(x,ln,al,op=.86,em=.55,top=LIT):
    """painted on the concrete: keeps its texture and shadows, but stays readable in shade"""
    if ln is None: return x
    a=np.clip(al,0,1); a=cv2.GaussianBlur(a,(0,0),.6)[...,None]*op; col=ln/np.maximum(al,1e-3)[...,None] if False else ln
    Y=(x@LUM)[...,None]; hot=np.clip((cv2.GaussianBlur(Y[...,0],(0,0),6)[...,None]-.6)/.9,0,1) if top<2 else 0.; col=ln/np.maximum(al,1e-3)[...,None] if False else ln; q=np.clip(al,0,1)[...,None]
    if top<2: a=np.minimum(a*(1+.5*hot),.97)      # against the sun the paint gets denser and darker, otherwise nobody sees it
    lit=np.clip(Y/.42,.0,top)*(1-.55*hot); return x*(1-a)+a*col*(em+(1.35-em)*lit)*(1-.35*hot)
def grade(rgb,ln=None,al=None,f=0,ev=-.22,wb=(1.04,1.,.945),bl=.055,sat=.99,gr=.0095,vg=.16,sharp=.35,rib=True,con=.43,bp=.016,sat2=.98,yg=.20,toe=None):
    x=rgb.astype(np.float32); 
    if rib and ln is not None: x=ribbon(x,ln,al)
    x=x*(np.array(wb,np.float32)*2.**ev); x=bloom(x,bl)*vign(*x.shape[:2],vg); y=view(x); L=(y@LUM)[...,None]
    y=L+(y-L)*sat; sh=np.clip(1-L*2.2,0,1); hi=np.clip((L-.45)*1.8,0,1); y=y+sh*np.array([-.006,.000,.010],np.float32)+hi*np.array([.012,.004,-.012],np.float32)
    y=np.clip((y-bp)/(1-bp),0,1); y=y+(y*y*(3-2*y)-y)*con; L=(y@LUM)[...,None]; y=L+(y-L)*sat2; tk=TOE if toe is None else toe
    if tk: y=y*(1+tk*np.exp(-np.clip(L,0,1)/.055))
    if yg: h=cv2.cvtColor(np.clip(y,0,1).astype(np.float32),cv2.COLOR_RGB2HSV); h[...,1]*=1-yg*np.clip(1-np.abs(h[...,0]-75)/55,0,1); y=cv2.cvtColor(h,cv2.COLOR_HSV2RGB)
    if SHADE:      # shade under a clear sky is blue, but a camera shows it much less than this
        h=cv2.cvtColor(np.clip(y,0,1).astype(np.float32),cv2.COLOR_RGB2HSV); st=lambda v,a,b: (lambda t:t*t*(3-2*t))(np.clip((v-a)/(b-a),0,1)); w=np.clip(1-np.abs(h[...,0]-210)/48,0,1); w=w*w*(3-2*w)*(1-st((y@LUM),.30,.56))*(1-st(h[...,1],.70,.84)); h[...,1]*=1-SHADE*w; h[...,2]*=1+.10*SHADE*w; y=cv2.cvtColor(h,cv2.COLOR_HSV2RGB)
    if sharp: y=y+sharp*(y-cv2.GaussianBlur(y,(0,0),1.05))
    if gr: y=y+grain(*y.shape[:2],f,gr)*(1.15-.75*L)
    return (np.clip(y,0,1)*255+.5).astype(np.uint8)
def unyuv(q):
    """the encoder (ffmpeg 6) stores RGB as limited-range BT.601 whatever the tags say (measured with a colour chart): undo exactly that"""
    y=(q[0].astype(np.float32)-64)/876; u=(q[1].astype(np.float32)-512)/896; v=(q[2].astype(np.float32)-512)/896; return np.clip(np.stack([y+1.402*v,y-.344136*u-.714136*v,y+1.772*u],-1),0,1)
def read(prefix,w,h):
    """yield (rgb_linear, line_rgb, line_a) for every frame of a chunk"""
    def op(n,hh): return subprocess.Popen(['ffmpeg','-v','error','-i',n,'-f','rawvideo','-pix_fmt','yuv444p10le','-'],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,bufsize=w*hh*6)
    pb=op(prefix+'_b.mkv',h); pl=op(prefix+'_l.mkv',h*2) if os.path.exists(prefix+'_l.mkv') else None
    def fr(p,hh): d=p.stdout.read(w*hh*6); return None if len(d)<w*hh*6 else unyuv(np.frombuffer(d,'<u2').reshape(3,hh,w))
    try:
        while True:
            b=fr(pb,h)
            if b is None: break
            q=fr(pl,h*2) if pl else None; yield (dec(b).astype(np.float32),*( (q[:h]**2,q[h:,:,1]) if q is not None else (None,None)))
    finally:      # a reader that is no longer needed holds 0.7 GB
        for p in (pb,pl):
            if p is not None:
                if p.poll() is None: p.kill()
                p.stdout.close(); p.wait()
if __name__=='__main__':
    p,w,h,f0,out=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]),sys.argv[5]; k=dict((lambda a:(a[0],float(a[1])))(q.split('=')) for q in sys.argv[6:]); os.makedirs(out,exist_ok=True)
    for i,(b,l,a) in enumerate(read(p,w,h)): cv2.imwrite(f'{out}/{f0+i:05d}.png',grade(b,l,a,f0+i,**k)[...,::-1])
