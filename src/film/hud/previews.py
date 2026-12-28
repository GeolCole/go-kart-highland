import sys; sys.path.insert(0,'/work/film/hud'); from real import *; E='hud/real/eye_01350.png'
for n,v,f,b in (('1_title','chase',90,'90'),('2_lift','chase',1036,'1036'),('3_brake_tap','chase',1060,'1036'),('4_first_person','eye',1350,E),('5_result','chase',1702,'1702')):
    cv2.imwrite(F_+f'hud/preview_{n}.jpg',comp(rb(b),H.draw(f,view=v)),[1,94]); print(n,v,f,'t=%.2f'%H.T[f])
