"""Free-trajectory minimum-lap-time optimal control for a rental kart (transient single-track, curvilinear coords)."""
import numpy as np, casadi as ca, sys, time
sys.path.insert(0,'/tmp/claude-0/s/193920598711/scratchpad/py')
from refline import *
G=9.81
P0=dict(m=210.,mk=130.,L=1.07,fr=0.57,h=0.27,Iz=26.,mu=1.45,C=1.45,apk=0.131,rho=1.16,CdA=0.65,crr=0.022,meq=1.07,
        Feb=85.,vtop=50/3.6,hpw=9.0,eta=0.90,csp=0.10,tr=1.10,hw_b=0.685,hw_w=0.65,lf=1.02,lr=0.96,mb=0.25,ma=0.05,
        ddmax=2.6,tth_on=0.30,tth_off=0.12,tb_on=0.18,tb_off=0.22,bmax=0.90,asphalt=False)
def drive_force(v,p):
    """wheel thrust at full throttle: Honda GX270-type torque curve through fixed gearing, governor droop into vtop"""
    rpm=v/p['vtop']*3900.; T=19.1-1.75e-6*(rpm-2500.)**2*(1.0)       # Nm @9 hp class: 19.1@2500, ~17@3600
    i=p['vtop']; rw=0.1397; ratio=3900./(p['vtop']/(2*np.pi*rw)*60.)
    F=T*ratio*p['eta']/rw*(p['hpw']/9.0)
    D=.5*p['rho']*p['CdA']*p['vtop']**2+p['crr']*p['m']*G           # resistance at top speed = equilibrium
    vg=0.935*p['vtop']; x=(v-vg)/(p['vtop']-vg)                      # governor closes between vg and vtop
    Fg=F*(1-x)+D*x                                                    # droop line
    k=12.; return -1/k*ca.logsumexp(ca.vertcat(-k*F/100.,-k*Fg/100.))*100. if isinstance(v,(ca.SX,ca.MX)) else np.minimum(F,Fg)
def model(p):
    x=ca.SX.sym('x',8); u=ca.SX.sym('u',3); kap=ca.SX.sym('k')
    n,xi,vx,vy,r,de,at,ab=[x[i] for i in range(8)]; ddot,atd,abd=u[0],u[1],u[2]
    m,L=p['m'],p['L']; a=p['fr']*L; b=L-a; mu=p['mu']; B=np.tan(np.pi/2/p['C'])/p['apk']; C=p['C']
    Fd=drive_force(vx,p); D=.5*p['rho']*p['CdA']*vx*vx+p['crr']*m*G
    Fzr0=m*G*a/L; Flock=mu*Fzr0/(1+mu*p['h']/L)
    Fdrv=at*(Fd+p['Feb'])-p['Feb']; Fbr=ab*Flock; Fxr=Fdrv-Fbr
    ax0=(Fxr-D)/m; dF=m*ax0*p['h']/L; Fzf=m*G*b/L-dF; Fzr=Fzr0+dF
    af=de-ca.atan((vy+a*r)/vx); ar=-ca.atan((vy-b*r)/vx)
    Fyf=mu*Fzf*ca.sin(C*ca.atan(B*af)); cap=ca.sqrt(ca.fmax((mu*Fzr)**2-Fxr**2,1.0)+400.)
    Fyr=cap*ca.sin(C*ca.atan(B*ar))
    Msp=-p['csp']*mu*Fzr*p['tr']*ca.tanh(r*p['tr']/(2*vx)/0.05)
    ax=(Fxr-D-Fyf*ca.sin(de))/(m*p['meq'])
    vxd=ax+r*vy; vyd=(Fyf*ca.cos(de)+Fyr)/m-r*vx; rd=(a*Fyf*ca.cos(de)-b*Fyr+Msp)/p['Iz']
    sd=(vx*ca.cos(xi)-vy*ca.sin(xi))/(1-n*kap)
    nd=vx*ca.sin(xi)+vy*ca.cos(xi); xid=r-kap*sd
    xdot=ca.vertcat(nd,xid,vxd,vyd,rd,ddot,atd,abd)
    out=ca.vertcat(Fyf/(mu*Fzf),Fyr/ca.sqrt((mu*Fzr)**2),Fxr/(mu*Fzr),af,ar,(Fyf*ca.cos(de)+Fyr)/m/G,ax*p['meq']/G,Fxr,Fzr,Flock,Fd,D)
    return ca.Function('f',[x,u,kap],[xdot/sd,1/sd,out],['x','u','k'],['dx','dt','out'])
