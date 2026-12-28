#!/bin/bash
# when did each render machine last deliver, and what is it working on?
cd /work/film/ship; git fetch -q origin 'refs/heads/claude/film-out-*:refs/remotes/origin/claude/film-out-*' 2>/dev/null; python3 - <<'P'
import json,os,subprocess,time; S='/work/film/'; J=json.load(open(S+'ship/jobs.json'))['jobs']; now=time.time()
for n in range(1,13):
    t=subprocess.run(['git','log','-1','--format=%ct',f'refs/remotes/origin/claude/film-out-{n}'],cwd=S+'ship',capture_output=True,text=True).stdout.strip(); p=[j['id'] for j in J if j['w']==n and not os.path.exists(S+f"in/{j['id']}.txt")]; done=len([j for j in J if j['w']==n])-len(p); a=(now-int(t))/60 if t else -1
    print(f'{n:2d}  last delivery {a:4.0f} min ago  done {done:2d}  left {len(p):2d}  next {p[0] if p else "-"}'+('   <-- CHECK' if a>32 and p else ''))
P
