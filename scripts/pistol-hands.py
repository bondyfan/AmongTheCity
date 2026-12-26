"""Blender 5, from project root, offline. Run through atc-heavy:
Blender -b -t 1 --factory-startup --python-exit-code 1 -P scripts/pistol-hands.py
Millimetres in the view model frame, +Z towards the player. A closed quad
cage runs from the wrist into four webs. The thumb branches out of the heel.
Support, release, magazine and slide use the very same subdivision stencils.
"""
import bpy
import bmesh
import math
import struct
import os
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree

OUT = Path(__file__).resolve().parents[1] / 'js/first-person/pistol-hands.bin'
if not os.environ.get('ATC_HEAVY_SLOT'):
    raise RuntimeError('Run Blender through atc-heavy')
bpy.ops.wm.read_factory_settings(use_empty=True)


def gauss(t):
    return math.exp(-t*t)


def sat(x):
    return max(0, min(1, x))


# Z, inner and outer X, upper and lower Y. The edge follows the slant
# of the prop. The widest section of the heel is behind the saddle.
strong = [
    (113, 24, 39, -15, -36), (110, 17, 47, -6, -45),
    (103, 10, 52, 2, -52), (93, 7, 54, 7, -54),
    (87, 5, 53, 10, -55), (80, 2, 52, 15, -56),
    (69, -8, 52, 19, -57), (60, -14, 51, 22, -58),
    (52, -18, 50, 24, -59), (45, -16, 49, 26, -60),
    (39, -10, 48, 26, -62), (32, 13, 47, 24, -63),
    (24, 17.4, 46, 22, -63), (15, 17.5, 45, 21, -63),
    (8, 17.5, 43, 21, -63), (2, 17.5, 41, 22, -63)]
support = [
    (90, 58, 72, -45, -65), (86, 51, 81, -36, -73),
    (79, 45, 88, -30, -81), (70, 39, 88, -25, -84),
    (60, 33, 85, -21, -85), (48, 30, 82, -18, -85),
    (35, 29, 78, -15, -84), (23, 28, 74, -12, -83),
    (14, 29, 71, -9, -83), (6, 32, 69, -7, -83),
    (-2, 36, 68, -6, -83), (-9, 38, 67, -5, -83),
    (-16, 38, 65, -5, -83), (-23, 36, 63, -5, -83),
    (-28, 34, 60, -5, -82), (-32, 32, 57, -5, -82)]
# Knuckles, proximal and distal interphalangeal joints, tips. Design in
# positive lateral coordinates and mirror the entire support cage once.
grips = {
    'Strong': [
        [(30, 12, -7), (27, 13, -39), (10, 13, -55), (-8, 12, -54)],
        [(30, -16, -7), (15, -16, -28), (-11, -16, -27), (-25, -16, -11)],
        [(30, -36, -2), (14, -36, -25), (-10, -36, -25), (-24, -36, -9)],
        [(29, -54, 4), (19, -54, -20), (-3, -54, -25), (-18, -53, -13)],
        [(-17, 12, 46), (-25, 19, 30), (-30, 25, 6), (-29, 19, -23)]],
    'Support': [
        [(43, -15, -36), (17, -16, -51), (-6, -17, -51), (-22, -18, -44)],
        [(43, -36, -35), (16, -36, -48), (-9, -36, -47), (-26, -37, -38)],
        [(44, -55, -32), (17, -55, -43), (-7, -54, -42), (-23, -55, -35)],
        [(46, -73, -23), (25, -72, -32), (5, -71, -31), (-11, -70, -23)],
        [(34, -9, 6), (35, 0, -16), (30, 6, -39), (20, 10, -63)]],
    'Release': [
        [(43, -15, -33), (31, -12, -63), (20, -10, -83), (6, -11, -96)],
        [(43, -36, -32), (30, -35, -64), (14, -35, -86), (-1, -35, -96)],
        [(44, -55, -29), (31, -56, -59), (14, -57, -78), (-2, -58, -86)],
        [(46, -73, -23), (35, -77, -48), (22, -80, -63), (9, -82, -71)],
        [(24, -10, 6), (12, 0, -8), (-6, 11, -24), (-22, 16, -37)]],
    'Magazine': [
        [(30, -15, -18), (10, -16, -34), (-14, -14, -32), (-27, -12, -18)],
        [(30, -36, -17), (8, -36, -32), (-17, -33, -28), (-28, -30, -12)],
        [(31, -55, -14), (9, -55, -27), (-12, -53, -22), (-24, -50, -9)],
        [(33, -73, -8), (14, -72, -19), (-3, -71, -15), (-14, -68, -4)],
        [(18, -14, 29), (2, -9, 38), (-16, -5, 38), (-29, -2, 24)]],
    'Slide': [
        [(30, -15, -7), (12, -16, -25), (-10, -15, -25), (-26, -14, -21)],
        [(30, -36, -6), (11, -36, -26), (-13, -36, -25), (-30, -35, -20)],
        [(31, -55, -3), (10, -55, -25), (-12, -55, -25), (-27, -55, -19)],
        [(33, -73, 3), (16, -73, -20), (-2, -73, -24), (-16, -72, -19)],
        [(17, -12, 30), (6, -6, 37), (-7, -5, 35), (-19, -12, 26)]],
}


