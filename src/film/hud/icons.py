"""two pedal icon styles side by side, full size and phone size"""
import sys; sys.path.insert(0,'/work/film'); import hud as H, numpy as np, cv2, skia, math
S=skia.Surface(1920,620); c=S.getCanvas(); c.clear(skia.Color(60,66,70))
P=H.paint
def shoe():
    p=skia.Path(); p.moveTo(2,-3); p.lineTo(80,-3); p.cubicTo(84,-3,86,-10,83,-16); p.cubicTo(79,-23,68,-24,60,-27); p.cubicTo(50,-31,45,-39,40,-47); p.lineTo(8,-47); p.cubicTo(9,-36,0,-28,0,-14); p.cubicTo(0,-8,0,-3,2,-3); p.close(); return p
SH=shoe()
def side(c,kind,x,y,s,col):                    # y = floor line; s = scale (1 = 100 px)
    c.save(); c.translate(x,y); c.scale(s,s); st=lambda w:P(col,1.,Style=skia.Paint.kStroke_Style,StrokeWidth=w,StrokeCap=skia.Paint.kRound_Cap)
    th,gap={'off':(46,17),'half':(32,0),'full':(12,0),'brake':(38,0)}[kind]
    c.drawLine(22,0,128,0,st(7))                # floor
    c.save(); c.translate(34,-8); c.rotate(-th)
    if kind=='brake': c.drawLine(56,3,92,3,st(11)); c.restore(); c.save(); c.translate(34,-8); c.rotate(-th); c.drawLine(74,6,84,40,st(7))
    else: c.drawLine(0,2,90,2,st(9))
    c.restore(); c.save(); c.translate(34,-8); c.rotate(-th-(9 if kind=='off' else 0)); c.translate(0,-6-gap); c.drawPath(SH,P(col)); c.restore()
    c.restore()
def arrow(p,x,y,h,w,up):                        # solid arrow, y = centre
    k=-1 if up else 1; s=w*.36; p.moveTo(x,y+k*h/2); p.lineTo(x+w/2,y+k*(h/2-w*.56)); p.lineTo(x+s/2,y+k*(h/2-w*.56)); p.lineTo(x+s/2,y-k*h/2); p.lineTo(x-s/2,y-k*h/2); p.lineTo(x-s/2,y+k*(h/2-w*.56)); p.lineTo(x-w/2,y+k*(h/2-w*.56)); p.close()
def pad(c,kind,x,y,s,col,bg):                   # y = bottom; pad with grip bars, filled as far as it is pressed
    c.save(); c.translate(x,y-100*s); c.scale(s,s); w=58; R=skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(0,0,w,100),13,13); v={'off':0.,'half':.5,'full':1.,'brake':.2}[kind]
    c.save(); c.clipRRect(R,True); c.drawRect(skia.Rect.MakeXYWH(0,100*(1-v),w,100*v),P(col)); c.restore()
    I=skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(3.5,3.5,w-7,93),10,10); c.drawRRect(I,P(col,1.,Style=skia.Paint.kStroke_Style,StrokeWidth=7))
    for yy in (26,50,74): c.drawLine(17,yy,w-17,yy,P(bg if yy>100*(1-v)+2 else col,1.,Style=skia.Paint.kStroke_Style,StrokeWidth=7,StrokeCap=skia.Paint.kRound_Cap))
    q=skia.Path(); arrow(q,w+34,50,78 if kind!='half' else 56,42,kind in('off','half')); c.drawPath(q,P(col)); c.restore()
K=[('off','LIFT',(247,164,0),(20,23,26)),('half','HALF LIFT',(247,164,0),(20,23,26)),('brake','BRAKE 20%',(220,47,49),(255,255,255)),('full','FULL THROTTLE',(27,100,190),(255,255,255))]
for r,fn in enumerate(('side','pad')):
    for i,(k,t,bg,fg) in enumerate(K):
        x,y=20+i*475,30+r*300
        for j,(b,g) in enumerate(((H.INK,H.WHITE),(bg,fg))):
            yy=y+j*140; c.drawRect(H.rect(x,yy,460,128),P(b)); 
            if fn=='side': side(c,k,x+6,yy+103,.86,g)
            else: pad(c,k,x+24,yy+108,.88,g,b)
            H.text(c,x+145,yy+82,t,38,col=g)
im=S.makeImageSnapshot().toarray(colorType=skia.ColorType.kRGBA_8888_ColorType)[...,[2,1,0]]; small=cv2.resize(im,(480,155),interpolation=cv2.INTER_AREA); z=np.zeros((155,1920,3),np.uint8); z[:,:480]=small; cv2.imwrite('hud/p2/icons.png',np.vstack([im,z]))
