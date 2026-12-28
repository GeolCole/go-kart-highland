"""A3 portrait racing-line plan at 1:500 (vector overlay on the LINZ ortho)."""
import sys; sys.path.insert(0,'/work/py')
from plandata import *
import html
W_,H_,MH=297,420,318; X0,Y1=-62.,77.5; S=2.0
BLUE,AMB,RED='#1b64be','#f7a400','#dc2f31'; INK='#14171a'; SUB='#59616a'
mx=lambda p:((p[0]-X0)*S,(Y1-p[1])*S)
def poly(P,close=True): return 'M'+'L'.join(f'{a:.2f},{b:.2f}' for a,b in (mx(p) for p in P))+('Z' if close else '')
st=np.where(brk>.02,2,np.where(thr<.95,1,0)); COLS=[BLUE,AMB,RED]
o_=[]
w=o_.append
def text(x,y,t,size=3,weight=500,fill=INK,anchor='start',extra=''): w(f'<text x="{x:.2f}" y="{y:.2f}" font-size="{size}" font-weight="{weight}" fill="{fill}" text-anchor="{anchor}" {extra}>{html.escape(t)}</text>')
w(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W_} {H_}" width="{W_}mm" height="{H_}mm" font-family="InterT">')
w('<defs><clipPath id="m"><rect x="0" y="0" width="297" height="318"/></clipPath><filter id="sh" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy=".5" stdDeviation=".9" flood-color="#000" flood-opacity=".45"/></filter></defs>')
w(f'<rect width="{W_}" height="{H_}" fill="#fff"/>')
w(f'<g clip-path="url(#m)"><image href="base_model.jpg" x="{(-84-X0)*S}" y="{(Y1-104)*S}" width="360" height="416" preserveAspectRatio="none"/>')
# track edges
for E_ in(left,right): w(f'<path d="{poly(E_)}" fill="none" stroke="#fff" stroke-width=".32" opacity=".85"/>')
# action bars across the track (drawn under the line)
def bar(q,c,wd=1.1):
    i=at(q); h=hd[i]; nrm=np.array([-np.sin(h),np.cos(h)]); a=mx(P[i]+nrm*(cL[i]+.685)); b=mx(P[i]-nrm*(cR[i]+.685)); w(f'<line x1="{a[0]:.2f}" y1="{a[1]:.2f}" x2="{b[0]:.2f}" y2="{b[1]:.2f}" stroke="#fff" stroke-width="{wd+.7}"/><line x1="{a[0]:.2f}" y1="{a[1]:.2f}" x2="{b[0]:.2f}" y2="{b[1]:.2f}" stroke="{c}" stroke-width="{wd}"/>')
for a in ACT:
    bar(a['lift'],AMB,.9)
    if 'on' in a: bar(a['on'],RED,1.3)
    bar(a['full'],BLUE,.9)
# racing line
pts=np.vstack([P,P[:1]])
w(f'<path d="{poly(P)}" fill="none" stroke="#fff" stroke-width="2.5" stroke-linejoin="round"/>')
i=0
while i<N:
    j=i
    while j<N and st[j]==st[i]: j+=1
    w(f'<path d="{poly(pts[i:j+1],False)}" fill="none" stroke="{COLS[st[i]]}" stroke-width="{1.5 if st[i]<2 else 2.0}" stroke-linecap="butt" stroke-linejoin="round"/>'); i=j
# direction arrows
for q in (20,90,150,190,252,325,340,392,440,480,508,585):
    i=at(q); d=np.array([np.cos(hd[i]),np.sin(hd[i])]); n_=np.array([-d[1],d[0]]); c=P[i]; w(f'<path d="{poly([c+d*1.15,c-d*.65+n_*.62,c-d*.25,c-d*.65-n_*.62])}" fill="#fff"/>')
# one-second ticks, labels each 5 s
for k in range(1,int(lap)+1):
    i=int(np.argmin(np.abs(t-k))); h=hd[i]; nrm=np.array([-np.sin(h),np.cos(h)]); big=k%5==0; r_=.95 if big else .5; a,b=mx(P[i]+nrm*r_),mx(P[i]-nrm*r_); w(f'<line x1="{a[0]:.2f}" y1="{a[1]:.2f}" x2="{b[0]:.2f}" y2="{b[1]:.2f}" stroke="{INK}" stroke-width="{.42 if big else .26}"/>')
    if big:
        sd=1 if cL[i]>cR[i] else -1; c=mx(P[i]+nrm*sd*2.0); text(c[0],c[1]+.8,f'{k}s',2.2,700,INK,'middle','paint-order="stroke" stroke="#fff" stroke-width=".7"')
