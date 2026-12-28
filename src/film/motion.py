"""Per-frame kart state and chase camera for the real-time lap film. 30 fps, t=0 at the start line, flying lap."""
import sys, numpy as np; B='/work/'; sys.path[:0]=[B+'py']
from plandata import P,s as S,v as V,hd,t as T,ay as AY,ax as AX,thr,brk,L
from scipy.ndimage import gaussian_filter1d as gf
FPS=30; LAP=float(T[-1]+np.hypot(*(P[0]-P[-1]))/(V[-1]/3.6 if V.max()>20 else V[-1])); PRE,POST=6.0,4.6
v_=V/3.6 if V.max()>20 else V; g_=AY if np.abs(AY).max()<5 else AY/9.81
H=np.unwrap(hd); TURN=np.round((H[-1]-H[0])/(2*np.pi))*2*np.pi
def ext(a,add=0.): return np.concatenate([a-add,a,a+add])
Te=np.concatenate([T-LAP,T,T+LAP]); Se=ext(S,L); He=ext(H,TURN)
f=lambda tt,a: np.interp(tt,Te,np.concatenate([a]*3))
def path(sq):
    sq=np.asarray(sq,float); m=np.mod(sq,L); X=np.interp(m,np.r_[S,L],np.r_[P[:,0],P[0,0]]); Y=np.interp(m,np.r_[S,L],np.r_[P[:,1],P[0,1]]); return np.stack([X,Y],-1)
hs=np.interp(np.arange(-L,2*L,.1),Se,He); hs=gf(hs,4); head=lambda sq: np.interp(sq,np.arange(-L,2*L,.1),hs); kap=lambda sq: np.interp(sq,np.arange(-L,2*L,.1),np.gradient(hs,.1))
def state(tt,rf=.130,rr=.140):      # curvature k is smoothed over 0.1 s, so that the hands cannot snap the wheel round
    tt=np.asarray(tt,float); s=np.interp(tt,Te,Se); p=path(s); h=head(s); q_=np.arange(-LAP,2*LAP,.01); k=np.interp(tt,q_,gf(kap(np.interp(q_,Te,Se)),10)); vv=f(tt,v_); ay=vv*vv*k/9.81; ax=np.gradient(gf(f(np.arange(-LAP,2*LAP,.02),v_),2),.02); ax=np.interp(tt,np.arange(-LAP,2*LAP,.02),ax); sg=np.clip(ay/1.38,-1.1,1.1); beta=-.45*k+.105*np.sign(sg)*np.abs(sg)**1.5
    r=np.random.default_rng(3); n=len(tt); nz=lambda sig,seed: (lambda q:q/q.std())(gf(np.random.default_rng(seed).normal(size=n+200),sig)[100:-100]) if n>1 else np.zeros(n)
    st=1.07*k*1.12+.010*nz(3,1)*np.clip(np.abs(sg),.15,1); hy=np.array([(lambda q,a:(np.arctan2(q[1],q[0])-a+np.pi)%(2*np.pi)-np.pi)(path(s_+9.5)-p_,h_) for s_,p_,h_ in zip(s,p,h)])
    q5=np.arange(tt.min()-1,tt.max()+1,.005); rd=[np.interp(tt,q5,x) for x in road(q5)]
    d=dict(t=tt,s=s,x=p[:,0],y=p[:,1],h=h,yaw=h+beta,k=k,v=vv,ay=ay,ax=ax,steer=st,sw=np.clip(st*6.6,-1.5,1.5),roll_f=s/rf,roll_r=s/rr,body_roll=.011*sg+rd[2],body_pitch=-.0045*ax+rd[1],lean=-.036*sg+.003*nz(6,4),head_yaw=np.clip(hy*.85,-.62,.62),thr=np.clip(f(tt,thr),0,1),brk=np.clip(f(tt,brk)/.2,0,1),z=.0035+rd[0],wl=-ay*.10,wt=-ax*.012)
    return d
