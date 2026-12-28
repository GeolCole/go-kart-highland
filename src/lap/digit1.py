import sys,glob,numpy as np,cv2; sys.path.insert(0,'py')
from crop import crop
from scipy.interpolate import splprep,splev
from scipy.ndimage import map_coordinates
from PIL import Image
R=0.1; X0,Y0,X1,Y1=1298200,5003290,1298470,5003540
A23=crop(sorted(glob.glob('geo/a2023_*.tif')),X0,Y0,X1,Y1,R)
A26=crop(['geo/b2026.tif'],X0,Y0,X1,Y1,R); A25=crop(['geo/b2025.tif'],X0,Y0,X1,Y1,R)
# shift corrections onto 2023 frame (E,N) measured by phase correlation: image content of b appears shifted by (dE,dN)
SH={'23':(0,0),'25':(0.088,-0.067),'26':(-0.095,-0.016)}
IM={'23':A23,'25':A25,'26':A26}
def sample(which,x,y,order=1):
    a=IM[which].astype(np.float32); dx,dy=SH[which]
    c=(x+dx-X0)/R-0.5; r=(Y1-(y+dy))/R-0.5
    return np.stack([map_coordinates(a[...,k],[r,c],order=order,mode='nearest') for k in range(3)],-1)
seed=[(487,463),(478,560),(465,650),(455,720),(449,780),(452,825),(470,860),(500,880),(540,886),(580,875),(615,850),(637,815),(643,770),(638,730),(620,690),(604,655),(600,615),(607,580),(628,555),(660,545),(700,550),(735,572),(757,605),(767,650),(768,700),(766,750),(757,800),(735,845),(700,880),(672,910),(665,950),(675,990),(705,1015),(735,1045),(740,1080),(742,1110),(765,1135),(800,1138),(835,1115),(850,1080),(855,1030),(855,970),(860,900),(863,840),(872,800),(895,775),(925,766),(960,775),(980,800),(985,840),(975,900),(960,960),(945,1020),(938,1080),(940,1140),(955,1190),(985,1220),(1020,1222),(1055,1195),(1065,1150),(1055,1100),(1048,1060),(1060,1030),(1090,1022),(1130,1030),(1160,1030),(1165,990),(1155,930),(1135,870),(1115,810),(1095,765),(1070,720),(1030,680),(1015,640),(1018,590),(1000,540),(960,495),(910,470),(850,455),(805,440),(775,410),(745,390),(700,385),(660,370),(630,340),(615,300),(590,270),(560,262),(525,270),(505,300),(497,350),(492,400)]
def seed_xy():
    s=np.array(seed,float); x=1298219.95+s[:,0]*.15; y=5003520.1-s[:,1]*.15; return np.c_[x,y]
def closed_spline(P,smooth=0,ds=0.5,n=None):
    P=np.vstack([P,P[:1]]); tck,u=splprep(P.T,s=smooth,per=True)
    uu=np.linspace(0,1,20001); q=np.array(splev(uu,tck)).T; L=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))]
    n=n or int(round(L[-1]/ds)); ss=np.linspace(0,L[-1],n,endpoint=False); ut=np.interp(ss,L,uu)
    p=np.array(splev(ut,tck)).T; d=np.array(splev(ut,tck,der=1)).T; d/=np.hypot(*d.T)[:,None]
    return p,d,ss,L[-1]
def strip(which,p,d,half=8,dn=0.05):
    n=np.arange(-half,half+dn/2,dn); nx,ny=-d[:,1],d[:,0]   # left normal
    X=p[:,0,None]+n[None]*nx[:,None]; Y=p[:,1,None]+n[None]*ny[:,None]
    return n,sample(which,X,Y)
if __name__=='__main__':
    p,d,ss,L=closed_spline(seed_xy(),smooth=20,ds=0.25); print('seed length',L,len(p))
    for w in ('23','26'):
        n,S=strip(w,p,d); im=S.transpose(1,0,2)[::-1]  # left on top
        im=np.clip(im,0,255).astype(np.uint8)
        # wrap into 3 rows
        k=len(p)//3+1; rows=[im[:,i*k:(i+1)*k] for i in range(3)]; m=max(r.shape[1] for r in rows)
        rows=[np.pad(r,((0,12),(0,m-r.shape[1]),(0,0)),constant_values=255) for r in rows]
        Image.fromarray(np.vstack(rows)).resize((int(m*2),sum(r.shape[0] for r in rows)),Image.LANCZOS).save(f'work/strip{w}.jpg',quality=92)
