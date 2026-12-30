"""light under the orange sails: work/gl_amb.npy -> tex/amb.avif (OUT). usage: sail_light.py OUT.avif
The bake gave the light that comes through the orange cloth almost no green; with the blue of the sky the floor of the pits was purple (0.10.3 and before).
Here the colour of the floor (light x uFiG of the ground program x concrete) goes on a line from the blue grey of open shade over grey to a slightly warm grey, the further the more red the bake had. Red stays as baked, green and blue follow. Only under the two sails; everywhere else every value stays as it was baked"""
import sys,numpy as np; from PIL import Image
G='/work/game/'; a=np.load(G+'work/gl_amb.npy').astype(np.float32); X0,X1,Y0,Y1=-90,102,-104,104; H,W=a.shape[:2]
yy,xx=np.mgrid[0:H,0:W]; X=X0+(xx+.5)/W*(X1-X0); Y=Y1-(yy+.5)/H*(Y1-Y0); box=lambda x0,x1,y0,y1,s:np.clip(np.minimum(np.minimum(X-x0,x1-X),np.minimum(Y-y0,y1-Y))/s,0,1)
m=np.maximum(box(-62,-47.5,47,63,1.2),box(-74,-54,72,91,1.5)); K=np.array([1.426*.36,1.134*.331,1.*.294],np.float32)      # light x K = what the eye gets from the concrete
R,Gr,B=[a[...,i]*K[i] for i in range(3)]; t=R/np.maximum(Gr,1e-4); p=np.clip((t-.80)/.48,0,1); w=m*np.clip(p/.2,0,1)
g1=R/(.75+.40*p); b1=g1*(1.317-.349*p**.85); o=a.copy(); o[...,1]+=w*(g1/K[1]-a[...,1]); o[...,2]+=w*(b1/K[2]-a[...,2])
Image.fromarray((np.sqrt(np.clip(o/1.5,0,1))*255).round().astype(np.uint8)).save(sys.argv[1],quality=74,subsampling='4:4:4',speed=5,max_threads=3)
pur=lambda q:np.minimum(q[...,0]*K[0],q[...,2]*K[2])/np.maximum(q[...,1]*K[1],1e-4); s=(m>0)&(a[...,1]>.05)
for n,q in (('before',a),('after',o)): v=pur(q)[s]; print(n,'red and blue both above green by more than 5 %%: %d points, 15 %%: %d, most %.2f'%((v>1.05).sum(),(v>1.15).sum(),v.max()))
print('changed',int((np.abs(o-a).max(2)>.002).sum()),'of',H*W,'points, brightness there x %.3f'%((o[s]*K).sum()/(a[s]*K).sum()))
