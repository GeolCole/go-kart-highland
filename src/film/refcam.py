"""Camera like the real on-board video (chest height, wide lens) at given video times, on the plan line -> refcam.npz, frames 0..n-1"""
import sys,numpy as np; S='/work/'; sys.path.insert(0,S+'film'); import motion as M
ts=[float(q) for q in sys.argv[1].split(',')]; z=np.load(S+'vid/lap_s2.npz'); L=M.L if hasattr(M,'L') else 601.287
s=np.array([float(np.interp(t,z['t'],z['s']))%L for t in ts]); m=(M.Te>=0)&(M.Te<M.LAP); tt=np.interp(s,M.Se[m],M.Te[m]); tt=np.repeat(tt,3)+np.tile([-1/30,0,1/30],len(tt)); d=M.state(tt); eye=(-.16,.0,.70); yaw=d['h']; c,sn=np.cos(d['yaw']),np.sin(d['yaw'])
C=np.stack([d['x']+c*eye[0]-sn*eye[1],d['y']+sn*eye[0]+c*eye[1],np.full(len(tt),eye[2])],-1); d['head_yaw']=np.zeros(len(tt)); np.savez(S+'film/refcam.npz',**d,C=C,R=M.eye_rot(yaw,np.full(len(tt),np.radians(-8.)),np.zeros(len(tt))),lens=np.full(len(tt),12.3),focus=np.full(len(tt),7.),LAP=M.LAP,PRE=0.); print('frames',list(range(1,len(tt),3)),'s',s.round())
