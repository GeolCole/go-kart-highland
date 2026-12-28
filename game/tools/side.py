"""Film frame above, game frame below (or side by side): side.py name... -> work/out/cmp_*.jpg"""
import sys,cv2,numpy as np; G='/work/game/'; o=sys.argv[1]; R=[]
for n in sys.argv[2:]:
    a=cv2.imread(G+f'work/ref/{n}.png'); b=cv2.imread(G+f'work/out/{n}.png'); b=cv2.resize(b,(960,540),interpolation=cv2.INTER_AREA) if b.shape[1]!=960 else b; R.append(np.vstack([a,np.zeros((6,960,3),np.uint8),b]))
m=np.hstack(sum([[r,np.zeros((r.shape[0],6,3),np.uint8)] for r in R],[])[:-1]); cv2.imwrite(o,m,[cv2.IMWRITE_JPEG_QUALITY,90])
