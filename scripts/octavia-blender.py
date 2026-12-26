"""Octavia IV liftback, original Blender model for the local Among The City A/B.

From the project directory, after atc-heavy --status shows space, run
"$HOME/.local/bin/atc-heavy" -- /Applications/Blender.app/Contents/MacOS/Blender \
  --background --factory-startup --threads 1 --python-exit-code 1 \
  --python scripts/octavia-blender.py -- /path/to/external/output [front|rear|side]
Positions in this script use game metres. The Blender scene is Z up.
"""
import json
import struct
import sys
from collections import defaultdict
from math import cos, sin, pi, sqrt, exp, hypot
from pathlib import Path

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
OUT = Path(args[0]).resolve()
OUT.mkdir(parents=True, exist_ok=True)
ROOT = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene

# Materials are kept separate for editing. The export batches the body into
# the existing per-vertex car material, and the wheel into the one rim material.
materials, palette = {}, {}
def finish(name, rgb, rough, metal=0, kind='detail', **extras):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    c = [((int(rgb[i:i+2],16)/255 + .055)/1.055)**2.4 for i in (0,2,4)] + [1.]
    mat.diffuse_color = c
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = c
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = rough
    if kind == 'paint':
        shader.inputs['Coat Weight'].default_value = .82
        shader.inputs['Coat Roughness'].default_value = .12
    if kind in ('head', 'tail'):
        shader.inputs['Emission Color'].default_value = c
        shader.inputs['Emission Strength'].default_value = 1.8
    materials[name] = mat
    palette[name] = dict(kind=kind, rgb=int(rgb,16), rough=rough, metal=metal, **extras)

finish('Enamel','477ca7',.3,.52,'paint')
finish('Windscreen','172934',.085,.19,'glass')
finish('Backlight','162532',.09,.22,'glass')
finish('Door glass','172835',.09,.23,'glass')
finish('Quarter glass','14212e',.095,.22,'glass')
finish('Frit','0c0f13',.16,.22)
finish('Seal','17191c',.66)
finish('Recess','090a0d',.87)
finish('Mesh','20252c',.54,.22)
finish('Basalt','343941',.37,.52)
finish('Polished','e4ebf3',.145,.84)
finish('Satin','a8b2bc',.29,.72)
finish('Gunmetal','555e6a',.26,.68)
finish('Mirror','7c9ab4',.09,.91)
finish('Lens','111823',.08,.38,shot='head')
finish('Optic','344354',.10,.66,shot='head')
finish('Vacuum metal','748394',.14,.86,shot='head')
finish('Baffle','090e16',.29,.34,shot='head')
finish('Glass edge','b5c5ce',.13,.53,shot='head')
finish('Chrome shadow','48515e',.21,.88)
finish('Reflector','92b7cd',.13,.77,shot='head')
finish('Diode','e6f4ff',.1,0,'head')
finish('Projector','c3e1ff',.1,0,'head',gate=1)
finish('Garnet','59111a',.14,.28,shot='tail')
finish('Crystal red','ac1221',.16,.23,shot='tail')
finish('Running light','fc1523',.12,0,'tail',gate=.62)
finish('Stop light','881019',.12,0,'brake')
finish('Amber','ffae11',.2,0,'indicator')
finish('Plate','f4f4ed',.42,0,'plate')
finish('Roundel','b0bec5',.25,.4,'badge')
finish('Script','c3ceda',.25,.4,'badge')
finish('Tyre','1d1f22',.78)
finish('Sidewall','292b2e',.66)
finish('Tread','101114',.88)
finish('Rotor','66696d',.42,.65)
finish('Milled','ced5dc',.22,.8)
# A clear outer cover spans the whole reflector assembly. Mark only the
# glass and the covered parts so the base fleet keeps its original finish.
for name in ['Windscreen','Backlight','Door glass','Quarter glass',
             'Lens','Optic','Baffle','Vacuum metal','Glass edge','Projector','Diode']:
    palette[name]['covered']=True

def clamp(a, lo=0, hi=1):
    return min(hi, max(lo, a))

def mix(a, b, t):
    return a+(b-a)*t

def ease(a):
    t = clamp(a)
    return t*t*(3-2*t)

def seq(a,b,n):
    return [mix(a,b,i/n) for i in range(n+1)]

def blend(points, x, smooth=True):
    """Piecewise monotone Hermite curve. No overshoot at close shut lines."""
    if x <= points[0][0]:
        return points[0][1]
    if x >= points[-1][0]:
        return points[-1][1]
    def delta(j):
        return (points[j+1][1]-points[j][1])/(points[j+1][0]-points[j][0])
    def slope(j):
        if j==0 or j==len(points)-1:
            return delta(min(j,len(points)-2))
        a,b = delta(j-1),delta(j)
        return 2*a*b/(a+b) if a*b>0 else 0
    i=0
    while points[i+1][0]<x:
        i+=1
    a,b = points[i],points[i+1]
    d=b[0]-a[0]
    t=(x-a[0])/d
    if not smooth:
        return mix(a[1],b[1],t)
    return mix(a[1],b[1],ease(t))+d*t*(1-t)*((1-t)*slope(i)-t*slope(i+1))

def coords(p):
    x,h,z=p
    return (x,-z,h)

def game(p):
    return (p.x,p.z,-p.y)

X,Y,Z = (1,0,0),(0,1,0),(0,0,1)
def scaled(a,s):
    return tuple(v*s for v in a)