# apexes + corner numbers
TN={1:(4.8,3.0),2:(2.4,-4.8),3:(-5.2,-.6),4:(5.2,.6),5:(-5.8,3.0),6:(2.2,4.9),7:(1.8,-4.8),8:(.2,5.0),9:(3.4,-3.8),10:(-4.4,3.4),11:(-5.2,-1.6),12:(4.8,2.6),13:(-4.6,-3.0),14:(1.8,4.6),15:(-2.6,-4.6),16:(4.2,3.4),17:(3.0,-4.8)}
for c in COR:
    x,y=mx(c['apex']); w(f'<path d="M{x:.2f},{y-1.45:.2f}l1.45,1.45l-1.45,1.45l-1.45,-1.45Z" fill="#fff" stroke="{INK}" stroke-width=".45"/>')
    ox,oy=TN[c['n']]; X_,Y_=mx((c['apex'][0]+ox,c['apex'][1]+oy)); w(f'<circle cx="{X_:.2f}" cy="{Y_:.2f}" r="3.1" fill="{INK}" stroke="#fff" stroke-width=".4"/>'); text(X_,Y_+1.05,str(c['n']),2.9,700,'#fff','middle')
# callouts
CARD={ # centre (local m), anchor event
 'T1':((-46.5,-32.5),'lift',['Green and white RD board','right in front of you']),
 'T2':((-21.6,37.6),'lift',['Red and white Castrol board','right in front of you']),
 'T5-6':((-29.2,-55.5),'on',['Lift at the tyre nose by the flax','on your right, brake 9 m later']),
 'T7':((25.4,13.6),'lift',['Exactly where the inside tyres','start to curve right']),
 'T8':((18.0,-74.2),'on',['Lift with the yellow Pirelli board','ahead of you, brake 9 m later']),
 'T16-17':((14.5,66.5),'lift',['Just after you clip turn 16,','as you start to turn left'])}
HEAD={'lift':'LIFT','brake':'BRAKE','breathe':'BREATHE'}; half=lambda a: a['c']=='T1'
for a in ACT:
    (cx,cy),ev,cue=CARD[a['c']]; col=RED if a['kind']=='brake' else AMB; X_,Y_=mx((cx,cy)); bw,bh=54,24.6
    q=mx(P[at(a[ev])]); w(f'<line x1="{X_:.2f}" y1="{Y_:.2f}" x2="{q[0]:.2f}" y2="{q[1]:.2f}" stroke="#fff" stroke-width="1.0"/><line x1="{X_:.2f}" y1="{Y_:.2f}" x2="{q[0]:.2f}" y2="{q[1]:.2f}" stroke="{INK}" stroke-width=".4"/>')
    w(f'<g filter="url(#sh)"><rect x="{X_-bw/2:.2f}" y="{Y_-bh/2:.2f}" width="{bw}" height="{bh}" rx="1.6" fill="#fff"/></g><rect x="{X_-bw/2:.2f}" y="{Y_-bh/2:.2f}" width="9.4" height="{bh}" rx="1.6" fill="{col}"/><rect x="{X_-bw/2+6:.2f}" y="{Y_-bh/2:.2f}" width="3.4" height="{bh}" fill="{col}"/>')
    text(X_-bw/2+4.7,Y_+2.6,str(a['n']),7.4,800,'#fff' if col==RED else INK,'middle')
    x=X_-bw/2+11.6; pk=f" {round(a['bpk']*100/5)*5:.0f}%" if 'bpk' in a else ''
    text(x,Y_-6.6,'HALF LIFT' if half(a) else HEAD[a['kind']]+pk,4.4,800); text(X_+bw/2-2,Y_-6.6,'T'+a['c'][1:].replace('-','–'),3.0,700,SUB,'end')
    d=f"{a['bdur']:.1f} s tap, {a['dur']:.1f} s foot off" if 'bdur' in a else ('half throttle for 0.7 s' if half(a) else f"{a['dur']:.1f} s foot off")
    text(x,Y_-1.5,f"{a['v_in']:.0f} → {a['v_min']:.0f} km/h",4.0,700); text(x,Y_+2.7,d,3.0,600,SUB)
    for k,l in enumerate(cue): text(x,Y_+7.0+3.55*k,l,2.72,500)
