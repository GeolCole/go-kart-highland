"""Textures of the film scene -> small AVIF files for the game. usage: pack_tex.py [group...]"""
import sys,os,numpy as np,cv2; from PIL import Image; Image.MAX_IMAGE_PIXELS=None
B='/work/'; N=B+'scene/near/tex/'; K=B+'scene/backdrop/tex/'; A=B+'game/gdev/assets/tex/'; W=B+'game/work/'
want=set(sys.argv[1:]); on=lambda g: not want or g in want
def save(im,name,q=55,sub='4:2:0',speed=6):
    im=np.asarray(im); p=A+name+'.avif'; Image.fromarray(im).save(p,quality=q,subsampling='4:0:0' if im.ndim==2 else sub,speed=speed,max_threads=2); print(name,im.shape,round(os.path.getsize(p)/1e6,2),'MB',flush=True)
rd=lambda p,f=cv2.IMREAD_COLOR: (lambda x: x[...,::-1] if x.ndim==3 else x)(cv2.imread(p,f)); rs=lambda x,w,h,i=cv2.INTER_AREA: cv2.resize(x,(w,h),interpolation=i)
if on('conc'):
    c1=rd(N+'cz1.png'); a1=rd(N+'cz1a.png',0); save(rs(c1,2048,2048),'cz1',62,'4:4:4'); save(rs(a1,4096,4096),'cz1a',62); save(rd(N+'cz2.png')[:1024*2,:1024*2],'cz2',58,'4:4:4'); save(rs(rd(N+'cz3.png'),1024,1024),'cz3',55,'4:4:4'); save(rs(rd(N+'cz4.png'),2048,2048),'cz4',55,'4:4:4')
    save(rs(rd(N+'tone.png',0),2800,3520),'tone',62); save(rd(N+'film.png',0),'film',60)
if on('skid'): save(rs(rd(N+'skids.png',0),6516,8192),'skids',50)
if on('ground'): save(rd(N+'ground.png'),'ground',62,'4:4:4'); save(rd(N+'gclass.png'),'gclass',60,'4:4:4')
if on('back'): save(rd(K+'ground_near.jpg'),'gnear',50); save(rs(rd(K+'ground_mid.jpg'),3072,3072),'gmid',48)
if on('far'):
    f=rs(rd(K+'far_lit.jpg'),12288,3072); save(f[:,:6144+8],'far0',52); save(np.concatenate([f[:,6144:],f[:,:8]],1),'far1',52)
