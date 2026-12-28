import sys; sys.path.insert(0,'/work/py')
from plandata import *
import html,json,glob
LATE='0.7 to 0.8'      # waiting for the FULL mark before pressing (both models)
D='/work/plan/'; BLUE,AMB,RED='#1b64be','#f7a400','#dc2f31'; INK='#14171a'; SUB='#59616a'
st=np.where(brk>.02,2,np.where(thr<.95,1,0)); COLS=[BLUE,AMB,RED]; pts=np.vstack([P,P[:1]]); A={a['c']:a for a in ACT}
import re
import re as _re
def crop_svg(x0,y0,w,h,mm_w,karts=(),bars=(),apex=(),base='base_model.jpg',lw=.42,s0=None,s1=None,nums=(),labels=()):
    """x0,y0 = lower-left in local metres. SVG user unit = 1 m."""
    q=lambda p:(p[0]-x0,(y0+h)-p[1]); pth=lambda Q:'M'+'L'.join(f'{a:.3f},{b:.3f}' for a,b in map(q,Q)); o=[]
    o.append(f'<svg viewBox="0 0 {w} {h}" style="width:{mm_w}mm;height:{mm_w*h/w:.2f}mm" class="crop"><image href="{base}" x="{-84-x0}" y="{y0+h-104}" width="180" height="208" preserveAspectRatio="none"/>')
    for E_ in (left,right): o.append(f'<path d="{pth(np.vstack([E_,E_[:1]]))}" fill="none" stroke="#fff" stroke-width=".1" opacity=".7"/>')
    for q_,c in bars:
        i=at(q_); hh=hd[i]; n_=np.array([-np.sin(hh),np.cos(hh)]); a=q(P[i]+n_*(cL[i]+.685)); b=q(P[i]-n_*(cR[i]+.685))
        o.append(f'<line x1="{a[0]:.2f}" y1="{a[1]:.2f}" x2="{b[0]:.2f}" y2="{b[1]:.2f}" stroke="#fff" stroke-width=".62"/><line x1="{a[0]:.2f}" y1="{a[1]:.2f}" x2="{b[0]:.2f}" y2="{b[1]:.2f}" stroke="{c}" stroke-width=".36"/>')
    o.append(f'<path d="{pth(pts)}" fill="none" stroke="#fff" stroke-width="{lw*1.75}" stroke-linejoin="round"/>'); i=0
    while i<N:
        j=i
        while j<N and st[j]==st[i]: j+=1
        o.append(f'<path d="{pth(pts[i:j+1])}" fill="none" stroke="{COLS[st[i]]}" stroke-width="{lw*(1.25 if st[i]==2 else 1)}"/>'); i=j
    for q_ in karts:
        i=at(q_); hh=hd[i]; c_,s_=np.cos(hh),np.sin(hh); R=np.array([[c_,-s_],[s_,c_]])
        body=np.array([(1.02,.30),(.86,.56),(.5,.685),(-.8,.685),(-.96,.52),(-.96,-.52),(-.8,-.685),(.5,-.685),(.86,-.56),(1.02,-.30)])@R.T+P[i]; o.append(f'<path d="{pth(body)}Z" fill="{INK}" fill-opacity=".88" stroke="#fff" stroke-width=".12"/>')
        nose=np.array([(.8,0),(.35,.28),(.35,-.28)])@R.T+P[i]; o.append(f'<path d="{pth(nose)}Z" fill="#fff"/>'); hel=q(np.array([-.12,0])@R.T+P[i]); o.append(f'<circle cx="{hel[0]:.2f}" cy="{hel[1]:.2f}" r=".19" fill="{COLS[st[i]]}" stroke="#fff" stroke-width=".07"/>')
    for q_ in apex:
        x,y=q(P[at(q_)]); o.append(f'<path d="M{x:.2f},{y-.5:.2f}l.5,.5l-.5,.5l-.5,-.5Z" fill="#fff" stroke="{INK}" stroke-width=".14"/>')
    for (x,y),t_ in nums:
        X,Y=q((x,y)); o.append(f'<circle cx="{X:.2f}" cy="{Y:.2f}" r="{1.12*w/34:.2f}" fill="{INK}" stroke="#fff" stroke-width="{.16*w/34:.2f}"/><text x="{X:.2f}" y="{Y+.42*w/34:.2f}" font-size="{1.15*w/34:.2f}" font-weight="700" fill="#fff" text-anchor="middle">{t_}</text>')
    for (x,y),t_,c in labels:
        X,Y=q((x,y)); wd=.62*len(t_)+1.1; o.append(f'<rect x="{X-wd/2:.2f}" y="{Y-.88:.2f}" width="{wd:.2f}" height="1.76" rx=".34" fill="{c}"/><text x="{X:.2f}" y="{Y+.40:.2f}" font-size="1.08" font-weight="800" fill="{INK if c==AMB else "#fff"}" text-anchor="middle">{t_}</text>')
    # scale bar
    k=w/34; o.append(f'<g class="sb"><rect x="{.8*k:.2f}" y="{h-2.9*k:.2f}" width="{5+1.4*k:.2f}" height="{2.2*k:.2f}" rx="{.35*k:.2f}" fill="{INK}" fill-opacity=".82"/><rect x="{1.5*k:.2f}" y="{h-1.42*k:.2f}" width="5" height="{.3*k:.2f}" fill="#fff"/><text x="{1.5*k:.2f}" y="{h-1.78*k:.2f}" font-size="{.95*k:.2f}" font-weight="700" fill="#fff">5 m</text></g>')
    return ''.join(o)+'</svg>'