def limits_at(p_ref,th,p):
    """walls limit the body (bumper) ; the open concrete/asphalt joint on the main straight limits the wheels only. Pale aprons are usable track."""
    lim,ap=ray_limits(p_ref,th); L=lim['L'].copy(); R=(lim['RA'] if p['asphalt'] else lim['R']).copy()
    C=np.array(T['centre']); wall=np.array(T['right_wall']); from_c=np.array([np.argmin(((C-q)**2).sum(1)) for q in p_ref]); w=wall[from_c]
    wL=np.full(len(L),9.); wR=np.full(len(L),-9.); op=w==0
    wR[op]=R[op]; R=R.copy(); R[op]=np.minimum(R[op]-0.6,R[op])
    if p.get('no_apron',False):
        for nme,(side,r) in ap.items():
            mm=np.isfinite(r)
            if side=='L': wL[mm]=np.minimum(wL[mm],r[mm])
            else: wR[mm]=np.maximum(wR[mm],r[mm])
    return L,R,wL,wR
def solve(ref,p,guess=None,verbose=0,fixn=None,maxit=1500,w=(2e-3,2e-3,2e-3),tol=1e-5,cap_v=None):
    pr,th,k,s,Lr=ref; N=len(pr); h=Lr/N; f=model(p)
    nL,nR,wL,wR=limits_at(pr,th,p)
    X=ca.MX.sym('X',8,N); U=ca.MX.sym('U',3,N)
    sx=np.array([1.,.3,10.,1.,1.5,.2,1.,1.]); su=np.array([1.,3.,3.]); xs=X*sx[:,None]; us=U*su[:,None]
    F=f.map(N); kk=ca.DM(k).T; dx,dt,out=F(xs,us,kk)
    nxt=list(range(1,N))+[0]
    g=[];lbg=[];ubg=[]
    def add(e,lo,hi): 
        e=ca.vec(e); g.append(e); m=e.shape[0]; lbg.append(np.broadcast_to(np.asarray(lo,float),(m,)).copy() if np.ndim(lo)==0 else np.asarray(lo,float)); ubg.append(np.broadcast_to(np.asarray(hi,float),(m,)).copy() if np.ndim(hi)==0 else np.asarray(hi,float))
    defect=(xs[:,nxt]-xs-0.5*h*(dx+dx[:,nxt]))/sx[:,None]; add(defect,0,0)
    n,xi=xs[0,:],xs[1,:]; lf,lr=p['lf'],p['lr']
    sh=lambda a,d: np.interp((s+d)%Lr,np.r_[s,Lr],np.r_[a,a[0]])
    kap=np.asarray(k)
    # body corners vs barrier (front & rear bumpers) ; wheels vs aprons at axles
    fo=n+lf*ca.sin(xi)-ca.DM(kap*lf**2/2).T; ro=n-lr*ca.sin(xi)-ca.DM(kap*lr**2/2).T
    hb=p['hw_b']+p['mb']; hw=p['hw_w']+p['ma']; a=p['fr']*p['L']; b=p['L']-a
    # front bumper is rounded: use 0.85 of half-width at the very tip, full width at axles
    add(fo+0.80*p['hw_b'],-99,sh(nL,lf)-p['mb']); add(fo-0.80*p['hw_b'],sh(nR,lf)+p['mb'],99)
    add(ro+0.92*p['hw_b'],-99,sh(nL,-lr)-p['mb']); add(ro-0.92*p['hw_b'],sh(nR,-lr)+p['mb'],99)
    fa=n+a*ca.sin(xi)-ca.DM(kap*a**2/2).T; ra=n-b*ca.sin(xi)-ca.DM(kap*b**2/2).T
    for q,d in ((fa,a),(ra,-b)):
        add(q+hb,-99,sh(nL,d)); add(q-hb,sh(nR,d),99)
        add(q+hw,-99,sh(wL,d)); add(q-hw,sh(wR,d),99)
    add(xs[6,:]*xs[7,:],-1,1e-3)                                   # no throttle/brake overlap
    add(out[2,:],-0.92,0.92)
    if p.get('uf',1)<1: add(out[0,:],-p['uf'],p['uf'])
    if p.get('ur',1)<1: add(out[1,:]**2+out[2,:]**2,-1,p['ur']**2)
    J=ca.sum2(dt)*h
    T=J
    lam=p.get('lam',0.)
    if lam: J=J+lam*ca.sum2(xs[7,:]*(out[5,:]/p['mu'])**2*dt)*h      # human factor: discourage braking while loaded laterally
    if p.get('l1'): J=J+p['l1']*ca.sum2(xs[7,:]/(xs[7,:]+0.10)*dt)*h      # fixed cost of being on the brake: no feathering
    if p.get('urb'):                                                  # extra rear reserve while on the brake
        res=p.get('ur',1.)-(p.get('ur',1.)-p['urb'])*xs[7,:]/(xs[7,:]+0.04); add(out[1,:]**2+out[2,:]**2-res**2,-9,0)
    J=J+w[0]*ca.sum2((us[0,:]/p['ddmax'])**2*dt)*h+w[1]*ca.sum2((us[1,:]*p['tth_on'])**2*dt)*h+w[2]*ca.sum2((us[2,:]*p['tb_on'])**2*dt)*h
    lbx=np.array([-6,-.9,4,-3,-4,-.55,0,0])/sx; ubx=np.array([6,.9,p['vtop']*1.01,3,4,.55,1,p['bmax']])/sx
    lbu=np.array([-p['ddmax'],-1/p['tth_off'],-1/p['tb_off']])/su; ubu=np.array([p['ddmax'],1/p['tth_on'],1/p['tb_on']])/su
    LB=np.tile(lbx,(N,1)); UB=np.tile(ubx,(N,1))
    if p.get('bwin') is not None:                                  # brake only allowed inside named corner windows (defined on base_ref stations)
        B0=base_ref(1.5); near=np.array([np.argmin(((B0[0]-q)**2).sum(1)) for q in pr])*1.5
        okb=np.zeros(N,bool)
        for a_,b_ in p['bwin']: okb|=(near>=a_)&(near<=b_)
        UB[~okb,7]=0.
    if p.get('lwin') is not None:                                  # 'flat out everywhere else': throttle may only drop inside these windows
        B0=base_ref(1.5); near=np.array([np.argmin(((B0[0]-q)**2).sum(1)) for q in pr])*1.5
        okl=np.zeros(N,bool)
        for a_,b_ in p['lwin']: okl|=(near>=a_)&(near<=b_)
        LB[~okl,6]=p.get('tmin_flat',0.999)
    if fixn is not None: LB[:,0]=fixn-p.get('fixtol',1e-3); UB[:,0]=fixn+p.get('fixtol',1e-3)
    if cap_v is not None: UB[:,2]=np.minimum(UB[:,2],cap_v/sx[2])
    z=ca.vertcat(ca.vec(X),ca.vec(U))
    if guess is None:
        from qss import qss
        v,_=qss(k,h,mu=p['mu']*.9,m=p['m'],vtop=p['vtop']); 
        X0=np.zeros((N,8)); X0[:,2]=np.clip(v,5,None); X0[:,4]=v*k; X0[:,5]=np.arctan(k*p['L'])*1.1; X0[:,6]=0.7
        if fixn is not None: X0[:,0]=fixn
        U0=np.zeros((N,3))
    else: X0,U0=guess
    z0=np.r_[(X0/sx).ravel(),(U0/su).ravel()]
    opts={'ipopt.max_iter':maxit,'ipopt.tol':tol,'ipopt.print_level':5 if verbose else 0,'print_time':0,'ipopt.mu_strategy':'adaptive','ipopt.linear_solver':'mumps','ipopt.acceptable_tol':1e-4,'ipopt.acceptable_iter':8,'ipopt.sb':'yes','ipopt.nlp_scaling_method':'gradient-based'}
    if guess is not None: opts.update({'ipopt.mu_init':p.get('mu_init',1e-3),'ipopt.warm_start_init_point':'yes','ipopt.mu_strategy':'monotone'})
    S=ca.nlpsol('S','ipopt',{'x':z,'f':J,'g':ca.vertcat(*g)},opts)
    t0=time.time(); r=S(x0=z0,lbx=np.r_[LB.ravel(),np.tile(lbu,N)],ubx=np.r_[UB.ravel(),np.tile(ubu,N)],lbg=np.concatenate(lbg),ubg=np.concatenate(ubg)); st=S.stats()
    zz=np.array(r['x']).ravel(); Xs=zz[:8*N].reshape(N,8)*sx; Us=zz[8*N:].reshape(N,3)*su
    dxv,dtv,o=F(Xs.T,Us.T,np.asarray(k)[None]); dtv=np.array(dtv).ravel(); o=np.array(o).T
    lap=float(dtv.sum()*h); nx=np.c_[-np.sin(th),np.cos(th)]; path=pr+Xs[:,:1]*nx
    return dict(lap=lap,X=Xs,U=Us,dt=dtv*h,out=o,path=path,ok=st['success'],status=st['return_status'],it=st['iter_count'],wall=time.time()-t0,ref=ref,p=dict(p),nL=nL,nR=nR,wL=wL,wR=wR,head=th+Xs[:,1])
