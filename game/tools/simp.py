import numpy as np,subprocess,os
W='/work/game/work/'; T=W+'../tools/simp.mjs'
def simplify(V,F,n,err=.05,lock=False,tag='s'):
    np.asarray(V,'<f4').tofile(W+tag+'.f32'); np.asarray(F,'<u4').tofile(W+tag+'.u32'); print(subprocess.check_output(['node','--max-old-space-size=4000',T,W+tag+'.f32',W+tag+'.u32',str(int(n)),str(err),W+tag+'_o.u32','1' if lock else '0'],text=True).strip()); F2=np.fromfile(W+tag+'_o.u32','<u4').reshape(-1,3).astype(np.int64); [os.remove(W+tag+x) for x in('.f32','.u32','_o.u32')]; u,inv=np.unique(F2.ravel(),return_inverse=True); return u,inv.reshape(-1,3)
