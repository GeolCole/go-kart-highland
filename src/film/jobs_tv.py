"""jobs for the trackside shots. usage: jobs_tv.py prefix w h spp size [shots=a,b] [out=final_tf.json]  -> ship/jobs.json or a list of its own"""
import json,sys; B='/work/film/'; pre,w,h,spp,size=sys.argv[1:6]; o=dict(q.split('=',1) for q in sys.argv[6:]); want=o.get('shots','').split(',') if o.get('shots') else None
J=[]; fill={k:'150' for k in ('nose','side1','wheel','side2')}
for e in json.load(open(B+'tv/edit.json')):
    if e['film']!='tv' or (want and e['name'] not in want): continue
    a,b=e['first'],e['last']; n=b-a+1; k=max(1,round(n/int(size)))
    for i in range(k):
        x=a+n*i//k; y=a+n*(i+1)//k-1; J.append(dict(id=f"{pre}{e['name']}_{x:04d}_{y:04d}",args={'frames':f'{x}-{y}','spp':spp,'w':w,'h':h,'fmt':'exr','fill':fill.get(e['name'],'0'),'blur':o.get('blur','.3'),'motion':B+f"tv/{e['name']}.npz"},enc=[x,y],crf=o.get('crf','9')))
J.sort(key=lambda j:-(j['enc'][1]-j['enc'][0])); load=[0]*12
for j in J: m=min(range(12),key=lambda q:load[q]); j['w']=m+1; load[m]+=j['enc'][1]-j['enc'][0]+1
json.dump(J if o.get('out') else {'stop':False,'jobs':J},open(B+(o.get('out') or 'ship/jobs.json'),'w'),indent=0); print(len(J),'jobs',sum(load),'frames, per machine',min(load),max(load)); print([j['id'] for j in J[:4]])