# start line
i=0; g0,g1=mx((-44.6,41.2)),mx((-35.6,40.2)); w(f'<line x1="{g0[0]:.2f}" y1="{g0[1]:.2f}" x2="{g1[0]:.2f}" y2="{g1[1]:.2f}" stroke="{INK}" stroke-width="1.1" stroke-dasharray="1.2 1.2"/>')
X_,Y_=mx((-52.2,44.3)); w(f'<rect x="{X_-14:.2f}" y="{Y_-3.6:.2f}" width="28" height="7.2" rx="1.4" fill="{INK}"/>'); text(X_,Y_+1.2,'START / FINISH',3.0,700,'#fff','middle')
# title block
w('<g filter="url(#sh)"><rect x="196" y="7" width="94" height="63.5" rx="2.4" fill="#fff"/></g>')
text(202,16.6,'Racing line plan',7.6,800); text(202,22.3,'Outdoor kart track, Highlands, Cromwell',3.5,600,SUB)
text(202,37.8,f'{lap:.1f} s',13.4,800); text(245.5,33.0,'target lap',3.4,700); text(245.5,37.6,'6 lifts, 2 brake taps',3.0,500,SUB)
for k,(c,l1,l2) in enumerate(((BLUE,'Full throttle',f'{100*dt[thr>.95].sum()/lap:.0f}% of the lap'),(AMB,'Foot off','coasting, no pedals'),(RED,'Brake','two quick taps at 20%'))):
    y=46.8+k*6.3; w(f'<rect x="202" y="{y-1.6:.2f}" width="12" height="2.6" rx="1.3" fill="{c}"/>'); text(217,y+.9,l1,3.3,700); text(244,y+.9,l2,3.1,500,SUB)
text(202,64.9,'Drive anticlockwise. Bars across the track mark each pedal change.',2.45,500,SUB); text(202,68.3,'Marks 2 to 6: throttle on at the white diamond, flat by the blue bar.',2.45,700)
# legend, scale, north
w(f'<g transform="translate(67.4,284.5)"><rect x="7" y="7" width="52" height="21.5" rx="2.2" fill="#fff" opacity=".96"/>')
w(f'<path d="M12.6,11.1l1.45,1.45l-1.45,1.45l-1.45,-1.45Z" fill="#fff" stroke="{INK}" stroke-width=".45"/>'); text(17,13.6,'Apex, 25 cm off the tyres',2.8,600)
w(f'<circle cx="12.6" cy="18" r="2.2" fill="{INK}"/>'); text(12.6,18.95,'8',2.4,700,'#fff','middle'); text(17,19,'Turn number',2.8,600)
w(f'<line x1="10.2" x2="15" y1="23.6" y2="23.6" stroke="{BLUE}" stroke-width="1.4"/><line x1="12.6" x2="12.6" y1="22" y2="25.2" stroke="{INK}" stroke-width=".4"/>'); text(17,24.6,'One tick per second',2.8,600); w('</g>')
sx,sy=10,309; w(f'<rect x="7" y="299.5" width="66" height="13.5" rx="2.2" fill="#fff" opacity=".96"/>')
for k in range(4): w(f'<rect x="{sx+k*10}" y="{sy-1.7}" width="10" height="1.7" fill="{INK if k%2==0 else "#fff"}" stroke="{INK}" stroke-width=".25"/>')
for v_ in(0,10,20): text(sx+v_*2,sy-3,f'{v_}',2.6,600,INK,'middle')
text(sx+44,sy-3,'m',2.6,600); text(sx+44,sy,'1:500',2.6,600,SUB); w(f'<path d="M66.8,310.6l0,-8.2m0,0l-1.7,3.2m1.7,-3.2l1.7,3.2" stroke="{INK}" stroke-width=".55" fill="none"/>'); text(62.2,304.8,'N',2.9,800,INK,'middle')
[text(294,y,t,2.1,500,'#fff','end','paint-order="stroke" stroke="#000" stroke-opacity=".55" stroke-width=".6"') for y,t in ((313.2,'Picture: 3D model of the track, traced from 2025–26 aerial photos'),(316.2,'(LINZ, Otago Regional Council, Landpro, CC BY 4.0)'))]
w('</g>')
# telemetry panel
px0,px1=22,290; py0,py1=399,342; xs=lambda q:px0+(px1-px0)*q/L; ys=lambda u:py0-(py0-py1)*(u-25)/(30.)
text(7,327.4,'Speed around the lap',5.0,800); text(7,332.4,'km/h against distance along the racing line, coloured by pedal',3.0,500,SUB)
for c in COR:
    a,b=xs(c['s0']),xs(c['s1']); w(f'<rect x="{a:.2f}" y="{py1-1}" width="{max(b-a,.8):.2f}" height="{py0-py1+1}" fill="#eef0f2"/>'); 
    if c['n'] not in (11,14): text((a+b)/2+(1.3 if c['n']==15 else 0),py1-2.6,str(c['n']),2.7,700,SUB,'middle')