_J=None
def joints():
    """stations on the driven line where an axle crosses a cross joint of the concrete slabs (same joints as in scene/near/near_build.py)"""
    global _J
    if _J is None:
        from plandata import centre,left,right; from scipy.spatial import cKDTree
        seg=np.hypot(*np.diff(np.vstack([centre,centre[:1]]),axis=0).T); sc=np.r_[0,np.cumsum(seg)]; r=np.random.default_rng(55); j=[0.]
        while j[-1]<sc[-1]-9: j.append(j[-1]+r.uniform(4.6,10.5))
        j=np.array(j+[sc[-1]]); sq=np.arange(0,L,.02); p=path(sq); _,k=cKDTree(centre).query(p); nr=left-right; nr=nr/np.hypot(*nr.T)[:,None]; tg=np.stack([nr[:,1],-nr[:,0]],-1); d=p-centre[k]; cs=(sc[k]+(d*tg[k]).sum(1))%sc[-1]; jn=(d*nr[k]).sum(1); ju=np.interp(cs,j,np.arange(len(j))); w=np.interp(cs,.5*(j[1:]+j[:-1]),np.diff(j)); u=np.floor(ju+jn*.20/w); _J=sq[1:][np.diff(u)!=0]
    return _J
def road(q):
    """vertical motion of a kart without springs: z (m), pitch and roll (rad) at the times q"""
    q=np.asarray(q,float); s=np.interp(q,Te,Se); v=f(q,v_); sp=np.clip(v/13.,0,1.1); r=np.random.default_rng(77)
    def band(a,b,n=26):
        w=2*np.pi*r.uniform(a,b,n); ph=r.uniform(0,2*np.pi,n); return np.sin(w[:,None]*q[None]+ph[:,None]).sum(0)/np.sqrt(n/2.)
    env=.8+.35*np.sin(2*np.pi*.31*q+1.)*np.sin(2*np.pi*.17*q); z=band(7.,12.5)*.0013*env*sp; pt=band(6.,11.5)*.0017*env*sp; ro=band(6.,12.)*.0022*env*sp
    def kick(off):
        o=np.zeros(len(q)); x=s+off
        for m in range(-1,3):
            for sj in joints():
                t0=np.interp(sj+m*L,x,q,left=-1e9,right=-1e9) if len(q)>1 else -1e9
                if t0>-1e8: i0=np.searchsorted(q,t0); i1=np.searchsorted(q,t0+.42); h=q[i0:i1]-t0; o[i0:i1]+=(.55+.45*np.sin(sj*7.3))*np.sin(2*np.pi*10.5*h)*np.exp(-h/.075)
        return o*sp
    a,b=kick(.54)*.0066,kick(-.54)*.0066; return z+.5*(a+b),pt+(b-a)/1.08,ro+.0016*(a+b)/.0066*np.sign(np.sin(s*1.7))
def spring(u,fn,ze,dt=.005,x0=None):
    """answer of a sprung, damped body part (natural frequency fn in Hz, damping ze) to its rest position u"""
    w=2*np.pi*fn; x=np.empty_like(u); a=u[0] if x0 is None else x0; b=0.
    for i in range(len(u)): b+=dt*(w*w*(u[i]-a)-2*ze*w*b); a+=dt*b; x[i]=a
    return x
