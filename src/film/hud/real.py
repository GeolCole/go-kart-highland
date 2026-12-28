"""Overlay on the real film frames. real.py out.jpg scale cols view:frame:background[:x0,y0,x1,y1] ...   background = a frame in hud/real/ or a path"""
import sys; sys.path.insert(0,'/work/film'); import hud as H,numpy as np,cv2,os
F_='/work/film/'
def rb(n): p=n if n[:1]=='/' else F_+(n if '/' in n else f'hud/real/{int(n):05d}.png'); im=cv2.imread(p); return im if im.shape[1]==1920 else cv2.resize(im,(1920,1080),interpolation=cv2.INTER_CUBIC)
def comp(b,o): a=o[:,:,3:4].astype(np.float32)/255; return (b*(1-a)+o[:,:,2::-1]*a+.5).astype(np.uint8)
if __name__=='__main__':
    o,sc,nc=sys.argv[1],float(sys.argv[2]),int(sys.argv[3]); T_=[]
    for q in sys.argv[4:]:
        p=q.split(':'); im=comp(rb(p[2]),H.draw(int(p[1]),view=p[0]))
        if len(p)>3: x0,y0,x1,y1=map(int,p[3].split(',')); im=im[y0:y1,x0:x1]
        T_.append(cv2.copyMakeBorder(cv2.resize(im,None,fx=sc,fy=sc,interpolation=cv2.INTER_AREA) if sc!=1 else im,2,2,2,2,cv2.BORDER_CONSTANT,value=(40,40,40)))
    while len(T_)%nc: T_.append(np.zeros_like(T_[0]))
    cv2.imwrite(o,np.vstack([np.hstack(T_[k:k+nc]) for k in range(0,len(T_),nc)]),[1,93])
