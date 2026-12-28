"""evens out the queue: moves or halves pieces of the first-person film that have not started, jobs that belong to a piece go with it.  even.py [go]"""
import sys,copy,json; go='go' in sys.argv; sys.argv=['left.py']; exec(open('/work/work/left.py').read().split("if 'move' in sys.argv")[0])
def part(j,f,l,w): g=j['id'].split('_')[0]; q_=copy.deepcopy(j); q_['id']=f'{g}_{f:04d}_{l:04d}'; q_['enc']=[f,l]; q_['args']['frames']=f'{f}-{l}'; q_['w']=w; return q_
n_=0
for _ in range(10):
    E={w:eta(L[w],w) for w in L}; a=max(E,key=E.get); best=None
    for j in L[a][1:]:
        f,l=j['enc']; m=(f+l+1)//2; R=[x for x in L[a] if x is not j]
        for b in sorted(E,key=E.get)[:3]:
            if b==a: continue
            for P in ([part(j,f,l,b)],)+(([part(j,f,m-1,a),part(j,m,l,b)],) if l-f>=11 else ()):
                na=eta(R+[p for p in P if p['w']==a],a); nb=eta(L[b]+[p for p in P if p['w']==b],b); c=max(na,nb)
                if best is None or c<best[0]: best=(c,j,b,P,na,nb)
    if best is None or best[0]>E[a]-.7: break
    c,j,b,P,na,nb=best; o=[]
    for x in J:
        if x is j: o+=P
        elif x['args'].get('src')==j['id']:
            for q_ in P: y=copy.deepcopy(x); y['id']=x['id'].split('_')[0]+'_'+q_['id'].split('_',1)[1]; y['w']=q_['w']; y['args'].update(src=q_['id'],srcw=str(q_['w']),first=str(q_['enc'][0]),last=str(q_['enc'][1])); o.append(y)
        else: o.append(x)
    J[:]=o; L[a]=[x for x in L[a] if x is not j]+[p for p in P if p['w']==a]; L[b]+=[p for p in P if p['w']==b]; n_+=1; print(j['id'],a,'->',[(p['id'],p['w']) for p in P],round(E[a],1),'->',round(na,1),round(nb,1))
print(n_,'changes, minutes left now',{w:round(eta(L[w],w)) for w in L}); ids=[j['id'] for j in J]; assert len(ids)==len(set(ids)),'double'
if go and n_: q['jobs']=J; json.dump(q,open(S,'w'),indent=0)
