"""encode.py framesdir first last outprefix [crf] [step] : EXR frames -> outprefix_b.mkv (10-bit log beauty) + outprefix_l.mkv (line colour over line opacity)"""
import sys,subprocess,numpy as np,os; from codec import enc,read_exr
d,a,b,o=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),sys.argv[4]; crf=sys.argv[5] if len(sys.argv)>5 else '9'; st=int(sys.argv[6]) if len(sys.argv)>6 else 1; P=[None,None]
def open_(name,w,h,crf): return subprocess.Popen(['ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','gbrp10le','-s',f'{w}x{h}','-r','30','-i','-','-c:v','libx265','-preset','medium','-x265-params','log-level=error:pools=2','-crf',crf,'-pix_fmt','yuv444p10le','-color_range','pc','-colorspace','bt709',name],stdin=subprocess.PIPE)
for f in range(a,b+1,st):
    rgb,ln,al=read_exr(f'{d}/{f:05d}.exr'); h,w=rgb.shape[:2]
    if P[0] is None: P[0]=open_(o+'_b.mkv',w,h,crf); P[1]=open_(o+'_l.mkv',w,h*2,'10') if ln is not None else None
    y=(enc(rgb)*1023+.5).astype('<u2'); P[0].stdin.write(np.concatenate([y[...,1].ravel(),y[...,2].ravel(),y[...,0].ravel()]).tobytes())
    if P[1]: q=np.vstack([np.sqrt(np.clip(ln,0,1)),np.repeat(np.clip(al,0,1)[...,None],3,2)]); y=(q*1023+.5).astype('<u2'); P[1].stdin.write(np.concatenate([y[...,1].ravel(),y[...,2].ravel(),y[...,0].ravel()]).tobytes())
for p in P:
    if p: p.stdin.close(); assert p.wait()==0
print('encoded',a,b,[os.path.getsize(o+x)//1000 for x in('_b.mkv','_l.mkv') if os.path.exists(o+x)],'kB')
