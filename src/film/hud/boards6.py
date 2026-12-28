"""how much of each trackside board card, clock or title hide while its card is up, with the camera data of the moment"""
import importlib.util,numpy as np,cv2; F='/work/film/'; sp=importlib.util.spec_from_file_location('hudx',F+'hud/hud_v6.py'); H=importlib.util.module_from_spec(sp); sp.loader.exec_module(H)
def board(a,b,z0=.35,h=1.25): return np.array([[*a,z0],[*b,z0],[*b,z0+h],[*a,z0+h]])
BO={'RD':(0,board((-32.10,-26.47),(-36.85,-25.80))),'Castrol':(1,board((-11.85,33.75),(-7.05,32.80))),'Pirelli':(4,board((37.45,-79.60),(33.10,-77.70)))}
def proj(f,p): D=H.D; q=(p-D['C'][f])@D['R'][f]; z=-q[:,2]; k=D['lens'][f]/36*1920; return np.c_[960+k*q[:,0]/z,540-k*q[:,1]/z,z]
for v in ('eye','chase'):
    H.load(view=v); print(v,'card x %d to %d, y %d to %d'%(H.GEO[v].x,H.GEO[v].x+H.GEO[v].w,H.GEO[v].y,H.GEO[v].y+H.GEO[v].h),'title from x',1920-54-H.KW)
    for n,(i,b) in BO.items():
        m=H.MARKS[i]; o=[]; top=999
        for f in range(m['F']-84,m['P']+24):
            q=proj(f,b)
            if (q[:,2]<.3).any() or np.abs(q[:,:2]).max()>8000: continue
            z=np.zeros((1080,1920),np.uint8); cv2.fillPoly(z,[np.round(q[:,:2]).astype(np.int32)],1)
            if z.sum()<200: continue
            h=(z>0)&(H.draw(f,view=v)[...,3]>60); o.append((round(float(H.T[f]),2),round(100*h.sum()/z.sum(),1))); top=min(top,q[:,1].min()) if f<=m['F'] else top
        t0=H.T[m['F']]; print('  ',n,'lift %.2f'%t0,'| highest point before the lift y=%d'%top,'| hidden before the lift: %.1f percent at most'%max([p for t,p in o if t<=t0],default=0),'| after:',[(t,p) for t,p in o if t>t0 and p>=.5][::3])
