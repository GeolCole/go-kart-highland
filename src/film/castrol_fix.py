"""Castrol board as it stands at the track: roundel, heavy upright lettering, thin capsule outline (own drawing, compared with the lap video by eye).
apply(): replaces the object castrol_name in the opened scene. geometry(): plain polygons for the game."""
import math, numpy as np
A_,B_,Z0,H,LEAN=(-11.85,33.75),(-7.05,32.80),.40,1.20,.02; L_=math.hypot(B_[0]-A_[0],B_[1]-A_[1])
CX,CY=1.13,.605
def arc(r,a0,a1,n=40,cx=CX,cy=CY): return [(cx+r*math.cos(a),cy+r*math.sin(a)) for a in np.linspace(a0,a1,n)]
def seg(r,y0,up,n=36):      # part of a disc above or below a horizontal line
    a=math.asin(y0/r); return arc(r,a,math.pi-a,n) if up else arc(r,math.pi-a,2*math.pi+a,n)
def capsule(x0,x1,y0,y1,w):
    r=(y1-y0)/2; cy=(y0+y1)/2; f=lambda r,g:[(x1-g+(r)*math.cos(a),cy+r*math.sin(a)) for a in np.linspace(-math.pi/2,math.pi/2,24)]+[(x0+g+(r)*math.cos(a),cy+r*math.sin(a)) for a in np.linspace(math.pi/2,1.5*math.pi,24)]
    o=f(r,r); i=f(r-w,r); n=len(o); return [[o[k],o[(k+1)%n],i[(k+1)%n],i[k]] for k in range(n)]
def ring(r0,r1,a0,a1,n=40):
    o=arc(r1,a0,a1,n); i=arc(r0,a0,a1,n); return [[o[k],o[k+1],i[k+1],i[k]] for k in range(n-1)]
def geometry():
    """list of (material, layer, polygon) in the plane of the board, metres from its lower left corner seen from the track"""
    g=[('green',1,arc(.425,0,2*math.pi,72)[:-1])]
    g+=[('white',2,q) for q in ring(.315,.365,math.radians(70),math.radians(262))]                    # white sickle on the left
    g+=[('white',2,[(CX-.30,CY-.105),(CX+.44,CY-.105),(CX+.44,CY+.105),(CX-.30,CY+.105)])]            # white band to the right edge
    g+=[('red',3,[(CX-.06,CY-.062),(CX+.40,CY-.062),(CX+.40,CY+.062),(CX-.06,CY+.062)])]              # red bar
    g+=[('dark',1,q) for q in capsule(.52,4.52,.075,1.135,.012)]
    return g
def apply(font='/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'):
    import bpy; from mathutils import Matrix
    old=bpy.data.objects.get('castrol_name')
    if old is None: print('castrol_fix: no board here'); return
    d=((B_[0]-A_[0])/L_,(B_[1]-A_[1])/L_); F=Matrix.Translation(((A_[0]+B_[0])/2,(A_[1]+B_[1])/2,0))@Matrix.Rotation(math.atan2(d[1],d[0]),4,'Z')@Matrix.Translation((0,0,Z0))@Matrix.Rotation(-LEAN,4,'X')@Matrix.Translation((-L_/2,-.0118,0))@Matrix.Rotation(math.pi/2,4,'X')
    M=bpy.data.materials; mt={'green':M.get('ST_ink_green'),'white':M.get('ST_board_white'),'red':M.get('ST_ink_red'),'dark':M.get('ST_ink_black')}; cols=list(old.users_collection); assert all(mt.values()),mt
    V=[];Q=[];mi=[]; names=list(mt)
    for m,l,p in geometry(): k=len(V); V+=[tuple(F@__import__('mathutils').Vector((x,y,.0007*l))) for x,y in p]; Q.append(tuple(range(k,k+len(p)))); mi.append(names.index(m))
    me=bpy.data.meshes.new('castrol_round'); me.from_pydata(V,[],Q); [me.materials.append(mt[n]) for n in names]; me.polygons.foreach_set('material_index',mi); me.update(); o=bpy.data.objects.new('castrol_round',me); [c.objects.link(o) for c in cols]
    import os
    if not os.path.exists(font): font=next((p for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf',B+'plan/fonts/Inter-ExtraBold.ttf') if os.path.exists(p)),font)
    cu=bpy.data.curves.new('ct','FONT'); cu.body='Castrol'; cu.font=bpy.data.fonts.load(font,check_existing=True); cu.size=1; cu.resolution_u=5; cu.offset=.030; cu.space_character=1.02; t=bpy.data.objects.new('ct',cu); bpy.context.scene.collection.objects.link(t); bpy.context.view_layer.update()
    mn=bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(t); v=np.zeros(len(mn.vertices)*3); mn.vertices.foreach_get('co',v); v=v.reshape(-1,3); lo,hi=v[:,:2].min(0),v[:,:2].max(0); W_,H_=2.62,.70; v[:,:2]=(v[:,:2]-(lo+hi)/2)*np.array([W_,H_])/(hi-lo)+np.array([3.02,.61]); v[:,2]=.0009
    R=np.array(F); v=v@R[:3,:3].T+R[:3,3]; mn.vertices.foreach_set('co',v.ravel()); mn.materials.clear(); mn.materials.append(mt['red']); mn.update(); o2=bpy.data.objects.new('castrol_text',mn); [c.objects.link(o2) for c in cols]; bpy.data.objects.remove(old); print('castrol_fix: board renewed')
B='/work/'
