"""Keeps film/in up to date, reports finished groups and failures. One line per event in fetch.log"""
import subprocess,json,time,os,glob
S='/work/film/'; done=set(); bad=set(); seen=set(); t0=time.time()
def say(*a): print(time.strftime('%H:%M:%S',time.gmtime()),*a,flush=True)
say('fetch loop started')
while True:
    try: r=subprocess.run(['bash',S+'fetch.sh'],capture_output=True,text=True,timeout=280).stdout
    except Exception as e: say('fetch problem',str(e)[:80]); time.sleep(20); continue
    for l in r.splitlines():
        if l.startswith('new') and ' warm ' not in l and '_l.mkv' not in l: say(l)
    try: J=json.load(open(S+'ship/jobs.json'))['jobs']
    except Exception: time.sleep(5); continue
    G={}
    for j in J: G.setdefault(j['id'].split('_')[0],[]).append(j['id'])
    for g,ids in G.items():
        n=0
        for i in ids:
            p=S+f'in/{i}.txt'
            if os.path.exists(p):
                n+=1; tx=open(p).read()
                if ('exit 0 ' not in tx or 'ENCODE FAILED' in tx) and i not in bad: bad.add(i); say('JOB FAILED',i,tx[-200:].replace('\n',' | '))
        if n==len(ids) and g not in done: done.add(g); say('GROUP DONE',g,len(ids),'jobs')
        k=(g,n)
        if n and k not in seen: seen.add(k); say('progress',g,f'{n}/{len(ids)}')
    time.sleep(20)