def reref(sol,ds):
    P,th,k,s,L=resample_closed(sol['path'],ds,smooth=0.0); return (P,th,k,s,L)
HUMAN=dict(uf=0.985,ur=0.95,urb=0.88,lam=0.35)
def base_ref(ds=1.5):
    M=np.load('/tmp/claude-0/s/193920598711/scratchpad/work/mincurv.npz'); return resample_closed(M['p'],ds,smooth=1.0)
def calibrate(target,p,ref,mu0=1.25,mu1=1.33,w=(4e-3,1e-2,1e-2)):
    a=solve(ref,{**p,'mu':mu0},w=w); b=solve(ref,{**p,'mu':mu1},w=w); A,B=(mu0,a),(mu1,b)
    for _ in range(4):
        m=A[0]+(target-A[1]['lap'])*(B[0]-A[0])/(B[1]['lap']-A[1]['lap']); c=solve(ref,{**p,'mu':m},w=w); 
        if abs(c['lap']-target)<0.004: return m,c
        A,B=B,(m,c)
    return m,c
if __name__=='__main__':
    M=np.load('/tmp/claude-0/s/193920598711/scratchpad/work/mincurv.npz'); ref=resample_closed(M['p'],1.5,smooth=1.0)
    ref=(ref[0],ref[1],ref[2],ref[3],ref[4]); p=dict(P0); p['mu']=float(sys.argv[1]) if len(sys.argv)>1 else 1.45
    r=solve(ref,p,verbose=0); print('mu',p['mu'],'lap',round(r['lap'],3),r['status'],'it',r['it'],'wall',round(r['wall'],1),'path len',round(float(np.hypot(*np.diff(np.vstack([r['path'],r['path'][:1]]),axis=0).T).sum()),1),'vmin/vmax kmh',r['X'][:,2].min()*3.6,r['X'][:,2].max()*3.6)
    import pickle; pickle.dump(r,open(f'/tmp/claude-0/s/193920598711/scratchpad/work/sol_mu{p["mu"]:.2f}.pkl','wb'))