def body(tt,d,eye=False):
    """how a person moves in the kart: thrown outwards and forwards on sprung hips and neck, feet that travel to and off the pedals, a head that looks at the next point, holds it, then moves on"""
    dt=.005; q=np.arange(tt[0]-3,tt[-1]+3,dt); s=np.interp(q,Te,Se); v=f(q,v_); G=gf(v*v*kap(s)/9.81,5); vv=gf(v,3); A=np.gradient(vv,dt)/9.81; n=len(q); at=lambda x: np.interp(tt,q,x); sh=lambda x,t_: np.interp(q-t_,q,x)
    W=lambda hz,seed,amp: (lambda w:w/w.std()*amp)(gf(np.random.default_rng(seed).normal(size=n),1/(2*np.pi*hz*dt)))
    sp=v/13.; g=G/1.38
    o=dict(lean=spring(-.024*g+W(.35,41,.0016),2.,.55)+W(2.2,42,.0007)*sp, torso_roll=spring(.031*g,2.3,.5)+W(.5,43,.0022)+W(2.6,44,.0011)*sp)
    br=np.sin(2*np.pi*(.27*q+.35*np.sin(.21*q)))*.0026; o['torso_pitch']=np.clip(spring(-.115*A,2.3,.42)+br+W(2.8,45,.0012)*sp,-.02,.05)
    # head: neck spring in pitch, tilts a little into the bend about .12 s early, looks from point to point
    o['head_roll']=.9*o['lean']+spring(sh(-.062*g,-.12),2.4,.6)+W(.6,46,.005)+W(2.7,47,.002)*sp; o['head_pitch']=spring(-.17*A,2.8,.32)+W(.45,48,.008)+W(3.1,49,.0028)*sp-.012+.030*np.clip(np.abs(g),0,1)
    pt=path(s); h=head(s); ah=path(s+4.2+.50*v); want=(np.arctan2(ah[:,1]-pt[:,1],ah[:,0]-pt[:,0])-h+np.pi)%(2*np.pi)-np.pi; want=gf(want,10)*.90; th=want[0]; om=0.; aim=want[0]; ta=0.; wn=12.5; hy=np.empty(n); rg=np.random.default_rng(50); lim=.075
    for i in range(n):
        t_=want[min(n-1,i+16)]                                         # 80 ms ahead: people anticipate
        if abs(t_-aim)>lim or i*dt-ta>.85: aim=t_+rg.normal()*.010; ta=i*dt; lim=rg.uniform(.055,.12)
        tg=aim+.35*(want[i]-aim); om+=dt*(wn*wn*(tg-th)-2*.95*wn*om); th+=dt*om; hy[i]=th
    o['head_yaw']=np.clip(hy+W(.8,51,.006),-.66,.66)
    # feet: the pedal follows the plan; when the foot is off, its ball comes clear and rests; before the tap the left foot covers the brake
    th_=np.clip(f(q,thr),0,1); bk=np.clip(f(q,brk)/.2,0,1); off=(th_<.02)&(np.abs(q-LAP/2)<LAP); u=gf(off.astype(float),1); r_=np.zeros(n); i=0
    while i<n:
        if off[i]:
            j=i
            while j<n and off[j]: j+=1
            T_=(j-i)*dt; k=np.arange(j-i)*dt; up=min(.62,.25+.5*T_); r_[i:j]=up*smooth(k/.14)*smooth((T_-k)/.17); i=j
        else: i+=1
    o['lift_r']=np.clip(r_*(1+W(1.2,52,.05)),0,1); l_=np.full(n,.22)+W(.4,53,.02); on=bk>.02; i=0
    while i<n:
        if on[i]:
            j=i
            while j<n and on[j]: j+=1
            a=q[i]; b=q[min(j,n-1)]; k=q; pre=smooth((k-a+.62)/.30)*smooth((a-k)/.13); hold=(k>=a-.001)&(k<=b); post=smooth((k-b)/.30); w_=((k>a-.62)&(k<b+.30)); l_=np.where(w_,np.where(hold,0,np.where(k<a,(.22*(1-smooth((k-a+.62)/.30))+.66*smooth((k-a+.62)/.30))*smooth((a-k)/.13),.22*post)),l_); i=j
        else: i+=1
    o['lift_l']=np.clip(l_,0,1); o['ft_r']=th_; o['ft_l']=.52*spring(bk,9.,.8)
    # whip flag: long thin rod, lightly damped, bent back by the wind
    o['wl']=spring(-.085*G,1.75,.10)+W(1.7,54,.006)*sp; o['wt']=spring(-A*9.81*.012-.018*sp**2,1.9,.10)+W(1.9,55,.005)*sp
    R={k_:at(x) for k_,x in o.items()}; R['ft_l']=np.clip(R['ft_l'],0,1); return R
