import importlib.util,numpy as np; F='/work/film/hud/hud_v6.py'; sp=importlib.util.spec_from_file_location('hudx',F); H=importlib.util.module_from_spec(sp); sp.loader.exec_module(H); skia=H.skia
for k in H.PIC:
    S=skia.Surface(400,300); c=S.getCanvas(); c.clear(0); H.pedal(c,k,100,200,1.,(255,255,255)); a=S.makeImageSnapshot().toarray()[...,3]>127; y,x=np.where(a); print(k,'x',x.min()-100,x.max()-99,'y',y.min()-200,y.max()-199,'shift now',H.PIC[k][3])
