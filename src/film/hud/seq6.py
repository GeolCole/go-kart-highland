"""consecutive frames, card and panel side by side.  seq6.py out.jpg cols scale view bgframe card|clock|full first last [step]"""
import sys,os,importlib.util,glob; F='/work/film/'; import numpy as np,cv2
out,cols,sc,v,b0,what,a,z=sys.argv[1],int(sys.argv[2]),float(sys.argv[3]),sys.argv[4],int(sys.argv[5]),sys.argv[6],int(sys.argv[7]),int(sys.argv[8]); st=int(sys.argv[9]) if len(sys.argv)>9 else 1
sp=importlib.util.spec_from_file_location('hudx',F+'hud/hud_v6.py'); H=importlib.util.module_from_spec(sp); sp.loader.exec_module(H)
pre={'chase':'lap','eye':'eye','tv':'tv'}[v]; L=sorted((abs(int(os.path.basename(p)[len(pre)+1:-4])-b0),p) for p in glob.glob(F+f'hud/p2/bg/{pre}_*.jpg')); b=cv2.imread(L[0][1]); R=[]
for f in range(a,z+1,st):
    o=H.draw(f,view=v); al=o[...,3:]/255.; im=(b*(1-al)+o[...,2::-1]*al+.5).astype(np.uint8)
    if what=='card': x0=520 if v=='chase' else 290; p=im[40:226,x0:x0+900]; q=im[590:1036,1566:1876]; q=cv2.resize(q,(int(310*186/446),186),interpolation=cv2.INTER_AREA); im=np.hstack([p,q])
    elif what=='clock': im=im[30:480,30:1130]
    elif what=='top': im=im[30:260]
    elif what=='low': im=im[640:1050,30:900]
    im=cv2.resize(im,None,fx=sc,fy=sc,interpolation=cv2.INTER_AREA); cv2.putText(im,str(f),(4,im.shape[0]-5),0,.42,(0,0,0),3,cv2.LINE_AA); cv2.putText(im,str(f),(4,im.shape[0]-5),0,.42,(0,255,255),1,cv2.LINE_AA); R.append(cv2.copyMakeBorder(im,0,4,0,4,cv2.BORDER_CONSTANT))
while len(R)%cols: R.append(np.zeros_like(R[0]))
cv2.imwrite(out,np.vstack([np.hstack(R[i:i+cols]) for i in range(0,len(R),cols)]),[1,92])
