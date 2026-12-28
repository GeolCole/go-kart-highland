"""whole-film check: filmcheck.py film.mp4 [out_prefix] : counts pictures, looks for repeated or missing pictures, flashes, jumps at the seams, black pictures; sound length and level"""
import sys,subprocess,numpy as np,json,re
f=sys.argv[1]; w,h=480,270; p=subprocess.Popen(['ffmpeg','-v','error','-i',f,'-vf',f'scale={w}:{h}:flags=area','-f','rawvideo','-pix_fmt','rgb24','-'],stdout=subprocess.PIPE,bufsize=w*h*3*8); A=[]
prev=None; D=[]; M=[]; TOP=[]
while True:
    b=p.stdout.read(w*h*3)
    if len(b)<w*h*3: break
    x=np.frombuffer(b,np.uint8).reshape(h,w,3).astype(np.float32); M.append(x.mean()); TOP.append(x[60:200,120:380].mean())
    if prev is not None: D.append(np.abs(x-prev).mean())
    prev=x
D=np.array(D); M=np.array(M); T=np.array(TOP); n=len(M); r=[(round(float(D[i]/(np.median(D[max(0,i-4):i+5])+.4)),2),i+1) for i in range(len(D))]
print(f,'pictures',n,'= %.2f s'%(n/30)); print('repeated pictures (difference < 0.15):',[i+1 for i in range(len(D)) if D[i]<.15][:20]); print('largest jumps (ratio to neighbours, picture):',sorted(r,reverse=True)[:12])
dm=np.abs(np.diff(M)); print('largest brightness steps:',[(int(i)+1,round(float(dm[i]),2)) for i in np.argsort(-dm)[:8]]); fl=[i for i in range(1,n-1) if (M[i]-M[i-1])*(M[i]-M[i+1])>0 and min(abs(M[i]-M[i-1]),abs(M[i]-M[i+1]))>.8]; print('single-picture flashes:',fl[:20]); print('dark pictures (<8):',[i for i in range(n) if M[i]<8][:6],'...',sum(M<8))
a=subprocess.run(['ffmpeg','-hide_banner','-i',f,'-map','0:a','-af','ebur128=peak=true','-f','null','-'],capture_output=True,text=True).stderr; print('sound:',re.findall(r'I:\s+(-?[\d.]+) LUFS',a)[-1:],'LUFS, peak',re.findall(r'Peak:\s+(-?[\d.]+) dBFS',a)[-1:]); print(subprocess.run(['ffprobe','-v','error','-show_entries','stream=codec_name,width,height,r_frame_rate,duration,bit_rate','-of','csv=p=0',f],capture_output=True,text=True).stdout.strip())
np.savez(sys.argv[2] if len(sys.argv)>2 else '/work/work/filmcheck.npz',D=D,M=M)
