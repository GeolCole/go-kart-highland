"""first-person film: waits until every piece is rendered and measured, then exposure curve + finishing jobs for all pieces, pushed to the machines. eyefinish.py [check]"""
import json,re,os,sys,time,glob,subprocess
B='/work/film/'; N=1638; OLD={j['id']:j for j in json.load(open('/work/work/jobs_1340.json'))['jobs']}
jobs=lambda: {j['id']:j for j in json.load(open(B+'ship/jobs.json'))['jobs']}
rng=lambda i: tuple(int(x) for x in i.split('_')[1:3]); have=lambda i,e='_b.mkv': os.path.exists(B+'in/'+i+e)
def pieces():
    """all pieces of the film in order, finished or not; en_ (corrected board) goes before ef_"""
    I={i for i in jobs() if i.split('_')[0] in ('ef','en')}|{os.path.basename(f)[:-6] for f in glob.glob(B+'in/ef_*_b.mkv')+glob.glob(B+'in/en_*_b.mkv')}
    en=[rng(i) for i in I if i[:3]=='en_']; P=sorted((*rng(i),i) for i in I if i[:3]=='en_' or not any(a<=rng(i)[1] and rng(i)[0]<=b for a,b in en)); o=[]; at=0
    while at<N:
        c=[p for p in P if p[0]==at]; assert c,('gap',at); o.append(max(c)); at=o[-1][1]+1
    return o
def state():
    p=pieces(); miss=[q[2] for q in p if not have(q[2])]; F=set()
    for f in glob.glob(B+'in/meg_*_m.json'): a,b=(int(x) for x in re.search(r'meg_(\d+)_(\d+)_m',f).groups()); F|=set(range(a,b+1))
    return p,miss,N-len(F)
if __name__=='__main__':
    p,m,k=state(); print(len(p),'pieces, not here yet',len(m),'pictures not measured',k,flush=True)
    if 'check' in sys.argv: print(m); sys.exit()
    while m or k:
        time.sleep(6)
        try: p,m,k=state()
        except (json.JSONDecodeError,AssertionError) as e: print('wait',e,flush=True)
    print(time.strftime('%H:%M:%S',time.gmtime()),'all',len(p),'pieces are here',flush=True); subprocess.check_call([sys.executable,'finals.py','smooth','eye','tag=eg'],cwd=B)
    q=json.load(open(B+'ship/jobs.json')); D={j['id']:j for j in q['jobs']}; J=[j for j in q['jobs'] if not j['id'].startswith('eeye_')]; new=[]
    for a,b,s in p:
        w=(D.get(s) or OLD[s])['w']; new.append(dict(id=f'eeye_{a:04d}_{b:04d}',w=w,script='comp_chunk.py',args=dict(src=s,srcw=str(w),film='eye',shift='0',first=str(a),last=str(b),motion=B+'eyefilm.npz',w='1920',h='1080',meas=B+'meas/eye.npz',crf='17'),prefix=1))
    q['jobs']=new+J; json.dump(q,open(B+'ship/jobs.json','w'),indent=0); print(len(new),'finishing jobs',flush=True)
    subprocess.check_call(['../venv_bpy/bin/python','pack.py','ship'],cwd=B,stdout=subprocess.DEVNULL); subprocess.check_call(['bash','push.sh'],cwd=B+'ship'); print(time.strftime('%H:%M:%S',time.gmtime()),'sent to the machines',flush=True)
