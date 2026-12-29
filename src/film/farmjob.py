"""farmjob.py: one test job on a cloud machine. pack=<sha> cmd=<base64> id=<job> item=<x> limit=<s> wk=0|1 out=<folder>"""
import sys,os,base64,subprocess,json,time,tarfile,shutil,signal,zstandard
R='/work/'; a=dict(x.split('=',1) for x in sys.argv[1:] if '=' in x); O=R+'farm/run/'+a['id']; shutil.rmtree(O,ignore_errors=True); os.makedirs(O); log=open(O+'/log.txt','w'); t0=time.time()
def say(*x): print(*x,file=log,flush=True)
code=1
try:
    t=tarfile.open(R+'farm/packs/'+a['pack']+'.tar'); m=json.loads(t.extractfile('farm_meta.json').read())
    for d in m['dirs']:
        q=d.split('/'); assert '..' not in q and q[0] and (q[0] in ('game','web','py') or (len(q)>(3 if q[0]=='scene' else 1) and q[0] not in ('farm','film','vid','venv'))),'folder '+d+' is not allowed here'; shutil.rmtree(R+d,ignore_errors=True)
    t.extractall(R,filter='data'); t.close()
    for p,h in m['links'].items():
        q=R+p; os.makedirs(os.path.dirname(q),exist_ok=True)
        if os.path.lexists(q): os.remove(q)
        os.link(R+'farm/blob/'+h,q)
    for d in m['dirs']:
        os.makedirs(R+d+'/dist/web',exist_ok=True); k=R+d+'/package-lock.json'
        if not os.path.exists(k): k=R+'game/package-lock.json'
        if os.path.exists(k):
            import hashlib; n=R+'farm/nm/'+hashlib.sha256(open(k,'rb').read()).hexdigest()[:12]
            if not os.path.exists(n+'/ok'):
                os.makedirs(n,exist_ok=True)
                for f in ('package.json','package-lock.json'): shutil.copy(os.path.dirname(k)+'/'+f,n)
                r=subprocess.run(['npm','ci','--no-audit','--no-fund'],cwd=n,capture_output=True,text=True,timeout=400); r.returncode and say('npm failed',r.stderr[-300:]); r.returncode==0 and open(n+'/ok','w').write('1')
            if not os.path.lexists(R+d+'/node_modules'): os.symlink(n+'/node_modules',R+d+'/node_modules')
    if not os.path.exists(R+'venv/ok'):      # the same picture tools as at home
        r=subprocess.run(f'{sys.executable} -m venv {R}venv && {R}venv/bin/python -m pip install -q numpy==2.5.3 pillow==13.0.0 opencv-python-headless==5.1.0 scipy==1.18.1 || {R}venv/bin/python -m pip install -q numpy pillow opencv-python-headless scipy',shell=True,capture_output=True,text=True,timeout=300); r.returncode==0 and open(R+'venv/ok','w').write('1') or say('venv failed',r.stderr[-300:])
    if a.get('wk')=='1' and not os.path.exists('/usr/bin/WebKitWebDriver'):
        r=subprocess.run('apt-get update -qq; apt-get install -y -qq webkit2gtk-driver xvfb dbus-x11',shell=True,capture_output=True,text=True,timeout=500); say('webkit',r.returncode,r.stderr[-200:])
    e=dict(os.environ,OUT=O,ITEM=a.get('item',''),S=R.rstrip('/')); tp=time.time(); p=subprocess.Popen(['bash','-c',base64.b64decode(a['cmd']).decode()],cwd=R+m['dirs'][0],env=e,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
    try: code=p.wait(int(a.get('limit','900')))
    except subprocess.TimeoutExpired: say('TIME LIMIT'); code=124
    try: os.killpg(p.pid,signal.SIGKILL)
    except ProcessLookupError: pass
    subprocess.run(['pkill','-9','-f','chrome-headless|headless_shell|MiniBrowser|WebKitWebDriver'])
    say(f'exit {code}, {time.time()-tp:.0f} s')
except Exception as x: say('FARM ERROR',type(x).__name__,str(x)[:400])
log.close(); out=a['out']; os.makedirs(out,exist_ok=True); f=out+'/'+a['id']+'.tzst'
with open(f+'.t','wb') as g, zstandard.ZstdCompressor(level=3,threads=4).stream_writer(g) as z, tarfile.open(fileobj=z,mode='w|') as t: t.add(O,arcname='.')
os.replace(f+'.t',f); shutil.rmtree(O,ignore_errors=True); print('frame 0 farm',a['id'],'%.0f s'%(time.time()-t0),os.path.getsize(f))