class Cage:
    def __init__(self, pose):
        self.verts, self.faces, self.paint = [], [], []
        self.pose = pose
        self.left = pose != 'Strong'
        self.dx = -13 if pose in ('Magazine', 'Slide') else 0
        self.dz = {'Magazine': 15, 'Slide': 26}.get(pose, 0)
        self.wrist = (30, -23, 93) if not self.left else (64+self.dx, -54, 70+self.dz)
        self.palm()

    def add(self, p, shade=1, flush=0, nail=0):
        self.verts.append(p)
        self.paint.append((shade, flush, nail, 1))
        return len(self.verts)-1

    def join(self, a, b):
        for i in range(len(a)):
            self.faces.append((a[i-1], a[i], b[i], b[i-1]))

    def palm(self):
        # 16 vertical intervals per side and four across each end. At the
        # distal edge the three interior bridges are shared by adjacent fingers.
        rings = []
        for j, (z, inner, outer, top, bottom) in enumerate(support if self.left else strong):
            ring = []
            for i in range(40):
                u = min(i, 36-i, 16) if i < 36 else 0
                t = u/16
                h = 2*t-1
                side = max(-1, min(1, (18-i)/2, (i+2)/2)) if i <= 36 else (i-38)/2
                edge = abs(h)**4
                x = (inner+outer)/2 + (outer-inner)/2 * side*(1-.28*edge)
                y = bottom+(top-bottom)*t - h*side*side*4.4
                depth = z + (1-t)*sat((j-8)/5)*12
                if not self.left:
                    # Keep the web behind the backstrap, with a depression
                    # for the saddle and a pad on the heel of the palm.
                    depth += 9*sat(-side)*gauss((j-10)/2)
                    y -= 3*sat(-side)*gauss((j-10)/2)
                elif self.pose=='Support':
                    # The supporting heel sits in the uncovered concavity
                    # of the backstrap, between the other thumb and fingertips.
                    x -= 12*gauss((z-27)/23)*gauss((t-.58)/.44)*sat(-side)
                    x -= 7*gauss((z-35)/36)*sat(side)
                tendon = math.cos((u-2)*math.pi*.5 + .5*h*(15-j))
                back = sat(side)*sat((j-3)/7)
                bump = .7*gauss((j-11)/4) + 2.25*gauss((j-15)/1.8)
                x += back*(tendon*bump+gauss((u-13)/3))
                y += 1.4*math.sin(3*t+.47*j)
                x += side*(1.9*gauss((j-4)/.87)*edge + .94*math.sin(.63*j+4*t))
                shade = .98 + back*tendon*.052 - .19*sat(-side)*gauss((j-11)/3)
                ring.append(self.add((x+self.dx, y, depth+self.dz), shade, sat((j-12)/3)*.65))
            if rings:
                for i in range(40):
                    if 7 <= j <= 10 and 21 <= i < 25:
                        continue
                    a, b = rings[-1], ring
                    q = (i+1) % 40
                    self.faces.append((a[i], a[q], b[q], b[i]))
            else:
                self.faces.append(tuple(reversed(ring)))
            rings.append(ring)
        r = rings[-1]
        bridges = [[r[0],r[39],r[38],r[37],r[36]]]
        for j in (4,8,12):
            start, end = r[j], r[36-j]
            row = [start]
            for i in (1,2,3):
                p = Vector(self.verts[start]).lerp(Vector(self.verts[end]), i/4)
                p.z += 4.5 if i==2 else 2.5
                row.append(self.add(p,.52,.7))
            bridges.append(row+[end])
        bridges.append(r[16:21])
        for k in range(4):
            i = 12-4*k
            socket = (r[i:i+4] + bridges[4-k][:-1] +
                      r[32-i:36-i] + bridges[3-k][:0:-1])
            self.digit(k, socket)
        socket = ([rings[6][i] for i in range(21,25)] + [rings[j][25] for j in range(6,10)] +
                  [rings[10][i] for i in range(25,21,-1)] + [rings[j][21] for j in range(10,6,-1)])
        self.digit(4, socket)

    def digit(self, k, socket):
        thumb = k==4
        points = list(map(Vector,grips[self.pose][k]))
        size = [10.1,10.4,9.85,8.65,12.25][k]
        # Distal loops outline the cuticle, curved plate and pale free edge.
        # Compress folds on the flexor side of each interphalangeal joint.
        rows = [(0,1.14),(.32,1.02),(.6,.95),(.81,.985),(.91,1.04),
                (.968,1.045),(1,1.02),(1.05,1.045),(1.14,.99),(1.33,.91),
                (1.66,.86),(1.85,.89),(1.96,.955),(2,.91),(2.08,.94),
                (2.18,.87),(2.24,.85),(2.32,.845),(2.54,.851),(2.67,.82),
                (2.76,.78),(2.81,.735),(2.87,.66),(2.96,.44),(3,.19)]
        def sample(t):
            seg = max(0,min(2,int(t)))
            return points[seg].lerp(points[seg+1], t-seg)
        last = socket
        for j, (t,radius) in enumerate(rows):
            p = sample(t)
            f = (sample(t+.3)-sample(t-.3)).normalized()
            if thumb:
                direction = Vector((-.68,.83,.41)) if not self.left else Vector((.88,.62,.34))
                dorsal = (direction-f*direction.dot(f)).normalized()
            else:
                dorsal = f.cross(Vector((0,1,0))).normalized()
            across = dorsal.cross(f).normalized()
            ring = []
            for i in range(16):
                a = (i-2)*math.pi/8
                u,v = math.cos(a),math.sin(a)
                nail = 17<=j<=21 and u>.69
                rim = nail and j==21
                groove = (j in (6,13) and u<0) or (j in (5,7,12,14) and u>.15)
                cuticle = j==16 and u>.64
                if thumb:
                    # The basal phalanx is muscular. The interphalangeal
                    # crease tapers off at both sides of the thumb.
                    groove = j in (12,14) and abs(u)>.32
                    radius = 1.26-.26*t if t<1 else radius
                nail_edge = 17<=j<=21 and .33<u<.69
                r = radius*size - (.32 if groove else .55 if cuticle or nail_edge else 0)
                offset = u*r*(1+.11*v*v)
                if nail:
                    offset = size*(.875-.265*v*v-.10*(t-2.32))
                if j>=15 and u<0:
                    offset *= 1.065
                if thumb and t<1:
                    offset *= 1.14-.14*t
                point = p + dorsal*offset + across*(r*.935*v*(1+.08*u*u))
                if groove:
                    point += f*(.82*v + .39*math.sin(5*a))
                if nail:
                    point += f*(.61-1.6*v*v if j>=20 else 1.2*v*v)
                shade = 1.6 if rim else 1.07 if nail else .56 if cuticle or nail_edge else .72 if groove else .97
                flush = -.92 if rim else -.38 if nail else .42+.5*gauss((t-1)*3)+.36*gauss((t-2.5)*2)
                ring.append(self.add(point,shade,flush,float(nail)))
            if thumb and j==0:
                # The opening is wound around the palmar surface. Align the
                # knuckle with that opening without twisting the web.
                def cost(start):
                    return sum((Vector(self.verts[ring[i]])-Vector(self.verts[last[(start+i)%16]])).length_squared
                               for i in range(16))
                start = min(range(16), key=cost) if not self.left else 0
                if self.left:
                    if self.pose=='Support':
                        Cage.thumb_start = min(range(16), key=cost)
                    start = Cage.thumb_start
                last = last[start:]+last[:start]
            self.join(last,ring)
            last = ring
        self.faces.append(tuple(last))

    def subdivide(self):
        mesh = bpy.data.meshes.new(self.pose)
        mesh.from_pydata(self.verts, [], self.faces)
        pigment = mesh.color_attributes.new('Pigment', 'FLOAT_COLOR', 'POINT')
        for c, value in zip(pigment.data, self.paint):
            c.color = value
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bm.verts.ensure_lookup_table()
        bm.verts.index_update()
        bmesh.ops.delete(bm,geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        assert all(e.is_contiguous for e in bm.edges), 'Open seam in hand cage'
        if self.left:
            for v in bm.verts:
                v.co.x *= -1
        else:
            bmesh.ops.reverse_faces(bm, faces=list(bm.faces))
        assert bm.calc_volume(signed=True)>0
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(self.pose, mesh)
        bpy.context.scene.collection.objects.link(obj)
        sub = obj.modifiers.new('Skin','SUBSURF')
        sub.levels = 1
        graph = bpy.context.evaluated_depsgraph_get()
        self.mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
        self.points = [v.co.copy() for v in self.mesh.vertices]
        self.paint = [c.color[:] for c in self.mesh.color_attributes['Pigment'].data]
        self.faces = [tuple(f.vertices) for f in self.mesh.polygons]
        self.wrist = Vector(self.wrist)
        if self.left:
            self.wrist.x *= -1
        obj.hide_render = True

    def sculpt(self):
        for i,p in enumerate(self.points):
            x,y,z = p
            shade,flush,nail,_ = self.paint[i]
            # Wrist flexion lines terminate on the inside. A few subtle
            # dorsal veins branch along the metacarpals into the wrist.
            palm = -x if self.left else x
            along = z-self.dz + (35 if self.left else 0)
            across = y + (48 if self.left else 20)
            dorsal = sat((palm-self.wrist.x*(1 if not self.left else -1))/11)
            vein = 0
            for sign in (-1,1):
                line = across + sign*(6+.11*(100-along)) + 2.5*math.sin(along*.089+sign)
                vein += gauss(line/1.82)*gauss((along-65)/36)
            vein *= sat(along/18)*dorsal
            fold = 0
            for j in (0,1,2):
                line = along - 79-j*4 + .12*across+1.6*math.cos(.12*across+j)
                fold += gauss(line/1.2)*gauss(across/25)*(1-.67*dorsal)
            p.x += (-1 if self.left else 1)*(.64*vein+.3*fold)
            if self.pose=='Strong' and -66<y<31:
                # The rounded grip compresses the pads. Keep the web and
                # fingers in contact at opposite ends of its sloped section.
                depth = z+.234*y
                back = depth>5
                d = Vector((abs(x)-9.2, (depth-21.9) if back else (-depth-14)))
                r = 8.35 if back else 8.05
                if max(d)<r:
                    n = Vector((max(d.x,0), max(d.y,0)))
                    if n.length:
                        dist = n.length
                        n.normalize()
                    else:
                        dist = max(d)
                        n = Vector((1,0) if d.x>d.y else (0,1))
                    if dist<r:
                        p.x += math.copysign((r-dist)*n.x,x)
                        p.z += (1 if back else -1)*(r-dist)*n.y
            if self.pose=='Strong' and y < -20:
                # The magazine tilts about the centre of its travel. Leave
                # room at the little finger and the butt of the palm.
                if abs(x)<20 and z<0:
                    p.z = min(p.z, -18.4+max(0,abs(x)-12)*.89)
                if z>-10 and z<50 and x>12:
                    p.x = max(p.x,17.4+9*sat((-y-20)/42)*sat((51-z)/7)*sat((z+10)/10))
                if 8<x<38 and -17<z<53:
                    end = sat((x-8)/9)*sat((38-x)/10)
                    side = sat((z+17)/9)*sat((53-z)/9)
                    p.y += max(0, -64+.212*x-y)*end*side
            if self.pose=='Slide' and -30 < z < 29 and y<0 and x>-27:
                # Side faces and crown clearance in the overhand pose.
                clearance = 15.85 + 2.7*sat((x-20)/3)
                if abs(z)<clearance and x>-12:
                    p.z = math.copysign(clearance,z)
            if self.pose=='Magazine' and z>14 and y>-12:
                # The thumb curls behind the bevel of the heel.
                p.z += 2.9*gauss((x+12)/10)*sat((y+12)/8)*sat((z-14)/6)
            if self.pose=='Slide' and -29<x<0 and abs(z)<14:
                p.x += min(5.5,max(0,-10-x))*gauss(z/12)
            self.paint[i] = (shade*(1-.26*fold),flush-1.12*vein,nail)
        for v,p in zip(self.mesh.vertices,self.points):
            v.co = p
        self.mesh.update()
        self.mesh.calc_loop_triangles()
        self.normals = [v.normal.copy() for v in self.mesh.vertices]
        self.tris = [tuple(t.vertices) for t in self.mesh.loop_triangles]
        self.bvh = BVHTree.FromPolygons(self.points,self.faces)

    def bake(self, other):
        # Local ambient occlusion, including the second hand. Keep the colour
        # multiplicative, so the character's complexion is still chosen in game.
        directions = []
        for j in range(18):
            r = math.sqrt((j+.5)/18)
            directions.append(Vector((r*math.cos(2.4*j),r*math.sin(2.4*j), math.sqrt(1-r*r))))
        data = bytearray()
        for p,n,(shade,flush,nail) in zip(self.points,self.normals,self.paint):
            rot = n.to_track_quat('Z','Y')
            start = p+n*.32
            occ = 0
            for d in directions:
                ray = rot @ d
                dist = self.bvh.ray_cast(start,ray,23)[3]
                if other:
                    dist = min(dist or 23, other.bvh.ray_cast(start,ray,13)[3] or 23)
                occ += (1-(dist or 23)/23)
            x,y,z = p
            pores = math.sin(19*x+9*y+3*z)*.025 + math.sin(.49*y+.32*x)*math.cos(.39*z)*.036
            shade *= (.735+pores*1.6)*(1-.90*occ/len(directions))
            shade *= 1-.39*gauss((z-self.wrist.z+5)/10)
            shade *= 1-.21*gauss((z-self.wrist.z+16)/9)
            if not self.left:
                shade *= 1-.42*gauss((y-26)/10)*gauss((z-35)/18)*gauss(x/23)
            tone = (1+.08*flush-.065*nail, .96-.17*flush+.42*nail, .94-.085*flush+.5*nail)
            data.extend(round(255*sat(c*shade)) for c in tone)
        return data


def write_part(f, poses):
    base = poses[0]
    # Store topology once. Triangulate each quad on the same diagonal even
    # when the shortest diagonal changes as the fingers straighten.
    assert all(p.faces == base.faces for p in poses)
    assert len(base.points)<65536
    f.write(struct.pack('<II',len(base.points),len(base.tris)*3))
    for tri in base.tris:
        f.write(struct.pack('<3H',*tri))
    for pose in poses:
        print(pose.pose,len(pose.points),'vertices',len(pose.tris),'triangles',flush=True)
        for p in [pose.wrist]+pose.points:
            f.write(struct.pack('<3h', *(round(v*100) for v in p)))
        for n in pose.normals:
            f.write(struct.pack('<3b', *(round(v*127) for v in n)))
        f.write(pose.colour)


hands = [Cage(pose) for pose in grips]
for hand in hands:
    hand.subdivide()
    hand.sculpt()
for i,hand in enumerate(hands):
    hand.colour = hand.bake(hands[1-i] if i<2 else None)
with OUT.open('wb') as file:
    file.write(b'PAL1')
    write_part(file, hands[:1])
    write_part(file, hands[1:])
