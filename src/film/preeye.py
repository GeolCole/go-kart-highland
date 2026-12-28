"""first-person film: makes the version for sending piece by piece while the rest still renders, glues it as soon as the last piece is here, checks it; then the clean version, the masters and the page versions"""
import sys,os,time,subprocess,concurrent.futures as cf
S='/work/'; sys.path.insert(0,S+'work'); from eyefinish import pieces,B
P=B+'pre/'; os.makedirs(P,exist_ok=True); os.makedirs(B+'send_out',exist_ok=True); PY=S+'venv/bin/python'; say=lambda *a: print(time.strftime('%H:%M:%S',time.gmtime()),*a,flush=True)
try: open(f'/proc/{os.getpid()}/autogroup','w').write('-12')
except OSError: pass
def enc(i,v,n):
    s,o=B+f'in/{i}_{v}.mp4',P+f'{i}_{v}.mp4'; t=o[:-4]+'.tmp.mp4'
    r=subprocess.run(['ffmpeg','-y','-v','error','-threads','2','-i',s,'-an','-c:v','libx264','-preset','medium','-crf','21','-maxrate','28M','-bufsize','42M','-pix_fmt','yuv420p','-profile:v','high','-level','4.2','-tune','film','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-flags','+cgop',t],capture_output=True,text=True)
    k=subprocess.run(['ffprobe','-v','error','-count_packets','-select_streams','v','-show_entries','stream=nb_read_packets','-of','csv=p=0',t],capture_output=True,text=True).stdout.strip().strip(',')
    if r.returncode or k!=str(n): say('not ready',i,v,k,n,r.stderr[-200:]); return
    os.replace(t,o)
def glue(p,v,out):
    L=P+f'list_{v}.txt'; open(L,'w').write(''.join(f"file '{P}eeye_{a:04d}_{b:04d}_{v}.mp4'\n" for a,b,_ in p)); subprocess.check_call(['ffmpeg','-y','-v','error','-f','concat','-safe','0','-i',L,'-i',B+'sound_eye.wav','-map','0:v','-map','1:a','-c:v','copy','-c:a','aac','-b:a','256k','-shortest','-movflags','+faststart',out]); say('GLUED',out,round(os.path.getsize(out)/1e6,1),'MB')
def main(v,out,also):
    with cf.ThreadPoolExecutor(2) as X:
        run={}
        while True:
            try: p=pieces()
            except Exception as e: time.sleep(2); continue
            todo=[(f'eeye_{a:04d}_{b:04d}',w,b-a+1) for w in v+also for a,b,_ in p if os.path.exists(B+f'in/eeye_{a:04d}_{b:04d}_{w}.mp4') and time.time()-os.path.getmtime(B+f'in/eeye_{a:04d}_{b:04d}_{w}.mp4')>1.5 and not os.path.exists(P+f'eeye_{a:04d}_{b:04d}_{w}.mp4')]
            run={k:f for k,f in run.items() if not f.done()}
            for t in todo:
                if len(run)>=2: break
                if t[:2] not in run: run[t[:2]]=X.submit(enc,*t)
            miss=[f'{a}-{b}' for a,b,_ in p if not os.path.exists(P+f'eeye_{a:04d}_{b:04d}_{v}.mp4')]
            if len(miss)!=main.last: main.last=len(miss); say(v,'pieces missing',len(miss),miss[:12] if len(miss)<13 else '')
            if not miss: break
            time.sleep(.7)
        glue(p,v,out)
main.last=-1
main('h',B+'send_out/5_First_Person_Film.mp4','c'); print(subprocess.run([PY,S+'work/filmcheck.py',B+'send_out/5_First_Person_Film.mp4',S+'work/filmcheck_eye.npz'],capture_output=True,text=True).stdout,flush=True); say('CHECKED with overlays')
main.last=-1; main('c',B+'send_out/5_First_Person_Film_no_overlays.mp4',''); print(subprocess.run([PY,'finals.py','join','eye','e','sound_eye.wav','out/eye'],cwd=B,capture_output=True,text=True).stdout,flush=True); say('MASTERS glued')
