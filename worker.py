"""Render worker. Polls the assets branch for files + jobs.json, renders its chunks, pushes the encoded results to its own branch."""
import argparse,subprocess,json,os,sys,time,hashlib,zstandard,shutil,glob
ap=argparse.ArgumentParser(); ap.add_argument('--id',type=int); ap.add_argument('--repo'); A=ap.parse_args()
R='/tmp/claude-0/s/193920598711/scratchpad/'; PY=R+'venv_bpy/bin/python'; OUTB=f'claude/film-out-{A.id}'; OG=R+'outgit'; T0=time.time()
def sh(c,**k): return subprocess.run(c,capture_output=True,text=True,**k)
def git(*c,cwd=A.repo,tries=5):
    for i in range(tries):
        r=sh(['git',*c],cwd=cwd)
        if r.returncode==0: return r.stdout
        time.sleep(3*2**i)
    print('git failed',c[:3],r.stderr[-300:],flush=True); return None
have=json.load(open(R+'have.json')) if os.path.exists(R+'have.json') else {}
def sync():
    if git('fetch','-q','--depth','1','origin','claude/film-assets') is None: return None
    m=json.loads(sh(['git','show','FETCH_HEAD:manifest.json'],cwd=A.repo).stdout); n=0
    for f in m['files']:
        if A.id>12 and not f['path'].startswith('farm/') and f['path']!='film/farmjob.py': continue      # machines above 12 only test the game
        if have.get(f['path'])==f['sha'] and os.path.exists(R+f['path']): continue
        d=b''.join(subprocess.run(['git','cat-file','blob','FETCH_HEAD:parts/'+p],cwd=A.repo,capture_output=True).stdout for p in f['parts'])
        if not f['raw']: d=zstandard.ZstdDecompressor().decompressobj().decompress(d)
        assert hashlib.sha256(d).hexdigest()[:20]==f['sha'],f['path']; os.makedirs(os.path.dirname(R+f['path']),exist_ok=True); open(R+f['path'],'wb').write(d); have[f['path']]=f['sha']; n+=1
    json.dump(have,open(R+'have.json','w'))
    if n: print('synced',n,'files',flush=True)
    j=json.loads(sh(['git','show','FETCH_HEAD:jobs.json'],cwd=A.repo).stdout or '{}'); return j
done=set(json.load(open(R+'done.json'))) if os.path.exists(R+'done.json') else set()
if not os.path.exists(OG):
    os.makedirs(OG); url=sh(['git','remote','get-url','origin'],cwd=A.repo).stdout.strip(); git('init','-q','-b',OUTB,cwd=OG); git('config','user.name','Claude',cwd=OG); git('config','user.email','noreply@anthropic.com',cwd=OG); git('remote','add','origin',url,cwd=OG); git('config','core.compression','0',cwd=OG)
    if git('fetch','-q','--depth','1','--filter=blob:none','origin',OUTB,cwd=OG,tries=2) is not None:      # restarted machine: go on behind what is already delivered
        git('update-ref','refs/heads/'+OUTB,'FETCH_HEAD',cwd=OG); git('read-tree','FETCH_HEAD',cwd=OG); l=subprocess.run(['git','ls-files','-z'],cwd=OG,capture_output=True).stdout; subprocess.run(['git','update-index','-z','--skip-worktree','--stdin'],cwd=OG,input=l); print('continuing branch with',l.count(b'\0'),'files',flush=True)
def push(files,msg):
    for f in files: shutil.move(f,OG+'/'+os.path.basename(f))
    git('add','--',*[os.path.basename(f) for f in files],cwd=OG); git('commit','-qm',msg+'\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>\nClaude-Session: https://claude.ai/code/session_01RrrG2f75uHsphydr3zuZkP',cwd=OG); return git('push','-q','origin',OUTB,cwd=OG) is not None
print('worker',A.id,'cores',os.cpu_count(),flush=True); idle=0
while True:
    J=sync()
    if J is None: time.sleep(30); continue
    if J.get('stop'): print('STOP',flush=True); break
    todo=[j for j in J.get('jobs',[]) if j['w']==A.id and j['id'] not in done]
    if not todo: idle+=1; time.sleep(20); continue
    j=todo[0]; t=time.time(); fr=R+'frames/'+j['id']; os.makedirs(fr,exist_ok=True); print('JOB',j['id'],flush=True)
    log=open(R+f"log_{j['id']}.txt",'w'); r=subprocess.run([PY,'-u',R+'film/'+j.get('script','render_lap.py'),*[f'{k}={v}' for k,v in j['args'].items()],'out='+fr,'th=0','skip=1'],stdout=log,stderr=subprocess.STDOUT,cwd=R+'film',env=dict(os.environ,FILM_ROOT=R)); log.close()
    lines=[l for l in open(log.name) if l.startswith(('frame','posed','stage','Traceback','Error','BENCH')) or 'Error' in l][-400:]; tx=R+j['id']+'.txt'; open(tx,'w').write(''.join(lines)+f"exit {r.returncode} seconds {time.time()-t:.0f} cores {os.cpu_count()}\n"); out=[tx]
    if r.returncode==0 and j.get('enc'):
        a,b=j['enc']; e=sh([PY,R+'film/encode.py',fr,str(a),str(b),R+j['id'],str(j.get('crf','9')),str(j.get('step',1))],cwd=R+'film')
        if e.returncode: open(tx,'a').write('ENCODE FAILED '+e.stderr[-1500:])
        else: out+=glob.glob(R+j['id']+'_[bl].mkv'); shutil.rmtree(fr)
    elif r.returncode==0: out+=[p for p in glob.glob(fr+'/*')]
    if j.get('prefix') and not j.get('enc'):
        q=[]
        for p in out:
            if p.startswith(fr): n=R+j['id']+'_'+os.path.basename(p); shutil.move(p,n); q.append(n)
            else: q.append(p)
        out=q
    ok=push(out,'chunk '+j['id']); done.add(j['id']); json.dump(sorted(done),open(R+'done.json','w')); print('PUSHED' if ok else 'PUSH FAILED',j['id'],'%.0f s'%(time.time()-t),flush=True)