# Each parametric patch shares vertices internally. Patch boundaries are
# split only for the hard bends, gaskets, glazing and material transitions.
parts = defaultdict(lambda: ([],[],[]))
component='Body'
panes={}
def grid(mat, us, vs, point, normal, *, mirror=False, uv=None, wrap=False):
    verts,faces,tex=parts[component,mat]
    for side in ([1,-1] if mirror else [1]):
        start=len(verts)
        for v in vs:
            for u in us:
                x,y,z=point(u,v)
                verts.append((side*x,y,z))
                if uv:
                    tex.append(uv(u,v))
        n=len(us)
        # Determine winding once per patch, including the mirrored copy.
        a=start+(len(vs)//2-1)*n+(n-1)//2
        e=Vector(verts[a])
        cross=(Vector(verts[a+1])-e).cross(Vector(verts[a+n])-e)
        reverse = cross.dot(Vector((side*normal[0],*normal[1:])))<0
        for j in range(len(vs)-1):
            for i in range(n if wrap else n-1):
                a=start+j*n+i
                b=start+j*n+(i+1)%n
                f=(a,b,b+n,a+n)
                faces.append(f[::-1] if reverse else f)

def pane(name,us,vs,fn,normal,side=False):
    grid(name,us,vs,fn,normal,mirror=side)
    frame=[fn(u,vs[0]) for u in us]+[fn(u,vs[-1]) for u in reversed(us)]
    panes[name]=dict(view='side' if side else 'top', stride=len(us),rows=vs,
                     poly=[[round(a,4) for a in ((z,y) if side else (x,z))] for x,y,z in frame])

def tube(mat,path,r=.003,n=6,mirror=False):
    pts=[Vector(p) for p in path]
    rings=[]
    for i,p in enumerate(pts):
        d=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized()
        if not i:
            axis=min(map(Vector,(X,Y,Z)),key=lambda a:abs(a.dot(d)))
        axis=(axis-d*axis.dot(d)).normalized()
        v=d.cross(axis)
        rings.append([p+r*(axis*cos(t)+v*sin(t)) for t in seq(0,2*pi,n)[:-1]])
    grid(mat,range(n),range(len(pts)),lambda u,j:rings[j][u],
         rings[max(0,len(pts)//2-1)][(n-1)//2]-pts[max(0,len(pts)//2-1)],mirror=mirror,wrap=True)

def oval(mat,center,rad,mirror=True,tilt=0,n=12):
    cx,cy,cz=center
    a,b,c=rad
    # Longitude about vertical. Both poles end in very small flat rings.
    def point(t,f):
        x=a*cos(t)*cos(f)
        return cx+x,cy+b*sin(f),cz+c*sin(t)*cos(f)+x*tilt
    grid(mat,seq(0,2*pi,n)[:-1],seq(-1.535,1.535,7),point,(-1,0,0),mirror=mirror,wrap=True)

# Longitudinal stations at the bumper returns. Crease and sill lines run
# continuously from one face around both corners all the way to the other.
F,R=-1.795,2.035
def belt(z):
    return blend([(F,.857),(-1.68,.867),(-1.47,.886),(-1.13,.915),(-.94,.931),(-.52,.953),
                  (.45,.991),(1.24,1.024),(1.76,1.05),(R,1.065)],z)
def rocker(z):
    return .156+.041*ease((-z-1.42)/.375)+.065*ease((z-1.48)/.555)
def waist(z):
    return .908-.019*ease((-z-1.19)/.605)-.024*ease((z-1.31)/.725)
def arch(z):
    return min(abs(z+1.343),abs(z-1.343))
def flank(z,h):
    d=belt(z)-h
    # One shoulder highlight and a taut, gently tapered door skin. Keep
    # the sill return below the middle of the doors and bumper corners.
    top=blend([(0,-.065),(.007,-.046),(.023,-.03),(.056,-.013),(.081,-.003),
               (.09,0),(.098,-.001),(.122,-.005),(.185,-.0065),(.72,-.011)],d)
    lower=blend([(0,-.056),(.016,-.03),(.043,-.012),(.087,-.004),
                 (.111,-.004),(.15,-.009),(.22,-.005),(.34,0)],h-rocker(z))
    radius=hypot(arch(z),max(0,h-.31))
    flare=.012*ease((.48-radius)/.11)
    return waist(z)+top+lower+flare*ease(d/.14)
def edge(z):
    return flank(z,belt(z))

# The upper shoulder uses the same sampling above both wheel cuts. The
# lower rows contract into the rolled arch, leaving a true open wheel well.
lower_rows=[0,.036,.092,.183,.236,.315,.46,.59,.72,.84,.93,1]
shoulder=[.185,.122,.098,.09,.081,.056,.023,.007,0]
rows=list(range(len(lower_rows)+len(shoulder)-1))
def side_h(z,j,lo):
    cap=belt(z)-.185
    if j<len(lower_rows):
        return mix(lo,cap,lower_rows[j])
    return belt(z)-shoulder[j-len(lower_rows)+1]

stations=[]
for i,ax in enumerate([-1.343,1.343]):
    a=ax-.374
    b=ax+.374
    stations.extend((z,rocker(z)) for z in seq(F if not i else -1.343+.374,a,3 if not i else 24)[:-1])
    ring=[(a,rocker(a)),(a+.004,.23)]
    ring.extend((ax+.368*sin(t),.308+.372*cos(t)) for t in seq(-pi/2,pi/2,26))
    ring.extend([(b-.004,.23),(b,rocker(b))])
    stations.extend(ring[:-1])
    def liner(p,k):
        z,h=p
        x=flank(z,h)
        return (x-[0,.006,.02,.065,.285][k],h-[0,.004,.005,.006,.006][k],z)
    grid('Enamel',ring,[0,1,2],liner,(0,-1,0),mirror=True)
    grid('Recess',ring,[2,3,4],liner,(0,-1,0),mirror=True)
    grid('Recess',ring,[0,1],lambda p,k:(.592,mix(.16,p[1],k),p[0]),X,mirror=True)
stations.extend((z,rocker(z)) for z in seq(1.343+.374,R,6))
def side_pt(p,j):
    z,lo=p
    h=side_h(z,j,lo)
    return flank(z,h),h,z
grid('Enamel',stations,rows,side_pt,X,mirror=True)
grid('Recess',[-.61,.61],[-2.05,2.26],lambda x,z:(x,.154,z),(0,-1,0))
for a,b in [(F,-1.717),(-.969,.969),(1.717,R)]:
    grid('Seal',seq(a,b,10),[0,1],lambda z,v:(mix(flank(z,rocker(z)),.60,v),rocker(z),z),(0,-1,0),mirror=True)


# The bumper, lamps and trim share one convex plan. The centre has a
# horizontal tangent in plan and the return meets the side tangentially.
def end(rear):
    return R if rear else F
def axis(rear):
    return 1 if rear else -1
def span(a):
    return a*(1.2-.2*a**5)
def sweep(a):
    return .21*a**2+.09*a**4+.70*a**6

def top_h(rear,q):
    a=abs(q)
    if not rear:
        # The hood shuts directly onto the grille and both upper light
        # edges. The outer fender rises out of the corner of each lens.
        return blend([(0,.720),(.07,.720),(.14,.738),(.36,.746),
                      (.56,.781),(.78,.828),(.88,.841),(1,belt(F))],a)
    return belt(R)+.021*(1-span(a)**2)+.020*(1-sweep(a))*ease((a-.72)/.28)
def bottom_h(rear,q):
    return mix(.264 if rear else .18,rocker(end(rear)),abs(q)**3)
def face(rear,q,h,lift=0):
    a=abs(q)
    z0=end(rear)
    s=axis(rear)
    k=span(a)
    f=sweep(a)
    if rear:
        # A shallow step separates the bumper shelf and the tailgate.
        # The number plate sits on a flat mounting pad, not a hollow
        # pulled out of all the neighbouring rows of the body.
        reach=blend([(.23,.321),(.305,.362),(.41,.39),(.51,.398),(.557,.395),
                     (.605,.378),(.684,.375),(.941,.374),(1.086,.383)],h)
    else:
        reach=blend([(.18,.405),(.27,.429),(.381,.442),(.44,.443),
                     (.66,.427),(.735,.414),(.86,.384)],h)
        # A shallow planar facet between the lamp and the lower intake.
        edge_q=.51+.77*(h-.393)
        bevel=clamp((a-edge_q)/.065)
        reach-=.017*bevel*ease((.96-a)/.12)*ease((h-.31)/.10)*ease((.76-h)/.10)
    # Keep the grille planar and run the shoulder only around the corner.
    # Derive side height from the same boundary rows as the fender.
    equiv=mix(rocker(z0),belt(z0),(h-bottom_h(rear,q))/(top_h(rear,q)-bottom_h(rear,q)))
    w=mix(waist(z0)-.009,flank(z0,equiv),ease((a-.54)/.46))
    # Lift graphics along the plan normal. A tangential offset at a
    # bumper corner otherwise sends the light strips through the paint.
    nx=reach*(.42*a+.36*a**3+4.2*a**5)
    nz=w*1.2*(1-a**5)
    scale=lift/hypot(nx,nz)
    return ((1 if q>=0 else -1)*(k*w+nx*scale),h,z0+s*((1-f)*reach+nz*scale))

Q=[0,.05,.07,.10,.135,.16,.2,.26,.32,.36,.38,.43,.475,.52,.57,.61,.65,.685,.72,.75,.78,.81,.84,.87,.90,.93,.96,.98,1]
def both(qs):
    return [-q for q in reversed(qs[1:])]+qs
for rear in (False,True):
    z0=end(rear)
    def bumper(q,j):
        f=(side_h(z0,j,rocker(z0))-rocker(z0))/(belt(z0)-rocker(z0))
        return face(rear,q,mix(bottom_h(rear,q),top_h(rear,q),f))
    grid('Enamel',both(Q),rows,bumper,(0,0,axis(rear)))

# One uninterrupted arc per panel. Use a separate, shallow pressed
# character line on the hood rather than raising the entire fender.
front_joint, rear_joint=-.96,2.008
def deck(rear,q,t):
    a=abs(q)
    z1=rear_joint if rear else front_joint
    x0,y0,z0=face(rear,q,top_h(rear,q))
    z=mix(z0,z1,t)
    # Use the same station on both sides of the loft. Sampling belt(z)
    # at a corner's swept z clipped it to a constant beyond F or R.
    station=mix(end(rear),z1,t)
    x=mix(x0,q*edge(z1),t)+q**5*(edge(station)-mix(edge(end(rear)),edge(z1),t))
    y=mix(y0,belt(z1)+.026*(1-a*a),t)
    y+=a**4*(belt(station)-mix(belt(end(rear)),belt(z1),t))
    bow=4*t*(1-t)
    if rear:
        y+=.003*bow*(1-a*a)
    else:
        # Short rolled leading edge followed by a gently crowned sheet.
        # Keep the two pressed lines narrow and well below a centimetre.
        roll=.021*ease((.46-a)/.33)
        y+=roll*(1-t)*ease(t/.095)
        ridge=.003*(1-ease((a-.105)/.055))+.002*exp(-((a-.61)/.080)**2)
        y+=bow*(.009*(1-a*a)+ridge*(1-a**12))
    return x,y,z
for rear in (False,True):
    ts=([0,.035,.11,.25,.43,.62,.80,1] if rear else [0,.013,.036]+seq(.065,1,16))
    grid('Enamel',both(Q),ts,lambda q,t:deck(rear,q,t),Y)
    limit=.65 if rear else .75
    tube('Seal',[(x,y+.001,z) for x,y,z in (deck(rear,limit,t) for t in ts)],.0019,5,True)
    tube('Recess',[(x,y+.001,z) for x,y,z in (deck(rear,q,0) for q in both(Q) if abs(q)<=limit)],.0023,5)

# The roof, window belt and rails form a continuous set of sections.
# Use the same functions on the glass surfaces to follow both curvatures.
roof_profile=[(front_joint,0),(-.855,.032),(-.67,.127),(-.40,.263),(-.18,.366),
              (.02,.414),(.25,.438),(.53,.443),(.83,.422),(1.06,.38),
              (1.32,.306),(1.61,.189),(1.89,.058),(rear_joint,0)]
def rise(z):
    return blend(roof_profile,z)
def upper(z,d):
    return edge(z)-d*(.226+.285*d)
def rail(z):
    return upper(z,rise(z))-.034*ease(rise(z)/.076)
def roof(z,t):
    r=rise(z)
    bend=ease(r/.076)
    crown=.026*(1-t*t)+bend*blend([(0,.012),(.38,.011),(.72,.009),(.91,.006),(1,0)],abs(t))
    return t*rail(z),belt(z)+r+crown,z

zs=sorted(set([round(z,5) for z in seq(front_joint,rear_joint,50)]+[p[0] for p in roof_profile]))
U=both([0,.18,.36,.53,.69,.8,.89,.95,1])
grid('Enamel',U,zs,lambda u,z:roof(z,u),Y)
def cant(z,k):
    r=rise(z)
    b=ease(r/.076)
    if k<=6:
        d=(r-b*.037)*k/6
        return upper(z,d),belt(z)+d,z
    u=(k-6)*pi/8
    return rail(z)+(.034*b + upper(z,r-b*.037)-upper(z,r))*cos(u),belt(z)+r-.037*b*(1-sin(u)),z
grid('Enamel',zs,range(11),cant,X,mirror=True)

component='Glazing'
# Laminated glass, black frit, inset washer jets and a rear stop strip.
def screen(rear,u,v,lift=.006):
    a=abs(u)
    if rear:
        z=mix(1.195+.055*a*a,1.974-.102*a*a,v)
        w=mix(.922,.878,v)
    else:
        z=mix(-.925+.158*a*a,-.124+.066*a*a,v)
        w=mix(.946,.925,v)
    x,y,z=roof(z,u*w)
    return x,y+lift,z
for rear,name in [(False,'Windscreen'),(True,'Backlight')]:
    us=seq(-1,1,18)
    vs=seq(0,1,11)
    grid('Frit',us,vs,lambda u,v:screen(rear,u,v,.0045),Y)
    pane(name,us,vs,lambda u,v:screen(rear,u*.967,mix(.032,.954 if rear else .973,v),.009),Y)
    if rear:
        grid('Stop light',seq(-.295,.295,8),[.044,.076],lambda u,v:screen(True,u,v,.012),Y)
        for f in seq(.16,.88,9):
            grid('Gunmetal',seq(-.94,.94,16),[f,f+.00155],lambda u,v:screen(True,u,v,.011),Y)
    else:
        for i in [-1,0]:
            tube('Seal',[screen(False,u,.033+.006*sin((u-i)*pi),.015) for u in seq(i+.09,i+.91,10)],.0035,6)
            tube('Seal',[screen(False,i+.335,.01,.01),screen(False,i+.508,.039,.015)],.003,5)
        grid('Frit',seq(-1,1,6),[0,.21,1],lambda u,v:
             screen(False,u*(.065+.075*v),.835+.15*v+.014*u*u,.012),Y)

# The side daylight opening is drawn on the convex outer pillar surface.
def window(z,v,lift):
    low=blend([(-.685,.009),(-.51,.005),(.4,.003),(1.02,.009),(1.32,.024),(1.55,.069)],z)
    high=rise(z)-blend([(-.685,.088),(-.41,.066),(.25,.054),(.96,.059),(1.28,.071),(1.55,.115)],z)
    d=mix(low,max(low+.009,high),v)
    return upper(z,d)+lift,belt(z)+d,z
A,B=-.686,1.559
grid('Frit',seq(A,B,46),seq(0,1,6),lambda z,v:window(z,v,.005),X,mirror=True)
def glass_pt(a,b,slant,u,v):
    z=mix(a,b-slant*v,u)
    low=.011
    high=.012
    if a<0:
        low+=.032*ease((.13-u)/.13)
    if b>1:
        low+=.008*ease((u-.92)/.08)
        high+=.014*ease((u-.89)/.11)
    h=window(z,1,0)[1]-window(z,0,0)[1]
    inset=min(.43,low/h)
    return window(z,mix(inset,1-min(.43,high/h),v),.0105)
for name,a,b,s in [('Door glass',-.62,.273,.018),('Quarter glass',.398,1.505,.139)]:
    pane(name,seq(0,1,25),seq(0,1,6),lambda u,v:glass_pt(a,b,s,u,v),X,True)
for v in [0,1]:
    tube('Polished',[window(z,v,.01) for z in seq(A,B,48)],.0065,6,True)
for z in [A,B]:
    tube('Polished',[window(z,v,.01) for v in [0,1]],.006,5,True)
for z,rake,w in [(.33,.015,.006),(1.206,.095,.017)]:
    grid('Frit',[z-w,z+w],seq(0,1,7),lambda p,v:window(p-rake*v,v,.014),X,mirror=True)
# Roof ditch mouldings.
for sign in [1,-1]:
    tube('Seal',[roof(z,.966*sign) for z in seq(-.65,1.92,36)],.0037,5)


component='Front and rear jewellery'
def strip(mat,rear,points,lift,mirror=True,steps=1):
    """Strip of samples (q, lower, upper) along the bumper perimeter."""
    samples=[]
    for a,b in zip(points,points[1:]):
        n=max(1,int(abs(a[0]-b[0])/.025+.75))
        samples.extend(tuple(mix(x,y,t) for x,y in zip(a,b)) for t in seq(0,1,n)[:-1])
    samples.append(points[-1])
    def pt(row,v):
        q,lo,hi=row
        return face(rear,q,mix(lo,hi,v),lift)
    q=samples[(len(samples)-1)//2][0]
    normal=(q**4,0,axis(rear)*(1-q**4))
    grid(mat,samples,seq(0,1,steps),pt,normal,mirror=mirror)

def line(mat,rear,path,lift,r=.003,mirror=True,n=6):
    pts=[]
    for a,b in zip(path,path[1:]):
        for t in seq(0,1,max(1,int(hypot(a[0]-b[0],a[1]-b[1])/.033+.6)))[:-1]:
            pts.append(face(rear,mix(a[0],b[0],t),mix(a[1],b[1],t),lift))
    pts.append(face(rear,*path[-1],lift))
    tube(mat,pts,r,n,mirror)

# A closed grille reveal with a bevelled chrome face and a black inner
# return. The inner and outer contours share the same break points.
outer=[(0,.492),(.291,.495),(.325,.500),(.347,.512),(.365,.532),
       (.435,.650),(.362,.743),(.14,.735),(.074,.718),(0,.718)]
inner=[(0,.515),(.283,.518),(.306,.522),(.325,.531),(.341,.549),
       (.403,.650),(.349,.715),(.14,.706),(.080,.689),(0,.689)]
def surround(mat,profile):
    # A strip connecting homologous points of two polygons. Keep long
    # spans aligned with the body even at grazing camera angles.
    rows=[]
    for i,(a,b) in enumerate(zip(outer,outer[1:])):
        n=max(1,int(hypot(a[0]-b[0],a[1]-b[1])/.025+.7))
        for t in seq(0,1,n)[:-1]:
            rows.append([tuple(mix(p[j],q[j],t) for j in [0,1])
                         for p,q in ((a,b),(inner[i],inner[i+1]))])
    rows.append([outer[-1],inner[-1]])
    def rim_pt(row,k):
        f,lift=k
        q,h=(mix(a,b,f) for a,b in zip(*row))
        return face(False,q,h,lift)
    grid(mat,rows,profile,rim_pt,(0,0,-1),mirror=True)
strip('Recess',False,[(0,.49,.716),(.08,.491,.716),(.14,.492,.732),(.31,.494,.74),
                      (.344,.505,.74),(.363,.527,.74),(.433,.649,.652)],.005,steps=6)
surround('Frit',[(-.26,.004),(-.115,.015),(.04,.023)])
surround('Chrome shadow',[(0,.022),(.12,.026)])
surround('Polished',[(.12,.026),(.25,.028),(.38,.028)])
surround('Satin',[(.38,.028),(.845,.026)])
surround('Chrome shadow',[(.845,.026),(1,.020),(1.05,.006)])
for h in [.56,.624]:
    line('Mesh',False,[(0,h),(.347 if h<.6 else .39,h)],.009,.0023,n=4)
# Deep tapered vanes, with a satin edge on one side and a dark return.
for i in range(10):
    q=.018+i*.035
    low=.513+.009*ease((q-.255)/.08)
    high=.69+.023*ease((q-.063)/.093)
    def vane(v,r):
        dx,lift=r
        u=q+.024*v*(q/.34)**2+dx
        return face(False,u,mix(low,high,v),lift+.003*sin(pi*v))
    for mat,edgepts in [('Frit',[(-.012,.006),(-.008,.016),(.005,.017),(.011,.005)]),
                        ('Gunmetal',[(-.008,.016),(-.006,.019)]),
                        ('Basalt',[(-.006,.019),(.004,.019),(.006,.017)])]:
        grid(mat,seq(0,1,6),edgepts,vane,(0,0,-1),mirror=True)
strip('Frit',False,[(0,.56,.681),(.073,.56,.681),(.081,.565,.681)],.023,steps=3)
for i in (0,.033,.066):
    line('Basalt',False,[(i,.571),(i,.673)],.025,.0012,n=4)

# Lower air dam. Keep a painted chin under the grille and leave a continuous
# band around the fog lamp housings instead of spreading them to the edge.
lower=[(0,.217,.369),(.378,.218,.370),(.465,.222,.381),
       (.526,.227,.427),(.718,.241,.494),(.787,.25,.519),(.810,.258,.501)]
strip('Recess',False,lower,.007,steps=5)
strip('Frit',False,[(.764,.25,.51),(.79,.241,.526),(.82,.225,.48),(.837,.219,.221)],.012,steps=5)
strip('Mesh',False,[(.466,.371,.386),(.53,.409,.433),(.763,.476,.515),(.792,.488,.52)],.013,steps=2)
# Staggered louvres under the licence plate, open at both corners.
for i in range(4):
    h=.241+.033*i
    q=.519 if i<2 else .454
    strip('Mesh',False,[(0,h,h+.006),(q,h+.01,h+.016)],.013)
    for j in range(11):
        u=.023+j*.041
        d=.010*(1 if i%2 else -1)
        line('Basalt',False,[(u,h+.02*u),(u+d,min(.368,h+.033+.02*u))],.012,.0017,n=4)
fog=[(.457,.304,.312),(.511,.309,.39),(.711,.349,.455),(.734,.352,.459)]
strip('Frit',False,fog,.016,steps=3)
strip('Chrome shadow',False,[(.467,.311,.314),(.519,.318,.383),(.720,.357,.45)],.018,steps=2)
strip('Lens',False,[(.474,.316,.318),(.519,.322,.378),(.714,.362,.443)],.021,steps=2)
for i in range(8):
    q=.501+.026*i
    h=.329+.20*(q-.501)
    j=.030+.172*(q-.501)
    def crystal(u,v):
        return face(False,q+u*.0125,h+j*v,.023+.008*u*u+.005*(2*v-1)**2)
    grid('Vacuum metal',[-1,-.68,0,.68,1],[0,.5,1],crystal,(.5,0,-1),mirror=True)
    strip('Glass edge',False,[(q-.009,h+.004,h+j*.28),(q+.007,h+.006,h+j*.35)],.033)
line('Satin',False,[(.501,.324),(.708,.364)],.032,.0025)
for j in range(2):
    line('Mesh',False,[(.54,.257+j*.026),(.755,.281+j*.026)],.014,.003)
line('Satin',False,[(0,.263),(.355,.265),(.443,.277),(.469,.297),(.559,.309),(.747,.344)],.022,.0038)
line('Chrome shadow',False,[(0,.211),(.37,.212),(.456,.214),(.639,.223),(.81,.248)],.013,.0034)
line('Seal',False,[(.758,.701),(.855,.696),(.925,.688),(1,.678)],.003,.0019)
line('Chrome shadow',False,[(.563,.627),(.587,.59),(.648,.596),(.638,.631),(.563,.627)],.003,.0010)

# Lamp-local coordinates. Both lenses terminate INSIDE the silhouette.
# The inner cut butts against the top bevel of the grille. Reflectors,
# shutter, running lights and indicators stay on the same shallow shell.
def inset(path,a,b):
    return [(u,mix(lo,hi,a),mix(lo,hi,b)) for u,lo,hi in path]
def lamp(u,v,lift):
    q=mix(mix(.435,.362,v),mix(.763,.750,v),u)
    h=mix(.649+.055*u**1.4,top_h(False,q)-.003,v)
    return face(False,q,h,lift)
def optic(mat,points,lift,steps=1,mirror=True):
    rows=[]
    for a,b in zip(points,points[1:]):
        n=max(1,int(abs(a[0]-b[0])/.06+.8))
        rows.extend(tuple(mix(i,j,t) for i,j in zip(a,b)) for t in seq(0,1,n)[:-1])
    rows.append(points[-1])
    grid(mat,rows,seq(0,1,steps),lambda r,v:lamp(r[0],mix(r[1],r[2],v),lift),
         (.42,0,-1),mirror=mirror)
optic('Baffle',[(0,0,1),(1,0,1)],.005,5)
optic('Lens',[(.021,.07,.948),(.966,.07,.948)],.007,5)
optic('Chrome shadow',[(.025,.929,.955),(.95,.94,.964)],.009)
optic('Optic',[(.04,.60,.625),(.47,.61,.89),(.94,.58,.926)],.0085,2)
# Two recessed, angular projector bowls. The lens catches a narrow strip
# of light at its edge, while the central shutter stays dark in daylight.
for cx,w in [(.218,.157),(.727,.184)]:
    def bowl(mat,lo,hi,lift,width=1):
        outline=[(-1,.27,.54),(-.80,.08,.92),(-.48,0,1),
                 (.68,0,.98),(.96,.205,.78),(1,.5,.61)]
        optic(mat,[(cx+t*w*width,mix(lo,hi,a),mix(lo,hi,b)) for t,a,b in outline],lift,2)
    bowl('Baffle',.255,.911,.010)
    bowl('Optic',.292,.84,.011,.908)
    bowl('Lens',.348,.81,.012,.859)
    # A convex projector with a specular highlight that follows the eye.
    # Leave only the narrow top slot emissive when low beam is switched on.
    def lens(a,b):
        x,y=a*sqrt(1-.5*b*b),b*sqrt(1-.5*a*a)
        return lamp(cx+w*.72*x,.582+.205*y,.013+.010*(1-x*x-y*y))
    grid('Optic',seq(-1,1,10),seq(-1,1,6),lens,(.42,0,-1),mirror=True)
    optic('Vacuum metal',[(cx-w*.85,.48,.54),(cx-w*.55,.338,.41),
                         (cx+w*.33,.338,.36),(cx+w*.76,.403,.451)],.014)
    optic('Projector',[(cx-w*.62,.715,.735),(cx-w*.13,.695,.732),
                       (cx+w*.60,.741,.753)],.022)
    optic('Glass edge',[(cx-w*.827,.524,.762),(cx-w*.66,.772,.794),
                        (cx-w*.34,.782,.807)],.014)
for i in range(4):
    a=.455+i*.024
    optic('Vacuum metal',[(a,.532,.839),(a+.014,.511,.79)],.012)
# A flat, broken LED signature. Deliberately separate the emitting core
# from the bright bevel to avoid an opaque white pipe around the fender.
for path in [[(.042,.076,.172),(.315,.079,.173),(.357,.112,.206)],
             [(.316,.092,.183),(.359,.115,.427),(.455,.736,.914),(.469,.87,.916)],
             [(.383,.079,.16),(.93,.086,.164)],
             [(.907,.085,.168),(.94,.119,.861),(.96,.814,.93)]]:
    optic('Glass edge',path,.014,2)
    optic('Diode',inset(path,.16,.79),.015,2)
optic('Amber',[(.045,.096,.19),(.939,.10,.197)],.019,mirror=False)

# Two-part tail lamps. The upper C runs around the quarter panel above a
# crystal notch. The blades in the liftgate stop at a narrow rubber joint.
tail=[(.286,.924,.964),(.343,.889,.969),(.447,.841,.982),(.563,.822,.997),
      (.659,.812,1.016),(.748,.823,1.026),(.799,.846,1.021),(.843,.892,1.016),
      (.93,.94,1.011),(.999,.979,1.005)]
strip('Frit',True,tail,.011,steps=4)
strip('Garnet',True,inset(tail,.037,.968),.016,steps=4)
strip('Crystal red',True,inset(tail,.631,.943),.021,steps=2)
strip('Running light',True,inset(tail,.749,.901),.025)
strip('Running light',True,[(.379,.886,.892),(.541,.848,.867),(.693,.838,.858),
                           (.744,.846,.905),(.796,.876,.968),(.85,.96,.987)],.024,steps=2)
strip('Crystal red',True,[(.739,.89,.958),(.812,.945,.971),(.898,.968,.988)],.025)
strip('Stop light',True,[(.431,.904,.923),(.627,.881,.954),(.733,.896,.965)],.026,steps=2)
strip('Satin',True,[(.345,.922,.93),(.43,.891,.921),(.58,.866,.895),(.701,.878,.899)],.03)
strip('Amber',True,[(.405,.897,.922),(.585,.865,.901),(.74,.884,.922),(.796,.943,.96)],.037,mirror=False)
for i in range(8):
    q=.551+i*.022
    line('Garnet',True,[(q,.893+.001*i),(q+.016,.944+.002*i)],.029,.0022,n=4)
line('Seal',True,[(.653,1.074),(.6,1.027),(.595,.82),(.575,.788),(.516,.757),
                  (.464,.644),(.428,.607),(.393,.6),(0,.6)],.005,.0033)
line('Frit',True,[(.599,1.001),(.595,.82)],.035,.004)
line('Seal',True,[(.845,.895),(.867,.747),(.897,.674),(.931,.651),(1,.635)],.003,.0024)
# Bumper cover, black diffuser and slim retroreflectors.
strip('Seal',True,[(0,.268,.383),(.426,.267,.362),(.59,.265,.368),(.71,.282,.397),(.82,.354,.386)],.006,steps=4)
line('Satin',True,[(0,.36),(.432,.342),(.598,.349),(.754,.373)],.012,.006)
for u in [.095,.225,.36]:
    line('Mesh',True,[(u,.266),(u,.34)],.014,.005,n=5)
strip('Frit',True,[(.482,.435,.451),(.692,.407,.472),(.788,.427,.483),(.846,.479,.49)],.009)
strip('Crystal red',True,[(.49,.44,.45),(.698,.423,.462),(.785,.446,.47),(.836,.481,.485)],.016)
for rear in (False,True):
    for q in ([.34,.762] if rear else [.302,.671]):
        x,y,z=face(rear,q,(.451 if q<.5 else .538) if not rear else .515,.003)
        oval('Seal',(x,y,z),(.009,.009,.004),n=8)
        if not rear:
            oval('Enamel',(x+.001,y,z-.003),(.007,.007,.002),n=8)

# UVs target the game's own plate and Škoda atlas. Both ends are oriented
# as viewed from outside, and the rear wordmark follows the lid curvature.
for rear in (False,True):
    y=.72 if rear else .413
    s=axis(rear)
    z=face(rear,0,y,.015)[2]
    grid('Frit',[-.275,.275],[-.064,.064],lambda x,h:(x,y+h,z),scaled(Z,s))
    grid('Plate',[-1,1],[-1,1],lambda u,v:(s*.26*u,y+.055*v,z+s*.003),scaled(Z,s),
         uv=lambda u,v:((u+1)*.5,(v+1)*.5))
grid('Script',seq(-1,1,12),[-1,1],lambda u,v:face(True,.251*u,.937+.034*v,.009),Z,
     uv=lambda u,v:((u+1)*.5,(v+1)*.125))
# Keep the badge on the hood skin, with the same slope as the metal.
# A separate flat saddle would intersect the nose at its two ends.
def disc(u,v):
    return u*sqrt(1-.5*v*v),v*sqrt(1-.5*u*u)
def badge(u,v):
    a,b=disc(u,v)
    x,y,z=deck(False,-a*.045,.049+.034*b)
    return x,y+.002+.002*(1-a*a-b*b),z
def badge_uv(u,v):
    a,b=disc(u,v)
    return .5+.48*a,.65625+.33*b
grid('Roundel',seq(-1,1,8),seq(-1,1,8),badge,(0,1,-1),uv=badge_uv)


component='Coachwork'
def seam(path,r=.003):
    pts=[]
    for a,b in zip(path,path[1:]):
        n=max(1,int(hypot(a[0]-b[0],a[1]-b[1])/.034))
        stops=seq(0,1,n)[:-1]
        # Track the actual shoulder rows even at the sharp upper bend.
        da,db=belt(a[0])-a[1],belt(b[0])-b[1]
        stops.extend((d-da)/(db-da) for d in shoulder if min(da,db)<d<max(da,db))
        for t in sorted(set(stops)):
            z,y=(mix(a[i],b[i],t) for i in [0,1])
            pts.append((flank(z,y)+.0015,y,z))
    z,y=path[-1]
    pts.append((flank(z,y)+.0015,y,z))
    tube('Seal',pts,r,5,True)
seam([(-.687,.951),(-.694,.883),(-.685,.55),(-.698,.275),(-.68,.224),(-.64,.211),
      (.813,.211),(.869,.236),(.919,.462),(1.016,.624),(1.179,.783),(1.227,.869),(1.24,1.027)])
seam([(.33,.209),(.323,.465),(.335,.82),(.33,.992)])
def well_edge(side,h):
    return side*(1.343+.368*sqrt(1-((h-.308)/.372)**2))
seam([(F,.678),(well_edge(-1,.671),.671)],.0022)
seam([(R,.635),(well_edge(1,.603),.603)],.0024)
tube('Satin',[(flank(z,.209)+.002,.209,z) for z in seq(-.93,.932,16)],.0046,6,True)
grid('Seal',seq(-.953,.953,20),[.158,.183],lambda z,h:(flank(z,h)+.005,h,z),X,mirror=True)
for z in [.152,1.042]:
    h=belt(z)-.118
    x=flank(z,h)
    oval('Seal',(x-.002,h,z),(.009,.031,.087))
    oval('Enamel',(x+.016,h+.004,z),(.022,.018,.104))
    tube('Satin',[(x+.036,h+.011,z-.074),(x+.038,h+.012,z),(x+.036,h+.011,z+.071)],.003,5,True)
    oval('Gunmetal',(x+.035,h+.003,z+.061),(.004,.004,.013),n=8)
tube('Seal',[(flank(z,y)+.0018,y,z) for z,y in
             ((1.65+.08*cos(t),.859+.076*sin(t)) for t in seq(0,pi*2,22))],.0023,5)
# Body-coloured mirror caps, gasket, repeater and convex silver backing.
tube('Frit',[(.817,.994,-.557),(.888,.995,-.525),(.926,1.022,-.49)],.028,9,True)
oval('Frit',(.838,.996,-.548),(.039,.042,.076))
def mirror_cap(t,row):
    # A swept shell over a flatter black base and an inset glass pad.
    h,w,d=row
    x=w*cos(t)
    return .966+x,h+.092*x,-.49+d*sin(t)+.22*x
base=[(.986,.046,.026),(.994,.079,.05),(1.009,.105,.065),(1.037,.116,.068)]
cap=[base[-1],(1.047,.118,.069),(1.059,.116,.067),(1.076,.096,.06),
     (1.092,.060,.043),(1.097,.034,.023),(1.099,.003,.003)]
for mat,profile in [('Frit',base),('Enamel',cap)]:
    grid(mat,seq(-pi,pi,24)[:-1],profile,mirror_cap,X,mirror=True,wrap=True)
oval('Mirror',(.962,1.043,-.446),(.098,.044,.027),tilt=.215,n=20)
tube('Satin',[mirror_cap(t,(1.039,.118,.070)) for t in seq(-2.45,.14,14)],.0032,6,True)
# Radio shark fin.
grid('Enamel',seq(0,2*pi,12)[:-1],[0,.4,.82,1],
     lambda t,v:(cos(t)*(.029-.026*v),1.383+.085*v,1.167+.059*v+sin(t)*(.106-.094*v)),
     (-1,0,0),wrap=True)

# One handed wheel is exported. Its mirrored copy reuses the same source
# mesh and reversed winding. The game supplies axle locations, yaw and roll.
component='Wheel'
def ring(mat,profile,n=40):
    angles=seq(0,2*pi,n)[:-1]
    k=len(profile)//2-1
    dx=profile[k+1][0]-profile[k][0]
    dr=profile[k+1][1]-profile[k][1]
    grid(mat,angles,profile,lambda t,p:(p[0],p[1]*cos(t),p[1]*sin(t)),(-dr,-dx,0),wrap=True)
ring('Tyre',[(-.095,.208),(-.112,.254),(-.111,.29),(-.103,.311),(-.089,.318),
             (-.078,.32),(.074,.32),(.093,.317),(.106,.308),(.112,.289),(.114,.27),
             (.111,.254),(.106,.235),(.103,.222)],48)
ring('Sidewall',[(.113,.282),(.115,.277),(.115,.259),(.112,.252)])
ring('Tread',[(.108,.244),(.111,.241),(.111,.235),(.109,.231)])
for x in [-.065,-.022,.022,.065]:
    ring('Tread',[(x-.004,.3205),(x+.004,.3205)],32)
ring('Frit',[(-.098,.004),(-.098,.224),(.101,.224),(.105,.21),(.075,.198),(-.038,.198)])
ring('Milled',[(.103,.232),(.11,.23),(.112,.219),(.106,.215)],48)
ring('Gunmetal',[(.106,.215),(.109,.207),(.071,.197)],48)
ring('Rotor',[(.046,.18),(.05,.178),(.05,.07),(.058,.059)])
ring('Basalt',[(.048,.17),(.051,.168),(.051,.164)])
ring('Gunmetal',[(.068,.059),(.101,.066),(.111,.048),(.109,.024)])
ring('Polished',[(.109,.033),(.115,.032),(.115,.029)])
ring('Frit',[(.114,.029),(.116,.002)],28)

def spoke(t,side):
    # Angular offsets give the split Y arms a slight swept rake.
    profile=[(.042,.0,.32,.108),(.076,.03,.20,.116),(.12,.102,.107,.121),
             (.19,.189,.071,.11),(.214,.202,.094,.108),(.223,.201,.094,.109)]
    def at(u,row):
        r,d,w,x=row
        a=t+side*d+u*w+(r-.04)*.35
        return (x-.012*abs(u)**3,r*cos(a),r*sin(a))
    grid('Basalt',[-1.28,-1,0,1,1.28],profile,at,X)
    grid('Milled',[-.88,-.65,.32,.55],profile,
         lambda u,p:(at(u,p)[0]+.003,*at(u,p)[1:]),X)
    for k in [-1.25,1.25]:
        grid('Gunmetal',[0,1],profile,lambda v,p:(mix(.069,at(k,p)[0],v),*at(k,p)[1:]),
             (0,-k*sin(t),k*cos(t)))
for i in range(5):
    t=2*pi*i/5
    spoke(t,1)
    spoke(t,-1)
    a=t+pi/5
    for x,r,mat in [(.11,.012,'Recess'),(.115,.0069,'Satin')]:
        grid(mat,seq(0,pi*2,8)[:-1],[r,.001],lambda b,j:(x,.047*cos(a)+j*cos(b),.047*sin(a)+j*sin(b)),X,wrap=True)


# Build editable meshes in Blender. Blender calculates the final smooth
# vertex normals and triangulates the quads for the indexed game stream.
objects={}
for (section,mat),(verts,faces,tex) in parts.items():
    label=section+' | '+mat
    if section=='Body' and mat=='Enamel':
        # The rails converge at the ends. Weld the common positions before
        # computing normals, including the hood to fender joins.
        unique={}
        remap=[unique.setdefault(tuple(round(a,6) for a in v),len(unique)) for v in verts]
        verts=list(unique)
        faces=[list(dict.fromkeys(remap[i] for i in f)) for f in faces]
        faces=[f for f in faces if len(f)>=3]
    mesh=bpy.data.meshes.new(label)
    mesh.from_pydata([coords(p) for p in verts],[],faces,shade_flat=False)
    mesh.update()
    mesh.materials.append(materials[mat])
    if tex:
        layer=mesh.uv_layers.new(name='Atlas')
        for loop in mesh.loops:
            layer.data[loop.index].uv=tex[loop.vertex_index]
    obj=bpy.data.objects.new(label,mesh)
    scene.collection.objects.link(obj)
    objects[section,mat]=obj
    if mat=='Amber':
        obj.hide_render=True
        obj.hide_set(True)
    if section=='Wheel':
        for i in range(4):
            wheel=obj
            if i:
                wheel=obj.copy()
                scene.collection.objects.link(wheel)
            side=1 if i%2==0 else -1
            wheel.location=coords((side*(.75809 if i<2 else .76248),.32,1.343 if i>=2 else -1.343))
            wheel.scale.x=side
    mesh.calc_loop_triangles()

def export():
    stream=bytearray()
    header=[]
    stats=defaultdict(int)
    for (section,mat),obj in objects.items():
        mesh=obj.data
        wheel=section=='Wheel'
        uv=parts[section,mat][2]
        desc=dict(name=mat, wheel=wheel, count=len(mesh.vertices), indices=3*len(mesh.loop_triangles),**palette[mat])
        if mat in panes:
            desc['pane']=panes[mat]
        header.append(desc)
        for v in mesh.vertices:
            pos=game(v.co)
            n=game(v.normal)
            if sum(a*a for a in n)<.99:
                # Coincident endpoints on the sill have zero area.
                n=(0,1,0)
            stream+=struct.pack('<6h',*[round(a*12000) for a in pos],*[round(a*32767) for a in n])
            if uv:
                stream+=struct.pack('<2H',*[round(a*65535) for a in uv[v.index]])
        for tri in mesh.loop_triangles:
            stream+=struct.pack('<3H',*tri.vertices)
        stats['wheel' if wheel else 'indicator' if mat=='Amber' else 'body']+=len(mesh.loop_triangles)
    blob=json.dumps(header,separators=(',',':'),ensure_ascii=True).encode()
    if len(blob)%2:
        blob+=b' '
    path=ROOT/'public/assets/octavia-iv.bin'
    path.write_bytes(b'OCT1'+struct.pack('<I',len(blob))+blob+stream)
    print(f'Octavia IV triangles {dict(stats)}, {path.stat().st_size} bytes')
export()

# Independent studio for reviewing the surfacing. No studio objects, camera
# or lights are exported to the game.
world=bpy.data.worlds.new('Soft horizon')
world.use_nodes=True
world.node_tree.nodes['Background'].inputs[0].default_value=(.24,.285,.36,1)
world.node_tree.nodes['Background'].inputs[1].default_value=.55
scene.world=world
bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.001))
finish('Floor','646a74',.74)
bpy.context.object.data.materials.append(materials['Floor'])
def aim(obj,p):
    obj.rotation_euler=(Vector(coords(p))-obj.location).to_track_quat('-Z','Y').to_euler()
def softbox(name,p,w,h,power,color):
    lamp=bpy.data.lights.new(name,'AREA')
    lamp.shape='RECTANGLE'
    lamp.size=w
    lamp.size_y=h
    lamp.energy=power
    lamp.color=color
    obj=bpy.data.objects.new(name,lamp)
    obj.location=coords(p)
    scene.collection.objects.link(obj)
    aim(obj,(0,.6,.1))
softbox('Rim',(3,3.8,.4),4.5,1.1,560,(.76,.86,1))
softbox('Key',(-4.2,4.4,-3.3),4.7,2.4,610,(1,.945,.86))
softbox('Back',(-.4,3.2,5.1),3.7,1.5,440,(.91,.95,1))
softbox('Overhead',(-.5,5.5,.4),5.4,1.8,380,(1,1,1))
cam=bpy.data.cameras.new('Studio 58 mm')
cam.lens=58
scene.camera=bpy.data.objects.new('Review camera',cam)
scene.collection.objects.link(scene.camera)
view=args[1] if len(args)>1 else 'front'
scene.camera.location=coords({'front':(-5.4,2.69,-6.43),'rear':(-5.4,2.76,6.69),
                              'side':(-8.66,1.32,.08)}[view])
aim(scene.camera,(0,.69,.085))
scene.render.engine='CYCLES'
scene.cycles.device='CPU'
scene.cycles.samples=6
scene.cycles.max_bounces=4
scene.cycles.use_denoising=True
scene.render.threads_mode='FIXED'
scene.render.threads=1
scene.render.resolution_x=1140
scene.render.resolution_y=660
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.render.filepath=str(OUT/(view+'.png'))
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
bpy.ops.object.select_all(action='DESELECT')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'octavia-iv.blend'))
if len(args)>1:
    bpy.ops.render.render(write_still=True)
