"""Original 681 driving car. Run from Blender with factory startup, see README.md.
Coordinates in metres, railfleet axes (+X forward, +Y up, +Z right).
"""
import bpy
import gzip
import json
import struct
from math import asin, cos, pi, sin, sqrt
from mathutils import Vector
from pathlib import Path

OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0

def finish(name, rgb, rough=.35, metal=.15, kind='body'):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    c = [((int(rgb[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4)] + [1.]
    m.diffuse_color = c
    inputs = m.node_tree.nodes.get('Principled BSDF').inputs
    inputs['Base Color'].default_value = c
    inputs['Roughness'].default_value = rough
    inputs['Metallic'].default_value = metal
    if kind == 'light':
        inputs['Emission Color'].default_value = c
        inputs['Emission Strength'].default_value = 3
    if kind == 'glass':
        inputs['Alpha'].default_value = .79
    m['finish'] = kind
    return m

silver = finish('Pearl silver', 'd4e0e6', .32, .32)
roof = finish('Roof lacquer', 'd8e2e8', .39, .23)
teal = finish('Turquoise', '00b1d5', .25)
gold = finish('Safety yellow', 'ffce09', .31, .035)
mask = finish('Graphite mask', '1d2b37', .27)
rubber = finish('Seals', '0e171d', .66, 0)
trim = finish('Graphite trim', '42525d', .37)
alloy = finish('Machined alloy', '94adbd', .28, .65)
chrome = finish('Reflectors', 'd5e1e6', .16, .69)
ruby = finish('Marker lenses', 'a22520', .16)
glass = finish('Laminated windshield', '143a4b', .09, .12, 'glass')
window = finish('Side glazing', '1d3f51', .13, .16, 'window')
lights = finish('Projector cores', 'fff3d4', .15, .12, 'light')
badge = finish('Fleet badge', '007da7', .35, .1, 'symbol')
serial = finish('Fleet number', '005d80', .35, .1, 'serial')
sides = (-1, 1)
front = 13.95

class Surface:
    """Weld across paint boundaries. Split normals only at mechanical seams."""
    def __init__(self):
        self.points, self.faces, self.paint = {}, [], []

    def face(self, paint, points, flip=False):
        verts = []
        for x,y,z in points:
            key = tuple(round(v, 6) for v in (x,-z,y))
            k = self.points.setdefault(key, len(self.points))
            if k not in verts:
                verts.append(k)
        if len(verts) >= 3:
            self.faces.append(verts[::-1] if flip else verts)
            self.paint.append(paint)

    def strip(self, paint, a, b, flip=False, closed=False):
        for i in range(0 if closed else 1, len(a)):
            self.face(paint, [a[i-1], a[i], b[i], b[i-1]], flip)

    def finish(self, name, smooth=True):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(list(self.points), [], self.faces)
        colors = list(dict.fromkeys(self.paint))
        for m in colors:
            mesh.materials.append(m)
        for f, m in zip(mesh.polygons, self.paint):
            f.material_index = colors.index(m)
            f.use_smooth = smooth
        mesh.update()
        assert not mesh.validate(), name
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        self.__init__()

shell, trimwork, hard = Surface(), Surface(), Surface()

def ease(a,b,x):
    v = min(1,max(0,(x-a)/(b-a)))
    return v*v*(3-2*v)

# Height, setback from coupling plane, tangent. The roof rolls into the
# horizontal with a quarter ellipse. The nose is widest above the fairing.
profile = [(-.31,.605,-.52),(-.04,.47,-.42),(.10,.368,-1.45),
           (.23,.139,-1.16),(.38,.049,-.27),(.63,.021,0),
           (.98,.088,.43),(1.3,.296,.88),(1.74,.831,1.51),
           (2.27,1.745,1.84),(2.86,2.88,2.06)]
def setback(y):
    for (a,x,dx),(b,z,dz) in zip(profile,profile[1:]):
        if y <= b:
            u = (y-a)/(b-a)
            return x+(z-x)*u*u*(3-2*u)+(b-a)*u*(1-u)*(dx*(1-u)-dz*u)
    t = min(1,(y-2.86)/.28)
    return 2.88+.577*t+1.04*(1-sqrt(1-t*t))

def width(y):
    crown = max(0,min(1,(y-2.61)/.53))
    return 1.4-.54*(1-sqrt(1-crown*crown))-.125*(1-ease(-.32,.37,y))

def arc(y,a):
    c = cos(a)
    return setback(y)+(2.28-.32*ease(1.7,3.14,y))*(1-c)*(1-.59*c)

def facepoint(y,z,lift=0):
    return (front-arc(y,asin(z/width(y)))+lift,y,z)

# Shared rings around the full cab. The gold waist flows around the lamps
# then narrows into the saloon band. Window boundaries follow the surface,
# including the small radii at the four corners of the windshield.
angles = [i*.04 for i in range(20)] + [.795,.813,.847,.88,.92,.96,1.,1.04,1.08,1.12,
          1.16,1.20,1.24,1.28,1.32,1.36,1.40,1.44,1.48,1.52,pi/2]
# Height at centre, at shoulder, at saloon, finish above the ring
rows = [
    (-.31,-.27,.104,rubber),(-.272,-.232,.105,teal),(-.18,-.16,.106,teal),
    (-.055,-.052,.107,teal),(.035,.035,.108,teal),(.1,.1,.11,teal),
    (.158,.158,.14,teal),(.215,.215,.18,teal),(.26,.26,.23,teal),
    (.30,.30,.275,teal),(.37,.37,.325,teal),(.445,.445,.37,teal),
    (.525,.525,.4,silver),(.63,.63,.465,silver),(.73,.73,.525,silver),
    (.83,.83,.62,silver),(.93,.93,.72,silver),(1.02,1.02,.82,silver),
    (1.11,1.11,.90,silver),(1.20,1.20,.97,silver),
    (1.285,1.30,1.036,gold),(1.36,1.375,1.05,gold),(1.44,1.45,1.065,gold),
    (1.52,1.525,1.08,gold),(1.60,1.60,1.095,gold),(1.67,1.665,1.11,gold),
    (1.74,1.73,1.123,mask),(1.80,1.79,1.20,mask),
    (1.855,1.85,1.26,rubber),(1.905,1.90,1.31,glass),
    (1.939,1.94,1.34,glass),(1.99,1.99,1.39,glass),
    (2.07,2.07,1.46,glass),(2.16,2.16,1.55,glass),(2.25,2.25,1.64,glass),
    (2.34,2.34,1.73,glass),(2.43,2.43,1.82,glass),(2.52,2.52,1.91,glass),
    (2.61,2.61,2.,glass),(2.70,2.69,2.075,glass),(2.77,2.75,2.14,glass),
    (2.805,2.78,2.17,glass),(2.832,2.80,2.19,rubber),(2.865,2.82,2.24,mask),
    (2.91,2.85,2.34,mask),(2.94,2.88,2.40,mask),
    (2.972,2.91,2.46,teal),(3.001,2.94,2.58,teal),(3.024,2.97,2.72,roof),
    (3.046,3.001,2.83,roof),(3.068,3.035,2.91,roof),(3.088,3.065,2.975,roof),
    (3.105,3.09,3.03,roof),(3.119,3.11,3.074,roof),(3.13,3.125,3.109,roof),
    (3.137,3.136,3.132,roof),(3.14,3.14,3.14,roof)]
fractions = [.07,.15,.25,.36,.48,.60,.72,.84,1.]
for side in sides:
    prev = None
    for center, shoulder, flank, paint in rows:
        row = []
        for a in angles:
            # Turn the perimeter inward locally, preserving continuous normals.
            corner = {1.855:.10,1.905:.104,1.939:.024,2.805:.035,2.832:.115,2.865:.10}.get(center,0.)
            theta = a-corner*ease(.53,.765,a)*(1-ease(.813,1.06,a))
            y = center+(shoulder-center)*ease(.76,pi/2,a)
            sweep = (.04*ease(1.3,1.9,y)-.075*ease(2.2,2.96,y))*(1-ease(2.86,3.14,y))
            y += sweep*ease(0,1.05,a)*(1-ease(1.05,pi/2,a))
            row.append((front-arc(y,theta),y,side*width(y)*sin(theta)))
        for u in fractions:
            y = shoulder+(flank-shoulder)*ease(0,1,u)
            d = arc(y,pi/2)*(1-u)+6.4*u
            row.append((front-d,y,side*width(y)))
        if prev:
            for i in range(1,len(row)):
                mat = last
                if mat in (glass,rubber) and h > 1:
                    if i>21: mat = mask
                    elif i>19: mat = rubber
                if mat == teal and h > 2 and i<=len(angles): mat = roof
                shell.face(mat,[prev[i-1],prev[i],row[i],row[i-1]],side>0)
        h,last,prev = center,paint,row
    # Seal the undertray up to the front axle. Tuck it behind the valance.
    lower = []
    for a in angles:
        y = -.31+.04*ease(.76,pi/2,a)
        lower.append((front-arc(y,a),y,side*width(y)*sin(a)))
    for u in fractions:
        y = -.27+.374*ease(0,1,u)
        lower.append((front-arc(y,pi/2)*(1-u)-6.4*u,y,side*width(y)))
    hard.strip(rubber, lower, [(x,y,0) for x,y,z in lower], side<0)
    # Flat centre of the roof, tangential to both shoulders.
    shell.strip(roof,prev,[(x,y,0) for x,y,z in prev],side>0)

# Saloon panels follow the 681 bay pitch and leave the working door clear.
rear, join = -13.76, 7.55
door = -11.96
span = 17.8/7
for side in sides:
    def wall(x,y,offset=0):
        return (x,y,side*(width(y)+offset))
    xs = [rear,door-.75,door+.75,-10.55]
    for j in range(7):
        a = -10.55+j*span
        xs.extend([a+.26,a+span-.26,a+span])
    xs.append(join)
    for (x,X) in zip(xs,xs[1:]):
        for (_,_,y,mat),(_,_,Y,_) in zip(rows,rows[1:]):
            if x == door-.75 and Y<=2.58: continue
            if y>=1.34 and Y<=2.19 and X-x>1.8: continue
            if 1.123<=y<2.46: mat = mask
            shell.face(mat,[wall(x,y),wall(X,y),wall(X,Y),wall(x,Y)],side<0)
        shell.face(roof,[wall(x,3.14),(x,3.14,0),(X,3.14,0),wall(X,3.14)],side>0)
    # Recessed windows with radiused gaskets and a continuous internal sill.
    for j in range(7):
        mid = -10.55+(j+.5)*span
        w = span/2-.26
        def rim(inset,r,d):
            points = []
            for k,(i,l) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
                for t in range(5):
                    a = (k+t/4)*pi/2
                    points.append(wall(mid+i*(w-r-inset)+r*cos(a),
                        1.765+l*(.425-r-inset)+r*sin(a),d))
            return points
        a,b,c = rim(-.018,.02,.004),rim(.033,.115,.014),rim(.052,.098,-.039)
        hard.strip(rubber,a,b,side<0,True)
        hard.strip(trim,b,c,side<0,True)
        hard.face(window,c,side<0)
    for x in (door-.75,door+.75):
        hard.face(rubber,[wall(x-.018,.11),wall(x+.018,.11),wall(x+.018,2.58),wall(x-.018,2.58)])
    # Roof gutters and a slender extrusion along the belt.
    for y,dy,color in [(2.718,.018,alloy),(1.12,.012,trim)]:
        hard.face(color,[wall(rear,y,.006),wall(join,y,.006),wall(join,y+dy,.006),wall(rear,y+dy,.006)],side<0)
shell.finish('681 | Continuous carbody and curved glazing')

# Nested contours pressed onto the compound curve. A radial patch is split
# into rings so even the deepest bezel follows the cheek without clipping.
def recess(project, fields, power=1, n=32):
    def curve(t):
        return (1 if t>0 else -1)*abs(t)**power
    prev = None
    for radius,depth,mat in fields:
        row = [project(radius*curve(cos(a*2*pi/n)),radius*curve(sin(a*2*pi/n)),depth)
               for a in range(n)]
        if prev:
            hard.strip(mat,prev,row,closed=True)
        prev = row

def stroke(color, path, w, h):
    # Follow the shell instead of bridging across the wiper's bowed blade.
    pts = []
    for (a,b),(x,y) in zip(path,path[1:]):
        n = 1+int(max(abs(x-a),abs(y-b))/.056)
        pts.extend([(a+(x-a)*j/n,b+(y-b)*j/n) for j in range(n)])
    pts.append(path[-1])
    left,right = [],[]
    for i,(z,y) in enumerate(pts):
        a,b = pts[max(0,i-1)]
        x,Y = pts[min(len(pts)-1,i+1)]
        f = w*.5/sqrt((x-a)**2+(Y-b)**2)
        left.append(facepoint(y+(x-a)*f,z-(Y-b)*f,h))
        right.append(facepoint(y-(x-a)*f,z+(Y-b)*f,h))
    hard.strip(color,left,right)

for side in sides:
    def lens(u,v,d):
        return facepoint(1.515+.18*v+.017*u,side*(.791+.289*u+.036*v),d)
    recess(lens,[(1,.006,None),(.964,.026,rubber),(.90,.034,alloy),
                 (.84,.024,mask),(.55,.02,rubber),(0,.018,rubber)],.47)
    for z,y,r,light in [(.717,1.51,.121,lights),(.944,1.537,.071,ruby),(.557,1.514,.039,chrome)]:
        def bulb(u,v,d):
            return facepoint(y+.83*r*v,side*(z+r*u),d)
        recess(bulb,[(1,.031,None),(.94,.048,alloy),(.81,.057,chrome),
                     (.73,.049,trim),(.63,.054,chrome),(.53,.073,light),(0,.091,light)],n=24)
    # Parallel arms and a curved blade on each half of the glass.
    for a in (0,.032):
        stroke(rubber,[(side*(.18+a),1.85),(side*(.44+a),2.02),(side*(.604+a),2.262)],.018,.076)
    stroke(rubber,[(side*.768,1.98),(side*.603,2.27),(side*.291,2.685)],.033,.067)
    stroke(trim,[(side*.757,1.98),(side*.592,2.27),(side*.28,2.685)],.009,.077)
    stroke(trim,[(side*.556,2.201),(side*.629,2.30)],.046,.095)
    recess(lambda u,v,d:facepoint(1.852+.025*v,side*(.195+.06*u),d),
           [(1,.02,None),(.82,.064,trim),(0,.069,rubber)],.68,16)
    # Coupling hatch and release catches. Narrow highlight below the seal.
    gap = [(0,1.207),(.57,1.201),(.72,1.173),(.83,1.124),(.887,1.053),
           (.902,.954),(.896,.481),(.871,.351),(.799,.301),(0,.301)]
    stroke(trim,[(side*z,y) for z,y in gap],.016,.009)
    stroke(alloy,[(side*z,y-.013) for z,y in gap[:5]],.009,.011)
    for y in (.415,1.036):
        recess(lambda u,v,d:facepoint(y+.032*v,side*(.799+.019*u),d),
               [(1,.008,None),(.75,.018,trim),(0,.021,alloy)],.57,12)
    for j in range(4):
        y = .684+.053*j
        stroke(trim,[(side*.982,y),(side*1.124,y+.032)],.023,.012)
    # Edge of the detachable front skirt and a low rubber lip.
    stroke(mask,[(side*1.145,.219),(side*1.069,.046),(side*1.022,-.227)],.014,.016)

stroke(rubber,[(0,1.84),(0,2.87)],.022,.03)
recess(lambda u,v,d:facepoint(.401+.095*v,.174*u,d),
       [(1,.009,None),(.93,.021,alloy),(.84,.018,rubber),(.5,.015,rubber),(0,.015,rubber)],.35)
recess(lambda u,v,d:facepoint(.42+.028*v,.106*u,d),
       [(1,.017,None),(.84,.025,trim),(0,.029,alloy)],.4)
# Flush central high beam above the split, flanked by polished surrounds.
recess(lambda u,v,d:facepoint(2.893+.061*v,.2*u,d),
       [(1,.028,None),(.90,.056,rubber),(.75,.075,trim),(.57,.083,chrome),(0,.086,lights)],.67)
hard.finish('681 | Projector optics, wipers and hatch',False)

# Atlas patches. The game supplies its existing railfleet type and lettering.
for mat,w,y,h in [(badge,.473,1.512,.294),(serial,.736,1.067,.169)]:
    prev = None
    for j in range(7):
        row = [facepoint(y+h*(j/6-.5),w*(.5-i/12),.012) for i in range(13)]
        if prev:
            trimwork.strip(mat,prev,row)
        prev = row
trimwork.finish('681 | Curved carrier marks')

# The side cab glazing tapers forward around the driver. Thin raised borders
# surround recessed panes and the access panel behind the driver's seat.
for side in sides:
    def flank(d,y,h):
        return (front-d,y,side*(width(y)+h))
    for pos,w,skew in [(4.369,.77,.472),(5.62,.49,.038)]:
        def pane(u,v,d):
            return flank(pos+w*u+skew*v*(1-u)*.5,2.265+.43*v,d)
        recess(pane,[(1,.003,None),(.976,.029,rubber),(.946,.031,alloy),
                     (.91,.021,rubber),(.815,.016,window),(.60,.016,window),(0,.016,window)],.32)
    for s in (-1,1):
        a = 5.65+s*.614
        hard.face(trim,[flank(d,y,.011) for d,y in
            [(a,.27),(a+.014,.27),(a+.014,2.67),(a,2.67)]])
    for y in (.285,.348,.41):
        hard.face(trim,[flank(d,Y,.012) for d,Y in
            [(5.18,y),(6.09,y),(6.09,y+.027),(5.18,y+.027)]])
    for y in (.596,1.25,2.034):
        x = 6.27
        hard.face(alloy,[flank(d,Y,.024) for d,Y in
            [(x-.017,y),(x+.017,y),(x+.017,y+.138),(x-.017,y+.138)]])
    for y,dy,shade in [(1.48,.074,rubber),(1.498,.031,alloy)]:
        hard.face(shade,[flank(d,Y,.02+(.025 if shade==alloy else 0)) for d,Y in
            [(5.856,y),(6.111,y),(6.111,y+dy),(5.856,y+dy)]])
hard.finish('681 | Driver access and side lights',False)

# Resolve Blender's split normals and tessellation, keeping material seams
# separate without breaking the continuous shading along the paint stripes.
def export():
    palette = list(bpy.data.materials)
    header = {'palette': [], 'batches': {}}
    for mat in palette:
        inputs = mat.node_tree.nodes.get('Principled BSDF').inputs
        header['palette'].append([round(x,5) for x in inputs['Base Color'].default_value[:3]]+
                                 [inputs[k].default_value for k in ('Roughness','Metallic')])
    groups = {}
    for obj in bpy.context.scene.objects:
        mesh = obj.data
        mesh.calc_loop_triangles()
        normals = mesh.corner_normals
        for tri in mesh.loop_triangles:
            mat = mesh.materials[tri.material_index]
            verts,indices = groups.setdefault(mat['finish'],({},[]))
            ink = palette.index(mat)
            for loop in tri.loops:
                x,y,z = mesh.vertices[mesh.loops[loop].vertex_index].co
                nx,ny,nz = normals[loop].vector
                key = struct.pack('<hhhbbbB',round(x*2000),round(z*8000),round(-y*8000),
                                  round(nx*127),round(nz*127),round(-ny*127),ink)
                indices.append(verts.setdefault(key,len(verts)))
    payload = bytearray()
    for name in ('body','glass','window','light','symbol','serial'):
        verts,indices = groups[name]
        header['batches'][name] = [len(verts),len(indices)]
        payload.extend(b''.join(verts))
        payload.extend(struct.pack('<%dH'%len(indices),*indices))
    meta = json.dumps(header,separators=(',',':')).encode()
    if len(meta)%2: meta+=b' '
    data = gzip.compress(b'P681'+struct.pack('<I',len(meta))+meta+payload,mtime=0)
    (OUT/'681.bin').write_bytes(data)
    print('Pendolino 681',header['batches'],len(data),'bytes')

bpy.context.scene.unit_settings.system = 'METRIC'
for area in bpy.context.screen.areas:
    if area.type == 'VIEW_3D':
        view = area.spaces.active
        view.shading.color_type = 'MATERIAL'
        view.overlay.show_overlays = False
        view.region_3d.view_distance = 8.6
        view.region_3d.view_location = (11,-.15,1.52)
        view.region_3d.view_rotation = Vector((-1,.91,-.24)).to_track_quat('-Z','Y')
export()
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'681.blend'),compress=True)
