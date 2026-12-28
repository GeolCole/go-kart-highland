"""Render the set from the on-board camera at given video times and put each render under the real frame."""
import sys,bpy,time,numpy as np,math; sys.path.insert(0,'/work/scene'); import stage as T, lookdev as K
from plandata import P as RL,s as SR,hd,L
a=dict(q.split('=') for q in sys.argv[1:]); bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; o=T.build(sc,a.get('parts','near,plants,struct').split(','))
w=[x for x in (o.get('worlds') or []) if x]
if w and a.get('world','1')=='1': sc.world=w[0]
else: K.setup_world(sc)
K.setup_render(sc,int(a.get('w',640)),int(a.get('h',360)),int(a.get('spp',10)),threads=int(a.get('th',3))); z=np.load(T.B+'vid/lap_s2.npz')
for q in a['t'].split(','):
    t=float(q); s=float(np.interp(t,z['t'],z['s']))%L; k=int(np.argmin(np.abs(SR-s))); h=hd[k]; h2=hd[(k+1)%len(hd)]; p=RL[k]; T.cam(sc,(p[0],p[1],float(a.get('z',.66))),h,math.radians(float(a.get('pitch',-4))),float(a.get('lens',12.3))); sc.render.filepath=f"{T.B}work/cmp/{t:05.1f}.png"; t0=time.time(); bpy.ops.render.render(write_still=True); print('view',q,'s',round(s),round(time.time()-t0,1),flush=True)
