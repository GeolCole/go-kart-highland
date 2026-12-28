"""Preview clip: the moving overlay over real still frames of the film. clip.py segment out.mp4"""
import sys,subprocess; sys.path.insert(0,'/work/film/hud'); from real import *; cv2.setNumThreads(1)
S={'1':('chase','90',12,152),'2':('chase','222',153,236),'3':('chase','1036',975,1146),'4':('eye','hud/real/eye_00345.png',250,387),'5':('chase','1702',1625,1775)}
v,b,A,Z=S[sys.argv[1]]; b=rb(b); p=subprocess.Popen(['/usr/local/bin/ffmpeg','-y','-v','error','-f','rawvideo','-pix_fmt','bgr24','-s','1920x1080','-r','30','-i','-','-c:v','libx264','-threads','1','-preset','veryfast','-crf','18','-pix_fmt','yuv420p',sys.argv[2]],stdin=subprocess.PIPE)
for f in range(A,Z+1): p.stdin.write(comp(b,H.draw(f,view=v)).tobytes())
p.stdin.close(); assert p.wait()==0; print('segment',sys.argv[1],Z-A+1,'frames')
