"""Film moments for comparison: camera + kart state -> work/shots.json, graded film frames -> work/ref/*.png"""
import sys,os,json,numpy as np,cv2; B='/work/'; os.chdir(B+'film'); sys.path.insert(0,B+'film'); import grade as Gr; from codec import read_exr
L=np.load('lapfilm.npz'); E=np.load('eyefilm.npz'); K=['t','s','x','y','yaw','v','ay','ax','steer','sw','roll_f','roll_r','body_roll','body_pitch','lean','head_yaw','thr','brk','z','wl','wt','lens']
want=sys.argv[1:] or ['st1a_00000','st1a_00222','st1a_00370','st1a_00592','st1b_01036','st1b_01258','st1b_01702','st1e_00060','st1e_00345','st1e_00640','st1e_01000','st1e_01350','st2c_00440','st2c_00860','st2c_01100','st2d_01180','st2d_01340','st2d_01600']; out={}
def st(M,f):
    d={k:float(M[k][f]) for k in K}; d['h']=d.pop('yaw'); d['roll']=d['body_roll']; d['pitch']=d['body_pitch']; d['headYaw']=d['head_yaw']; d['s']=d['s']%float(L['x'].size and 601.2873677460975); d['wheelSpin']=[d['roll_f']%(2*np.pi),d['roll_f']%(2*np.pi),d['roll_r']%(2*np.pi),d['roll_r']%(2*np.pi)]; d['C']=[float(v) for v in M['C'][f]]; d['R']=[[float(v) for v in r] for r in M['R'][f]]; return d
for w in want:
    n,f=w.split('_'); f=int(f); M=E if n.endswith('e') else L; a,b=st(M,max(f-1,0)),st(M,f); a['view']=b['view']='eye' if n.endswith('e') else 'chase'; out[w]=[a,b]
    p=f'in/{n}_{f:05d}.exr'; q=B+f'game/work/ref/{w}.png'
    if os.path.exists(p) and not os.path.exists(q):
        c,l,al=read_exr(p); im=Gr.grade(c,l,al,f)[...,::-1]; print(w,c.shape,flush=True); cv2.imwrite(q,cv2.resize(im,(960,540),interpolation=cv2.INTER_AREA) if im.shape[1]!=960 else im)
        if im.shape[1]>960: cv2.imwrite(q.replace('.png','_full.png'),im)
    elif not os.path.exists(p): print('missing',p)
json.dump(out,open(B+'game/work/shots.json','w'))