for u in(30,40,50): w(f'<line x1="{px0}" x2="{px1}" y1="{ys(u):.2f}" y2="{ys(u):.2f}" stroke="#d5d9dd" stroke-width=".22"/>'); text(px0-2,ys(u)+1,str(u),2.9,600,SUB,'end')
i=0
while i<N:
    j=i
    while j<N and st[j]==st[i]: j+=1
    seg_='M'+'L'.join(f'{xs(s[k%N] if k<N else L):.2f},{ys(v[k%N]):.2f}' for k in range(i,j+1)); w(f'<path d="{seg_}" fill="none" stroke="{COLS[st[i]]}" stroke-width="1.0" stroke-linejoin="round"/>'); i=j
for a in ACT:
    x,y=xs(a['s_vmin']),ys(a['v_min']); w(f'<circle cx="{x:.2f}" cy="{y:.2f}" r="1.1" fill="{INK}" stroke="#fff" stroke-width=".4"/>'); dx=0
    text(x,y+4.4,f"{a['v_min']:.0f}",3.2,800,INK,'middle')
    text(xs(a['lift'])+.2,ys(a['v_in'])-1.8,f"{a['v_in']:.0f}",2.7,700,SUB,'middle')
# pedal strip
yb=409.5; w(f'<rect x="{px0}" y="{yb-5}" width="{px1-px0}" height="5" fill="#eef0f2"/>')
i=0
while i<N:
    j=i
    while j<N and st[j]==st[i]: j+=1
    w(f'<rect x="{xs(s[i]):.2f}" y="{yb-5}" width="{xs(s[j] if j<N else L)-xs(s[i]):.2f}" height="5" fill="{COLS[st[i]]}"/>'); i=j
text(px0-2,yb-1.5,'Pedal',2.7,700,SUB,'end')
for q in range(0,601,50): text(xs(min(q,L)),py0+3.6,str(q)+(' m' if q in(0,600) else ''),2.5,600,SUB,'middle' if 0<q<600 else ('start' if q==0 else 'end'))
text(px0,416,'For an 89 kg driver in the dry. Speed, power and grip checked against on-board video of this track. Lift two kart lengths early for the first laps, then close up.',2.6,500,SUB); text(px1,416,'Scale 1:500 at A3',2.6,700,SUB,'end')
w('</svg>')
open('/work/plan/plan.html','w').write('<!DOCTYPE html><html><head><meta charset="utf-8"><title>Highlands kart track: racing line plan</title><style>@font-face{font-family:InterT;font-weight:100 550;src:url(fonts/Inter-Medium.ttf)}@font-face{font-family:InterT;font-weight:600;src:url(fonts/Inter-SemiBold.ttf)}@font-face{font-family:InterT;font-weight:700;src:url(fonts/Inter-Bold.ttf)}@font-face{font-family:InterT;font-weight:800 900;src:url(fonts/Inter-ExtraBold.ttf)}@page{size:297mm 420mm;margin:0}html,body{margin:0;background:#fff}svg{display:block;width:297mm;height:420mm}</style></head><body>'+'\n'.join(o_)+'</body></html>')
print('ok')
