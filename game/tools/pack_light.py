"""work/gl_sun.npy, gl_amb.npy -> tex/sun.avif, tex/amb.avif and light.bin (light thrown back by the ground, openness to the sky)"""
import sys,os,pickle,numpy as np,cv2; from PIL import Image; Image.MAX_IMAGE_PIXELS=None; B='/work/'; sys.path.insert(0,B+'game/tools'); from gpk import Pack
O=B+'game/work/'; A=B+'game/gdev/assets/'; want=sys.argv[1:] or ['sun','amb','bnc']
if 'sun' in want:
    s=np.load(O+'gl_sun.npy'); b=cv2.GaussianBlur(s.astype(np.float32),(0,0),1.1); m=cv2.blur(((s>8)&(s<247)).astype(np.float32),(5,5))>.12; Image.fromarray(np.where(m,b,s).round().astype(np.uint8)).save(A+'tex/sun.avif',quality=50,subsampling='4:0:0',speed=6,max_threads=3); print('sun',os.path.getsize(A+'tex/sun.avif')/1e6)
a=np.load(O+'gl_amb.npy').astype(np.float32); K=1.5
if 'amb' in want: Image.fromarray((np.sqrt(np.clip(a/K,0,1))*255).round().astype(np.uint8)).save(A+'tex/amb.avif',quality=74,subsampling='4:4:4',speed=5,max_threads=3); print('amb',os.path.getsize(A+'tex/amb.avif')/1e6)
if 'bnc' in want:
    X0,X1,Y0,Y1=-90,102,-104,104; W,H=480,520; k=4; ww,hh=W*k,H*k; px=lambda x,y:np.c_[(np.asarray(x)-X0)/(X1-X0)*ww,(Y1-np.asarray(y))/(Y1-Y0)*hh]
    g=cv2.imread(B+'scene/near/tex/ground.png')[...,::-1]; gh,gw=g.shape[:2]; yy,xx=np.mgrid[0:hh,0:ww]; X=X0+(xx+.5)/ww*(X1-X0); Y=Y1-(yy+.5)/hh*(Y1-Y0); alb=cv2.remap(g,((X+125)/300*gw).astype(np.float32),((1-(Y+118)/243)*gh).astype(np.float32),cv2.INTER_AREA,borderMode=cv2.BORDER_REPLICATE); alb=(alb/255.)**2.2
    P=pickle.load(open(B+'scene/near/poly_conc.pkl','rb')); m=np.zeros((hh,ww),np.uint8)
    n=0
    for v,t in P:
        v=px(v[:,0],v[:,1]); 
        for k in np.asarray(t): cv2.fillConvexPoly(m,(v[k]*16).round().astype(np.int32),1,shift=4); n+=1
    print('concrete pieces',n,'area',m.mean()); alb=np.where(m[...,None]>0,np.array([.375,.33,.265]),alb)
    s=np.load(O+'gl_sun.npy').astype(np.float32)/255.; S=cv2.remap(cv2.resize(s,(s.shape[1]//5,s.shape[0]//5),interpolation=cv2.INTER_AREA),((X+57)/133*(s.shape[1]//5)-.5).astype(np.float32),((80-Y)/166*(s.shape[0]//5)-.5).astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT,borderValue=.85); am=cv2.resize(a,(ww,hh),interpolation=cv2.INTER_AREA)
    L=alb*(np.array([6.8485,5.2243,3.1669])*.2924*S[...,None]+am); op=np.clip(am[...,1]/.436,0,1.1)
    # what a point half a metre up sees of the ground: wide soft footprint
    bl=lambda q,r:cv2.GaussianBlur(q.astype(np.float32),(0,0),r*ww/(X1-X0)); L=.6*bl(L,.45)+.4*bl(L,1.6); o=np.maximum(bl(op,.35),bl(op,1.2)); L=cv2.resize(L,(W,H),interpolation=cv2.INTER_AREA); o=np.clip(cv2.resize(o,(W,H),interpolation=cv2.INTER_AREA),0,1); print('ground light',np.percentile(L.reshape(-1,3),[5,50,95],axis=0).round(2).tolist(),'open',np.percentile(o,[5,50,95]).round(2))
    pk=Pack(w=W,h=H,k=2.5); pk.add('bnc',np.c_[(np.sqrt(np.clip(L/2.5,0,1))*255).round().reshape(-1,3),(o*255).round().ravel()].astype(np.uint8)); pk.save(A+'light.bin'); cv2.imwrite(O+'out/bnc.jpg',(np.clip(L/1.6,0,1)**.4545*255)[...,::-1])
