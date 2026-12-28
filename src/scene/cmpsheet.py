import cv2,numpy as np,sys; B='/work/'; ts=[float(t) for t in sys.argv[1].split(',')]; W=int(sys.argv[3]) if len(sys.argv)>3 else 640; out=[]
for t in ts:
    r=cv2.imread(f'{B}scene/refs/real/lap/t{t:05.1f}.jpg'); g=cv2.imread(f'{B}work/cmp/{t:05.1f}.png')
    if r is None or g is None: print('missing',t,r is None,g is None); continue
    h,w=r.shape[:2]; r=r[int(h*.02):int(h*.84)]; r=cv2.resize(r,(W,int(r.shape[0]*W/w)),interpolation=cv2.INTER_AREA); g=cv2.resize(g,(W,int(g.shape[0]*W/g.shape[1])),interpolation=cv2.INTER_AREA); cv2.putText(r,f't{t}',(6,20),0,.6,(0,255,255),2); out.append(np.vstack([r,g]))
n=int(sys.argv[4]) if len(sys.argv)>4 else 3; H=min(o.shape[0] for o in out); out=[o[:H] for o in out]
while len(out)%n: out.append(np.zeros_like(out[0]))
cv2.imwrite(B+'work/'+sys.argv[2],np.vstack([np.hstack(out[i:i+n]) for i in range(0,len(out),n)]),[1,90])
