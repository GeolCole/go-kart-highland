"""Independent verification: Cartesian, time-domain RK4 @1 ms, closed-loop driver. No code shared with the optimiser."""
import numpy as np, pickle, sys, json
from numba import njit
r=pickle.load(open('/tmp/claude-0/s/193920598711/scratchpad/work/final.pkl','rb')); p=r['p']; P=r['path']; X=r['X']
seg=np.hypot(*np.diff(np.vstack([P,P[:1]]),axis=0).T); S=np.r_[0,np.cumsum(seg)]; L=S[-1]; S=S[:-1]
Q=np.vstack([P[-3:],P,P[:3]]); th=np.unwrap(np.arctan2(*(np.gradient(Q,axis=0)[:,::-1]).T))[3:-3]
O=P.mean(0); XY=P-O; Vref=X[:,2]; Rref=X[:,4]; Dref=X[:,5]; hd=r['head']; vyr=X[:,3]
par=np.array([p['m'],p['L'],p['fr'],p['h'],p['Iz'],p['mu'],p['C'],p['apk'],p['rho'],p['CdA'],p['crr'],p['meq'],p['Feb'],p['vtop'],p['hpw'],p['eta'],p['csp'],p['tr']])
@njit(cache=True)
def deriv(z,dc,tc,bc,q):
    m,L,fr,h,Iz,mu,C,apk,rho,CdA,crr,meq,Feb,vt,hp,eta,csp,tr=q; g=9.81; a=fr*L; b=L-a
    x,y,ps,u,v,w,de,at,ab=z
    rpm=u/vt*3900.; Tq=19.1-1.75e-6*(rpm-2500.)**2; rw=.1397; ratio=3900./(vt/(2*np.pi*rw)*60.); F=Tq*ratio*eta/rw*hp/9.
    Dt=.5*rho*CdA*vt*vt+crr*m*g; vg=.935*vt; xx=(u-vg)/(vt-vg); Fg=F*(1-xx)+Dt*xx; F=min(F,Fg)
    D=.5*rho*CdA*u*u+crr*m*g; Nr0=m*g*a/L; Fl=mu*Nr0/(1+mu*h/L); Fx=at*(F+Feb)-Feb-ab*Fl; dF=(Fx-D)*h/L; Nf=m*g*b/L-dF; Nr=Nr0+dF
    B=np.tan(np.pi/2/C)/apk; af=de-np.arctan((v+a*w)/u); ar=-np.arctan((v-b*w)/u)
    Yf=mu*Nf*np.sin(C*np.arctan(B*af)); Yr=np.sqrt(max((mu*Nr)**2-Fx*Fx,1.))*np.sin(C*np.arctan(B*ar)); Ms=-csp*mu*Nr*tr*np.tanh(w*tr/(2*u)/.05)
    return np.array([u*np.cos(ps)-v*np.sin(ps),u*np.sin(ps)+v*np.cos(ps),w,(Fx-D-Yf*np.sin(de))/(m*meq)+w*v,(Yf*np.cos(de)+Yr)/m-w*u,(a*Yf*np.cos(de)-b*Yr+Ms)/Iz,
        min(max((dc-de)/.03,-4.),4.),min(max((tc-at)/.04,-1/.12),1/.30),min(max((bc-ab)/.04,-1/.22),1/.18)])
@njit(cache=True)
def run(XY,S,L,th,hd,Dref,Rref,Vref,vyr,ev,q,laps,steer_noise,seed,pre):
    np.random.seed(seed); n=len(S); ds=L/n; z=np.array([XY[0,0],XY[0,1],hd[0],Vref[0],vyr[0],Rref[0],Dref[0],1.,0.]); dt=1e-3; i=0; t=0.; tl=0.; lap=0; out=np.zeros((laps,)); log=np.zeros((90000,12)); k=0; laps_i=0; nz=0.
    while lap<laps and t<laps*75:
        # projection
        best=1e18; 
        for j in range(i-6,i+14):
            jj=j%n; d=(z[0]-XY[jj,0])**2+(z[1]-XY[jj,1])**2
            if d<best: best=d; bi=j
        jj=bi%n; tx,ty=np.cos(th[jj]),np.sin(th[jj]); dx,dy=z[0]-XY[jj,0],z[1]-XY[jj,1]; along=dx*tx+dy*ty; e=-dx*ty+dy*tx
        if bi>=n: 
            out[lap]=t-tl+(-along)/z[3]*0; tl=t; lap+=1; bi-=n
        i=bi; s=(S[i%n]+along)%L
        jp=int((s+pre*z[3])/ds)%n; dff=Dref[jp]; ep=(z[2]-hd[jj]+np.pi)%(2*np.pi)-np.pi
        nz+=dt*(-nz/.35)+steer_noise*np.sqrt(dt)*np.random.randn()
        dc=dff-0.10*e-0.55*ep-0.045*(z[5]-Rref[jj])+nz
        tc=1.; bc=0.
        for m in range(ev.shape[0]):
            a0,a1,tmin,b0,bp,bh,b1=ev[m]
            if a0<=s<a1: tc=tmin
            if bp>0 and b0<=s<b1: bc=bp if s<b0+bh else bp*(b1-s)/(b1-b0-bh)
        if bc>0: tc=0.
        k1=deriv(z,dc,tc,bc,q);k2=deriv(z+.5*dt*k1,dc,tc,bc,q);k3=deriv(z+.5*dt*k2,dc,tc,bc,q);k4=deriv(z+dt*k3,dc,tc,bc,q); z=z+dt/6*(k1+2*k2+2*k3+k4); t+=dt
        if lap==laps-1 and k<90000: log[k]=np.array([t-tl,s,e,z[3],z[4],z[5],z[6],z[7],z[8],z[0],z[1],z[2]]); k+=1
    return out,log[:k]
# simplified, human instructions: lift at, full throttle at, min throttle ; brake on, peak, hold(m), off
EV=np.array([[52.6,69.4,0,0,0,0,0],[106.1,126.6,0,0,0,0,0],[203.6,227.4,0,212.0,.30,4.5,219.5],[268.5,295.8,0,0,0,0,0],[346.2,375.7,0,354.0,.30,5.5,362.5],[406.5,413.0,.05,0,0,0,0],[541.1,565.8,0,0,0,0,0]],float)
if __name__=='__main__':
    lap,log=run(XY,S,L,th,hd,Dref,Rref,Vref,vyr,EV,par,3,0.,0,0.03); print('closed-loop laps (s):',lap.round(3),' max |offset| m',abs(log[:,2]).max().round(3),' rms',np.sqrt((log[:,2]**2).mean()).round(3),' vmin km/h',(log[:,3].min()*3.6).round(1))
    np.save('/tmp/claude-0/s/193920598711/scratchpad/work/verify_log.npy',log)
