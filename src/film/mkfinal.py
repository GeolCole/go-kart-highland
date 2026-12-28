"""final render jobs. usage: mkfinal.py <prefix> <lap|eye> <frames> [first=8] [long=35] [spp=10] ; twelve stretches, one per machine: a short piece first (early check), then long ones"""
import sys,json; S='/work/film/'; pre,film,n=sys.argv[1],sys.argv[2],int(sys.argv[3]); k=dict(q.split('=') for q in sys.argv[4:]); a0,lg=int(k.get('first',8)),int(k.get('long',35)); spp=k.get('spp','10')
rounds={}; M=12
for m in range(M):
    s,e=round(n*m/M),round(n*(m+1)/M)-1; cuts=[s,s+a0]; left=e+1-cuts[-1]; q=max(1,round(left/lg)); cuts+=[cuts[1]+round(left*i/q) for i in range(1,q+1)]
    for i,(a,b) in enumerate(zip(cuts[:-1],cuts[1:])): rounds.setdefault(i,[]).append((a,b-1,m+1))
J=[]
for i in sorted(rounds):
    for a,b,w in rounds[i]:
        x=dict(frames=f'{a}-{b}',spp=spp,w='1920',h='1080',fmt='exr',fill='150' if film=='lap' else '22',blur='.3',motion=S+f'{film}film.npz')
        if film=='eye': x['view']='eye'
        J.append(dict(id=f'{pre}_{a:04d}_{b:04d}',args=x,enc=[a,b],crf='9',w=w))
fr=sorted((j['enc'][0],j['enc'][1]) for j in J); assert fr[0][0]==0 and fr[-1][1]==n-1 and all(y[0]==x[1]+1 for x,y in zip(fr[:-1],fr[1:])); json.dump(J,open(S+f'final_{pre}.json','w'),indent=0); print(len(J),'pieces, longest',max(b-a+1 for a,b in fr),'frames')
