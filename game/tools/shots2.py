"""newest film frames (chase, fl_*) as comparison moments: adds fl0240 ... to work/shots.json and work/ref/"""
import sys,os,json,glob,numpy as np,cv2; B='/work/'; os.chdir(B+'film'); sys.path.insert(0,B+'film'); import grade as Gr; from codec import read_exr
L=np.load('lapfilm.npz'); K=['t','s','x','y','yaw','v','ay','ax','steer','sw','roll_f','roll_r','body_roll','body_pitch','lean','head_yaw','thr','brk','z','wl','wt','lens']; out=json.load(open(B+'game/work/shots.json'))
def st(M,f):
    d={k:float(M[k][f]) for k in K}; d['h']=d.pop('yaw'); d['roll']=d['body_roll']; d['pitch']=d['body_pitch']; d['headYaw']=d['head_yaw']; d['s']=d['s']%601.2873677460975; d['wheelSpin']=[d['roll_f']%(2*np.pi),d['roll_f']%(2*np.pi),d['roll_r']%(2*np.pi),d['roll_r']%(2*np.pi)]; d['C']=[float(v) for v in M['C'][f]]; d['R']=[[float(v) for v in r] for r in M['R'][f]]; return d
for p in sorted(glob.glob('in/fl_*_0*.exr')):
    f=int(p[-9:-4]); w='fl%04d'%f; a,b=st(L,f-1),st(L,f); a['view']=b['view']='chase'; out[w]=[a,b]; q=B+f'game/work/ref/{w}.png'
    if not os.path.exists(q): c,l,al=read_exr(p); im=Gr.grade(c,l,al,f)[...,::-1]; cv2.imwrite(q,cv2.resize(im,(960,540),interpolation=cv2.INTER_AREA)); cv2.imwrite(q.replace('.png','_full.png'),im); print(w,im.shape,flush=True)
json.dump(out,open(B+'game/work/shots.json','w'))