smooth=lambda u:(lambda u:u*u*u*(u*(6*u-15)+10))(np.clip(u,0,1))
def chase(tt,D=4.08,Hc=1.92,ahead=3.8):
    """camera on the kart's own track D metres behind; fine time grid then sampled, so the motion is smooth at any frame"""
    q=np.arange(-LAP*.6,LAP*1.6,.01); s=np.interp(q,Te,Se); v=f(q,v_); k=kap(s); acc=np.gradient(gf(v,6),.01)/9.81; D_=np.maximum(D+gf(spring(1.35*acc,.62,.85,.01)+.80*(v/13.4-.90),6),3.70); D_=gf(D_,10); c=path(s-D_); a=path(s+ahead); kart=path(s); tgt=.45*a+.55*kart; g=v*v*k/9.81
    side=gf(np.interp(q,Te,np.concatenate([np.clip(g_,-1.4,1.4)]*3)),45)*0+gf(g,45); n=np.stack([-np.sin(head(s-D_)),np.cos(head(s-D_))],-1); c=c-n*(side*.16)[:,None]          # drift a little to the outside of the bend
    z=Hc+.05*np.sin(q*.9)+.04*gf(np.random.default_rng(1).normal(size=len(q)),60)*8; roll=-gf(g,28)*np.radians(2.6)
    W=lambda sg,seed,amp: (lambda w:w/w.std()*amp)(gf(np.random.default_rng(seed).normal(size=len(q)),sg)); c=gf(c,8,axis=0)+np.stack([W(9,11,.006),W(9,12,.006)],-1)*(v/13)[:,None]; z=z+W(8,13,.006)*(v/13)
    # keep the kart steady in the picture: its place in the frame may only change slowly (sigma .28 s), so number and lettering stay sharp
    ky=np.unwrap(np.arctan2(*(gf(kart,3,axis=0)-c).T[::-1])); vy=np.unwrap(np.arctan2(*(gf(tgt,10,axis=0)-c).T[::-1])); dl=gf(vy-ky-np.round((vy-ky)/(2*np.pi))*2*np.pi,28); yw=ky+dl; dd=np.linalg.norm(tgt-c,axis=1); tgt=c+dd[:,None]*np.stack([np.cos(yw),np.sin(yw)],-1)
    C=np.c_[c,z]; Tg=np.c_[tgt,np.full(len(q),.50)]; Tg+=np.stack([W(7,14,.014),W(7,15,.014),W(6,16,.012)],-1); ip=lambda A: np.stack([np.interp(tt,q,A[:,i]) for i in range(A.shape[1])],-1); return ip(C),ip(Tg),np.interp(tt,q,roll),np.interp(tt,q,gf(26.8-2.0*(v-10.5)/3.,30))
def look(C,Tg,roll):      # rotation matrices, camera looks along -Z
    f_=Tg-C; f_/=np.linalg.norm(f_,axis=1)[:,None]; up=np.array([0,0,1.]); r=np.cross(f_,up); r/=np.linalg.norm(r,axis=1)[:,None]; u=np.cross(r,f_); c,s=np.cos(roll)[:,None],np.sin(roll)[:,None]; r2=r*c+u*s; u2=-r*s+u*c; return np.stack([r2,u2,-f_],-1)
def film_times(): n=int(round((PRE+LAP+POST)*FPS)); return np.arange(n)/FPS-PRE
def camera(tt):
    C,Tg,ro,le=chase(tt)
    # intro: high over the pit lawn, dropping in behind the kart as it reaches the line
    w=smooth((tt+PRE)/(PRE-.25))[:,None]; d0=np.array([-66.,101.,30.]); d1=np.array([-50.,84.,17.]); u=np.clip((tt+PRE)/PRE,0,1)[:,None]; Dn=d0+(d1-d0)*u; k=path(np.interp(tt,Te,Se)); Td=np.c_[k*.8+np.array([5.,20.])*.2,np.zeros(len(tt))]; m=tt<0
    C=np.where(m[:,None],Dn*(1-w)+C*w,C); Tg=np.where(m[:,None],Td*(1-w)+Tg*w,Tg); ro=np.where(m,ro*w[:,0],ro); le=np.where(m,22*(1-w[:,0])+le*w[:,0],le)
    # outro: stay behind and rise while the kart runs down the straight
    e=smooth((tt-LAP-.15)/(POST*1.15))[:,None]; o=np.array([-37.8,33.,8.6]); m=tt>LAP; C=np.where(m[:,None],C*(1-e)+np.c_[C[:,0]*.35+o[0]*.65,C[:,1]*.45+o[1]*.55,np.full(len(tt),o[2])]*e,C); le=np.where(m,le*(1-e[:,0])+24*e[:,0],le); ro=ro*np.where(m,1-e[:,0],1.)
    return C,Tg,ro,le
