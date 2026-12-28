"""what is left per machine (pictures, by group) and the measured pace; left.py [move]  move = shift whole pieces of the first-person film from the fullest to the emptiest machine"""
import json,os,re,sys,time,collections; B='/work/film/'; S=B+'ship/jobs.json'; q=json.load(open(S)); J=q['jobs']; here=lambda i: os.path.exists(B+f'in/{i}.txt'); G=('ef','en')
def left(): return {w:[j for j in J if j['id'].split('_')[0] in G and j['w']==w and not here(j['id'])] for w in range(1,13)}
sec={}
for j in J:
    p=B+f"in/{j['id']}.txt"
    if j['id'].split('_')[0] in G and here(j['id']):
        t=[float(m) for m in re.findall(r'^frame \d+ t [\d.]+ ([\d.]+) s',open(p).read(),re.M)]
        if t: sec.setdefault((j['w'],j['args'].get('spp')),[]).extend(t)
pace={w:(sum(sec.get((w,'6'),[]))/len(sec[(w,'6')]) if sec.get((w,'6')) else None) for w in range(1,13)}; n=lambda js: sum(j['enc'][1]-j['enc'][0]+1 for j in js); L=left(); m=[p for p in pace.values() if p]; av=sum(m)/len(m) if m else 38
eta=lambda js,w: n(js)*(pace[w] or av)/60+len(js)*.55
print(time.strftime('%H:%M:%S',time.gmtime()),{w:(n(L[w]),pace[w] and round(pace[w],1),round(eta(L[w],w))) for w in L}); 
if 'move' in sys.argv:
    c=0
    while True:
        E={w:eta(L[w],w) for w in L}; a=max(E,key=E.get); b=min(E,key=E.get); 
        if len(L[a])<3: break
        j=L[a][-1]; t=eta([j],b)
        if E[b]+t>E[a]-2: break
        j['w']=b; L[a].pop(); L[b].append(j); c+=1; print(j['id'],a,'->',b)
        k=j['id'].replace('ef_','meg_')
        for x in J:
            if x['id']==k: x['w']=b
            if x['id']==k or x['args'].get('src')==j['id']: x['w']=b; x['args']['srcw']=str(b)
    # order: a moved piece goes behind the others of its new machine (queue order stays), its measuring job directly behind it
    json.dump(q,open(S,'w'),indent=0); print(c,'moved',{w:round(eta(L[w],w)) for w in L})
