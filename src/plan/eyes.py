"""driver's-eye pictures for the guide: graded full-size first-person test frames with the racing line. usage: eyes.py <prefix of the rendered frames in film/in>"""
import json,os,subprocess,sys; S='/work/'; F=json.load(open(S+'plan/eye_frames.json')); D=S+'film/in_eye/'; os.makedirs(D,exist_ok=True); pre=sys.argv[1]
for k,f in F.items():
    p=S+f'film/in/{pre}{f:04d}_{f:05d}.exr'; q=D+f'{f:05d}.exr'
    if os.path.lexists(q): os.remove(q)
    os.symlink(p,q); subprocess.run([S+'venv/bin/python','sheet.py',S+f'plan/eye_{k}.jpg','1','1600','in_eye/',str(f),'film=eye','label=0'],cwd=S+'film',check=True,capture_output=True); print(k,os.path.getsize(S+f'plan/eye_{k}.jpg'))
