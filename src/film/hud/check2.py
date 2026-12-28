"""State colour of side panel and callout against the lap data on every frame. check2.py film A B"""
import sys; sys.path.insert(0,'/work/film'); import hud as H,numpy as np
v,A,B_=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); H.load(view=v); C=np.array([H.BLUE,H.AMBER,H.RED,H.INK]); near=lambda p:int(np.abs(C-p.astype(int)).sum(1).argmin()); bad=[]; n=[0,0]
for f in range(A,min(B_,H.N)):
    a=H.draw(f,'telemetry,trace,callout')
    if H.F0-20<=f<=H.FL+5:
        n[0]+=1; k=near(a[726,1534,:3]); 
        if k!=H.ST[f] or a[726,1534,3]<250: bad.append(('panel',f,k,int(H.ST[f]),int(a[726,1534,3])))
    for m in H.MARKS:
        if m['F']-H.LEAD+10<=f<m['G']+H.HOLD:
            n[1]+=1; k=near(a[196,int(H.CX+H.CW)-12,:3]); want=3 if f<m['F'] else int(H.ST[f])
            if k!=want: bad.append(('callout',f,k,want))
print(v,A,B_,'panel frames checked',n[0],'callout frames checked',n[1],'mismatches',len(bad),bad[:6])
if A==0:
    r=H.runs(H.KMH); print('  shortest time a speed figure stays:',min(j-i for i,j,q in r[1:-1]),'frames'); print('  largest gap between figure and data: %.2f km/h'%np.abs(H.KMH-H.V*3.6).max())
    x=H.draw(700).copy(); H.draw(120); H.draw(1500); print('  same frame again identical:',bool((H.draw(700)==x).all())); p=x[0+60,60]; q=H.draw(H.F0+300,'clock')[70,200]; print('  plate pixel (want 20 23 26 237):',q)
    e=H.draw(700,''); print('  elements empty -> all zero:',not e.any(),e.shape,e.dtype)
    for k,(x0,y0,x1,y1) in {'clock':(50,50,452,150),'map':(30,690,370,1040),'telemetry':(1520,500,1870,1030),'callout':(540,50,1380,230)}.items():
        z=H.draw(H.MARKS[2]['F']-10,k)[:,:,3].copy(); t=int((z>0).sum()); z[y0:y1,x0:x1]=0; print('  only',k,': pixels drawn',t,'outside its own area',int((z>0).sum()))
    print('  frame -5 and beyond the end:',bool((H.draw(-5)==H.draw(0)).all()),bool((H.draw(99999)==H.draw(H.N-1)).all()))
