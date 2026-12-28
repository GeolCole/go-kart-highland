"""Finals: drives the finishing on the render machines. usage:
 finals.py measure <film> <w> <h> <prefix..> tag=cf   jobs that measure the finished parts (group m<tag>)
 finals.py smooth  <film> tag=cf (tv: lap=cg eye=eg tv=tg)                      exposure and glare over time -> meas/<film>.npz
 finals.py comp    <film> <w> <h> <tag> [k=v..]  jobs that make the finished pieces (group <tag><film>)
 finals.py join    <film> <tag> <audio> <out>    glue the pieces (both versions) and add the sound
<film> = lap | eye | tv ; for tv give lap=<prefix> eye=<prefix> tv=<prefix>, else src=<prefix>"""
import sys,os,json,glob,re,subprocess,numpy as np; B='/work/film/'; cmd,film=sys.argv[1],sys.argv[2]; kw=dict(q.split('=',1) for q in sys.argv[3:] if '=' in q); pos=[q for q in sys.argv[3:] if '=' not in q]
W=json.load(open(B+'machines.json')) if os.path.exists(B+'machines.json') else {}
def remember():
    for j in json.load(open(B+'ship/jobs.json'))['jobs']: W[j['id']]=j['w']
    json.dump(W,open(B+'machines.json','w'))
remember()
E=json.load(open(B+'tv/edit.json'))
def parts():
    """(part id, shift, first, last, motion) in film order"""
    def files(p): return sorted((int(m.group(1)),int(m.group(2)),os.path.basename(m.string)[:-6]) for m in (re.search(r'_(\d+)_(\d+)_b\.mkv$',f) for f in glob.glob(B+'in/'+p+'*_b.mkv')) if m)
    if film!='tv': return [(i,0,a,b,B+film+'film.npz') for a,b,i in files(kw['src'])]
    o=[]
    for e in E:
        p,sh,mo={'lap':(kw['lap'],0,B+'lapfilm.npz'),'eye':(kw['eye'],132,B+'eyefilm.npz'),'tv':(kw['tv']+e['name']+'_',0,B+f"tv/{e['name']}.npz")}[e['film']]
        o+=[(i,sh,max(a+sh,e['first']),min(b+sh,e['last']),mo) for a,b,i in files(p) if b+sh>=e['first'] and a+sh<=e['last']]
    return sorted(o,key=lambda q:q[2])
def put(J,front=True):
    q=json.load(open(B+'ship/jobs.json')); ids={j['id'] for j in J}; rest=[j for j in q['jobs'] if j['id'] not in ids]; q['jobs']=J+rest if front else rest+J; json.dump(q,open(B+'ship/jobs.json','w'),indent=0); print(len(J),'jobs added, total',len(q['jobs']))
def check(P,n): g=[(x[3],y[2]) for x,y in zip(P[:-1],P[1:]) if y[2]!=x[3]+1]; print(film,'parts',len(P),'frames',P[0][2],'..',P[-1][3],'of',n,'gaps',g); return not g and P[0][2]==0 and P[-1][3]==n-1
N={'lap':1776,'eye':1638,'tv':1776}[film]
def measures():
    rd=lambda t:[q for f in glob.glob(B+f'in/m{t}_*_m.json') for q in json.load(open(f))]
    if film!='tv' or 'lap' not in kw: return sorted(rd(kw['tag']))
    D={'lap':{q[0]:q for q in rd(kw['lap'])},'eye':{q[0]+132:[q[0]+132]+q[1:] for q in rd(kw['eye'])},'tv':{q[0]:q for q in rd(kw['tv'])}}      # third film: values of the shots it takes from the other two
    return [D[e['film']][f] for e in E for f in range(e['first'],e['last']+1) if f in D[e['film']]]
if cmd=='measure':
    P=parts(); check(P,N); put([dict(id=f'm{kw["tag"]}_{p[2]:04d}_{p[3]:04d}',w=W[p[0]],script='comp_chunk.py',args=dict(src=p[0],srcw=str(W[p[0]]),film=film,shift=str(p[1]),first=str(p[2]),last=str(p[3]),motion=p[4],w=pos[0],h=pos[1],mode='measure'),prefix=1) for p in P])
elif cmd=='smooth':
    from scipy.ndimage import gaussian_filter1d as gf; m=measures(); F=[int(q[0]) for q in m]; assert F==list(range(N)),('missing',sorted(set(range(N))-set(F))[:8],len(F)); e=np.array([q[1] for q in m]); C=[0]+([x['first'] for x in E][1:] if film=='tv' else [])+[N]; per=lambda x,s:np.concatenate([gf(np.asarray(x,float)[i:j],s,mode='nearest') for i,j in zip(C[:-1],C[1:])]); vis=per([q[2] for q in m],7.); le=np.log2(e); ev=np.clip(per(-.38*(le-np.median(le)),24.),-.32,.32); os.makedirs(B+'meas',exist_ok=True); np.savez(B+f'meas/{film}.npz',F=F,e=e,ev=ev,vis=vis); print('exposure shift',ev.min().round(2),ev.max().round(2),'glare max',vis.max().round(2))
elif cmd=='comp':
    P=parts(); assert check(P,N) or kw.get('force'); x={k:v for k,v in kw.items() if k in ('line','elements','want','crf','preset','ow','oh','ev')}; put([dict(id=f'{pos[2]}{film}_{p[2]:04d}_{p[3]:04d}',w=W[p[0]],script='comp_chunk.py',args=dict(src=p[0],srcw=str(W[p[0]]),film=film,shift=str(p[1]),first=str(p[2]),last=str(p[3]),motion=p[4],w=pos[0],h=pos[1],meas=B+f'meas/{film}.npz',**x),prefix=1) for p in P])
elif cmd=='join':
    tag,au,out=pos[:3]
    for v,nm in (('h',''),('c','_clean')):
        f=sorted(glob.glob(B+f'in/{tag}{film}_*_{v}.mp4'),key=lambda p:int(re.search(r'_(\d+)_(\d+)_[hc]\.mp4$',p).group(1)))
        if not f: continue
        q={}; [q.setdefault(int(m[0]),[]).append((int(m[1]),p)) for p in f for m in re.findall(r'_(\d+)_(\d+)_[hc]\.mp4$',p)]; f=[]; at=0      # halved pieces may be here twice: go through the film from picture 0, always with the longest piece
        while at in q: e_,p_=max(q[at]); f.append(p_); at=e_+1
        r=[tuple(map(int,re.search(r'_(\d+)_(\d+)_[hc]\.mp4$',p).groups())) for p in f]; assert r[0][0]==0 and r[-1][1]==N-1 and all(y[0]==x[1]+1 for x,y in zip(r[:-1],r[1:])),('gaps',r); L=B+f'tmp_{tag}{film}_{v}.txt'; open(L,'w').write(''.join(f"file '{p}'\n" for p in f)); o=out+nm+'.mp4'; subprocess.check_call(['ffmpeg','-y','-v','error','-f','concat','-safe','0','-i',L,'-i',B+au,'-map','0:v','-map','1:a','-c:v','copy','-c:a','aac','-b:a','256k','-shortest','-movflags','+faststart',B+o]); n=subprocess.run(['ffprobe','-v','error','-count_packets','-select_streams','v','-show_entries','stream=nb_read_packets,width,height','-of','csv=p=0',B+o],capture_output=True,text=True).stdout.strip(); print(o,os.path.getsize(B+o)//1000000,'MB',n)