def nb(h):      # a number and its unit stay on one line
    return _re.sub(r'>[^<]+<',lambda m:_re.sub(r'(\d) (s|m|cm|kg|g|km/h|%)(?=[\s.,;:)<]|$)','\\1\u00a0\\2',_re.sub(r'\b([Tt]urns?|lap|laps|Laps) (\d)','\\1\u00a0\\2',m.group(0))),h)

# damp track, about 20% less grip (same model, py/vplan.py dab20 1.14): the same six places, earlier
D_=[(52.8,70.9,None),(106.8,127.8,None),(204.,230.2,(212.1,224.2)),(272.,299.,None),(348.,380.1,(357.1,368.1)),(541.5,570.2,None)]; VD=[40.3,37.3,33.2,34.3,30.9,35.1]
_s=np.asarray(s)[:N]; st=np.zeros(N,int)
for a_,b_,br_ in D_:
    st[(_s>=a_)&(_s<b_)]=1
    if br_: st[(_s>=br_[0])&(_s<br_[1])]=2
def card():
    W=[('1','LIFT','3 kart lengths before the RD mark'),('2','LIFT','3 kart lengths before Castrol mark'),('3','LIFT, BRAKE 20% FOR 1 s','3–4 kart lengths before tyre nose'),('4','LIFT','4 kart lengths before tyres curve'),('5','LIFT, BRAKE 20% FOR 1 s','3–4 kart lengths before Pirelli'),('6','LIFT BEFORE TURN 16','6 kart lengths earlier than dry')]
    r=''
    for (k,d,w),a in zip(W,ACT):
        c=RED if a['kind']=='brake' else AMB; r+=f'<div class="r"><span class="n" style="background:{c};color:{"#fff" if c==RED else INK}">{k}</span><div><b>{d}</b><i>{w}</i></div><u>{VD[int(k)-1]:.0f}</u></div>'
    MX,MY,MW,MH=-84,-82.5,180,159   # the whole lap, full width of the phone
    def mc(a,dx,dy):
        p=P[at(a['on'] if 'on' in a else a['lift'])]+np.array([dx,dy]); X,Y=p[0]-MX,(MY+MH)-p[1]; c=RED if a['kind']=='brake' else AMB
        return f'<circle cx="{X:.1f}" cy="{Y:.1f}" r="6.1" fill="{c}" stroke="#fff" stroke-width="1"/><text x="{X:.1f}" y="{Y+2.7:.1f}" font-size="7.6" font-weight="800" text-anchor="middle" fill="{"#fff" if c==RED else INK}">{a["n"]}</text>'
    m=crop_svg(MX,MY,MW,MH,92,base='base_model.jpg',lw=2.0).replace('</svg>',''.join(mc(a,*d) for a,d in zip(ACT,[(-10,-3),(-10,1),(-10.5,1),(-9,3),(-10.5,-3),(9,6)]))+'</svg>'); m=re.sub(r'<g class="sb">.*?</g>','',m)
    return f'<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>@font-face{{font-family:InterT;font-weight:100 650;src:url(fonts/Inter-SemiBold.ttf)}}@font-face{{font-family:InterT;font-weight:700 900;src:url(fonts/Inter-ExtraBold.ttf)}}*{{box-sizing:border-box}}body{{margin:0;width:360px;height:720px;background:#14171a;color:#fff;font-family:InterT;overflow:hidden}}.crop{{display:block;width:360px!important;height:318px!important}}.h{{display:flex;justify-content:space-between;align-items:baseline;padding:8px 16px 5px;border-bottom:1px solid #3a4148}}.h b{{font-size:17px;letter-spacing:-.2px}}.t{{position:absolute;left:0;right:0;bottom:0;height:54px;background:#1b64be;padding:9px 16px 0}}.t b{{display:block;font-size:17px;letter-spacing:-.2px;line-height:1.15}}.t i{{font-style:normal;font-size:13.4px;line-height:1.2;display:block;margin-top:1px}}.h span{{font-size:11px;color:#aab3bb}}.r{{display:grid;grid-template-columns:32px 1fr 44px;gap:11px;align-items:center;padding:6.4px 16px;border-bottom:1px solid #2a3036}}.n{{width:32px;height:32px;line-height:32px;border-radius:7px;text-align:center;font-weight:800;font-size:19px}}.r b{{display:block;font-size:16.6px;line-height:1.1;letter-spacing:.1px}}.r i{{font-style:normal;font-size:13.4px;color:#c6cdd3;line-height:1.2;display:block;margin-top:2px}}.r u{{text-decoration:none;font-size:21px;font-weight:800;text-align:right}}</style></head><body>{m}<div class="h"><b>Damp track: lift earlier</b><span>slowest km/h</span></div>{r}<div class="t"><b>Start even earlier, then work closer</b><i>Worked out for 20% less grip. 51.5 s is very good.</i></div></body></html>'

open(D+'card_damp.html','w').write(nb(card()))
