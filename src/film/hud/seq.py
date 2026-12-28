"""Contact sheet of consecutive overlay frames on one real picture. seq.py out.jpg scale cols x0,y0,x1,y1 view background first last step [elements]"""
import sys; sys.path.insert(0,'/work/film/hud'); from real import *
o,sc,nc=sys.argv[1],float(sys.argv[2]),int(sys.argv[3]); x0,y0,x1,y1=map(int,sys.argv[4].split(',')); v,b=sys.argv[5],rb(sys.argv[6]); A,Z,S=map(int,sys.argv[7:10]); el=sys.argv[10] if len(sys.argv)>10 else None; T_=[]
for f in range(A,Z+1,S):
    im=comp(b,H.draw(f,el,view=v))[y0:y1,x0:x1]; im=cv2.resize(im,None,fx=sc,fy=sc,interpolation=cv2.INTER_AREA)
    for w,c in ((4,(0,0,0)),(1,(255,255,255))): cv2.putText(im,str(f),(6,im.shape[0]-8),0,.5,c,w,cv2.LINE_AA)
    T_.append(cv2.copyMakeBorder(im,1,1,1,1,cv2.BORDER_CONSTANT,value=(60,60,60)))
while len(T_)%nc: T_.append(np.zeros_like(T_[0]))
cv2.imwrite(o,np.vstack([np.hstack(T_[k:k+nc]) for k in range(0,len(T_),nc)]),[1,91])