def eye_times(): n=int(round((1.6+LAP+4.4)*FPS)); return np.arange(n)/FPS-1.6
def eye_look(tt,d,pitch=-20.,share=.50,Ld=8.5):
    """where the driver looks: part of the way from straight ahead towards the line Ld metres in front; smooth, never snapping. returns yaw (world), pitch, roll"""
    q=np.arange(tt[0]-2,tt[-1]+2,.01); s=np.interp(q,Te,Se); p=path(s); h=head(s); a=path(s+Ld); dl=(np.arctan2(a[:,1]-p[:,1],a[:,0]-p[:,0])-h+np.pi)%(2*np.pi)-np.pi; dl=gf(dl,17); hs_=gf(h,6); yw=hs_+dl*share; v=f(q,v_); g=gf(v*v*kap(s)/9.81,14)
    W=lambda sg,seed,amp: (lambda w:w/w.std()*amp)(gf(np.random.default_rng(seed).normal(size=len(q)),sg)); sp=v/13.
    ro=np.radians(2.2)*np.clip(g,-1.4,1.4)*-1+W(9,21,.0016)*sp; pt=np.radians(pitch)+W(6,22,.0017)*sp+W(40,23,.0035)-.010*gf(np.interp(q,tt,d['ax']),12)*.35; yw=yw+W(8,24,.0014)*sp; return tuple(np.interp(tt,q,x) for x in (yw,pt,ro))
def eye_rot(yw,pt,ro):
    f_=np.stack([np.cos(yw)*np.cos(pt),np.sin(yw)*np.cos(pt),np.sin(pt)],-1); r=np.stack([np.sin(yw),-np.cos(yw),0*yw],-1); u=np.cross(r,f_); c,s=np.cos(ro)[:,None],np.sin(ro)[:,None]; return np.stack([r*c+u*s,-r*s+u*c,-f_],-1)
def eye_film(eye=(-.12,.0,.80),lens=12.3,out='film/eyefilm.npz',**k):
    t=eye_times(); d=state(t); d.update(body(t,d)); yw,pt,ro=eye_look(t,d,**k); c,s=np.cos(d['yaw']),np.sin(d['yaw']); lx=eye[0]+d['torso_pitch']*.66; ly=eye[1]+d['lean']*1.12-d['torso_roll']*.66-d['body_roll']*(eye[2]-.1); C=np.stack([d['x']+c*lx-s*ly,d['y']+s*lx+c*ly,np.full(len(t),eye[2])+d['z']],-1)
    C=C+np.stack([(lambda w:w/w.std()*a)(gf(np.random.default_rng(31+i).normal(size=len(t)+40),sg)[20:-20]) for i,(a,sg) in enumerate(((.0016,1.1),(.0016,1.1),(.0022,1.0)))],-1); d['head_yaw']=(yw-d['yaw']+np.pi)%(2*np.pi)-np.pi
    np.savez(B+out,**d,C=C,R=eye_rot(yw,pt,ro),lens=np.full(len(t),lens),focus=np.full(len(t),7.),LAP=LAP,PRE=1.6); yy=np.unwrap(yw); print('eye frames',len(t),'max view yaw rate deg/s',np.degrees(np.abs(np.gradient(yy,1/FPS)).max()).round(0),'max head-to-kart deg',np.degrees(np.abs(d['head_yaw']).max()).round(0))
if __name__=='__main__':
    t=film_times(); d=state(t); d.update(body(t,d)); C,Tg,ro,le=camera(t); R=look(C,Tg,ro); np.savez(B+'film/lapfilm.npz',**d,C=C,Tg=Tg,R=R,lens=le,focus=np.linalg.norm(C-np.c_[d['x'],d['y'],np.full(len(t),.6)],axis=1),LAP=LAP,PRE=PRE); print('frames',len(t),'lap',round(LAP,3)); dC=np.diff(C,axis=0)*FPS; acc=np.diff(dC,axis=0)*FPS; print('cam speed',np.linalg.norm(dC,axis=1).max().round(1),'max acc',np.linalg.norm(acc,axis=1).max().round(1)); yw=np.unwrap(np.arctan2(-R[:,1,2],-R[:,0,2])); print('yaw rate max deg/s',np.degrees(np.abs(np.diff(yw))*FPS).max().round(0),'yaw step change',np.degrees(np.abs(np.diff(yw,2))*FPS).max().round(1))
    print({k:(float(np.min(v).round(3)),float(np.max(v).round(3))) for k,v in d.items() if k in('steer','sw','head_yaw','body_roll','lean','ay','ax','v','wl','thr','brk')}); from plandata import left,right; from scipy.spatial import cKDTree; m=(t>-1)&(t<LAP); print('camera to wall face min',min(cKDTree(e).query(C[m][:,:2])[0].min().round(2) for e in (left,right)))
    eye_film()
