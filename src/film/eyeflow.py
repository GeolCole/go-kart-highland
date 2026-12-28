"""first-person film, finishing while the last pieces still render. Exposure curve frozen once MIN pictures are measured (the few missing ones are predicted from the chase film at the same place),
finishing jobs directly behind each piece; pieces near the sun wait until their glare is measured. Ends when every finishing job is queued.   eyeflow.py MIN [check]"""
import json,re,os,sys,time,glob,subprocess,numpy as np; from scipy.ndimage import gaussian_filter1d as gf
sys.path.insert(0,'/work/work'); from eyefinish import pieces,have,OLD,N,B
SH=132; OUT=B+'meas/eye.npz'; F=np.arange(N); SUN=[(0,1),(442,491),(817,875),(1245,1367),(1394,1459)]; MIN=int(sys.argv[1]); say=lambda *a: print(time.strftime('%H:%M:%S',time.gmtime()),*a,flush=True)
rd=lambda t:{int(q[0]):(float(q[1]),float(q[2])) for f in glob.glob(B+f'in/{t}_*_m.json') for q in json.load(open(f))}
def curves():
    D,L=rd('meg'),rd('mcg'); h=np.array([f in D for f in F]); lap=np.array([np.log2(L[min(f+SH,1775)][0]) for f in F]); le=np.array([np.log2(D[f][0]) if f in D else np.nan for f in F]); vis=np.array([D[f][1] if f in D else 0. for f in F])
    A=np.c_[lap[h],np.ones(h.sum())]; c=np.linalg.lstsq(A,le[h],rcond=None)[0]; p=c[0]*lap+c[1]; p=p+np.interp(F,F[h],le[h]-p[h]); l2=np.where(h,le,p); med=float(np.median(l2)); return h,2.**l2,np.clip(gf(-.38*(l2-med),24.,mode='nearest'),-.32,.32),gf(vis,7.,mode='nearest')
def put(full):
    if full: subprocess.check_call(['../venv_bpy/bin/python','pack.py','ship'],cwd=B,stdout=subprocess.DEVNULL); subprocess.check_call(['bash','push.sh'],cwd=B+'ship',stdout=subprocess.DEVNULL)
    else: subprocess.check_call(['bash','ship/pushjobs.sh'],cwd=B,stdout=subprocess.DEVNULL)
def queue(ready):
    q=json.load(open(B+'ship/jobs.json')); J=q['jobs']; D={j['id']:j for j in J}; front=[]; behind={}; n=0
    for a,b,s in pieces():
        i=f'eeye_{a:04d}_{b:04d}'
        if i in D or not ready(a,b): continue
        w=(D.get(s) or OLD[s])['w']; j=dict(id=i,w=w,script='comp_chunk.py',args=dict(src=s,srcw=str(w),film='eye',shift='0',first=str(a),last=str(b),motion=B+'eyefilm.npz',w='1920',h='1080',meas=OUT,crf='17'),prefix=1); n+=1
        if have(s): front.append(j)
        else: behind.setdefault(s,[]).append(j)
    o=front
    for j in J: o.append(j); o+=behind.pop(j['id'],[])
    assert not behind,list(behind); q['jobs']=o; json.dump(q,open(B+'ship/jobs.json','w'),indent=0); return n
if __name__=='__main__':
    h,e,ev,vis=curves(); say('measured',int(h.sum()),'curve',ev.min().round(2),ev.max().round(2))
    if 'check' in sys.argv: sys.exit()
    while h.sum()<MIN: time.sleep(8); h,e,ev,vis=curves()
    say('frozen with',int(h.sum()),'pictures'); np.savez(OUT,F=F,e=e,ev=ev,vis=vis); seen=set(); first=True
    while True:
        h,_,ev2,vis=curves(); ok=lambda a,b: all(b+21<x or a-21>y or h[max(0,x-21):y+22].all() for x,y in SUN); new={r for r in SUN if h[max(0,r[0]-21):r[1]+22].all()}
        if first or new-seen:
            np.savez(OUT,F=F,e=e,ev=ev,vis=vis); n=queue(ok); put(True); say('finishing jobs added',n,'| sun passages ready',sorted(new),'| curve now would differ by at most',np.abs(ev2-ev).max().round(3)); seen|=new; first=False
        if len(seen)==len(SUN): break
        time.sleep(8)
    say('everything is queued')
