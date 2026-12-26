"""Original P12 first-person art. Run in Blender 5.1 background, factory startup.
Pass -- <art directory> <path to p12.glb> [preview]. See the art directory's READY.md.
Coordinates follow the existing animated palm, +Y up, +Z towards the player.
"""
import math
import sys
from pathlib import Path
from math import cos, sin, pi, radians
import bpy
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:]
out, glb = map(Path, args[:2])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
scene.unit_settings.scale_length = .001
parts = {}
for key in ('Frame', 'Slide', 'Magazine'):
    parts[key] = bpy.data.collections.new(key)
    scene.collection.children.link(parts[key])


def linear(rgb):
    return [((int(rgb[i:i+2], 16) / 255 + .055) / 1.055) ** 2.4 for i in (0, 2, 4)]


def finish(name, rgb, metal, rough, glow=0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*linear(rgb), 1)
    m.roughness, m.metallic = rough, metal
    tree = m.node_tree
    bsdf = tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = m.diffuse_color
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Roughness'].default_value = rough
    if glow:
        bsdf.inputs['Emission Color'].default_value = m.diffuse_color
        bsdf.inputs['Emission Strength'].default_value = glow
    else:
        # A fine, directional finish on the blued parts and a coarser grain on the grip.
        coord = tree.nodes.new('ShaderNodeTexCoord')
        stretch = tree.nodes.new('ShaderNodeVectorMath')
        stretch.operation = 'MULTIPLY'
        stretch.inputs[1].default_value = (2.9, .38, 3.2) if metal > .45 else (1.65,) * 3
        noise = tree.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 1
        noise.inputs['Detail'].default_value = 2
        bump = tree.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = .23
        bump.inputs['Distance'].default_value = .04 if metal > .45 else .14
        for a, b in [(coord.outputs['Object'], stretch.inputs[0]),
                     (stretch.outputs[0], noise.inputs['Vector']),
                     (noise.outputs['Fac'], bump.inputs['Height']),
                     (bump.outputs[0], bsdf.inputs['Normal'])]:
            tree.links.new(a, b)
        for i, node in enumerate((coord, stretch, noise, bump)):
            node.location = (bsdf.location.x - 240 * (4-i), -190)
    return m


blue = finish('Midnight | satin steel', '596878', .73, .32)
edge = finish('Burnished edge', '8896a0', .78, .255)
nickel = finish('Nickel | brushed', 'a4acac', .81, .235)
slate = finish('Carbon blue', '35414d', .56, .39)
charcoal = finish('Oxide', '242b32', .45, .45)
seam = finish('Inset', '101418', .14, .62)
brass = finish('Pale bronze', 'd4a36a', .68, .315)
poly = finish('Graphite | moulded', '343a3e', .075, .67)
rubber = finish('Grip | elastomer', '20252a', .015, .82)
pebble = finish('Grip | pebble', '2d3235', .04, .72)
enamel = finish('Ceramic | ivory', 'e4ebda', .12, .39)
ivory = finish('Light | opal', 'eaffd6', .02, .25, .16)
amber = finish('Light | ember', 'ff6e21', .04, .26, .16)
honey = finish('Light | centre', 'fff3a7', .02, .22, .16)


def local(p):
    x, y, z = p
    return (x, -z, y)


def loft(name, mat, rings, bevel=0, segments=2, trim=None, smooth=False):
    """Bridge matching contours. Preserve corner normals at the ends of the loft."""
    n = len(rings[0])
    verts = [local(v) for ring in rings for v in ring]
    faces = [list(range(n)), list(range(len(verts)-n, len(verts)))]
    for k in range(0, len(verts)-n, n):
        for i in range(n):
            a, b = k+i, k+(i+1) % n
            faces.append((a, b, b+n, a+n))
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    for f in bm.faces:
        f.smooth = bool(bevel or smooth)
    for e in bm.edges:
        e.smooth = e.calc_face_angle(0) < .76
    bm.to_mesh(data)
    bm.free()
    obj = bpy.data.objects.new(name, data)
    group.objects.link(obj)
    data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new('Rolled rim', 'BEVEL')
        mod.width, mod.segments = bevel, segments
        mod.limit_method, mod.angle_limit = 'ANGLE', radians(22)
        mod.harden_normals = True
        if trim:
            data.materials.append(trim)
            mod.material = 1
        mod = obj.modifiers.new('Planar highlights', 'WEIGHTED_NORMAL')
        mod.keep_sharp = True
        mod.weight = 55
    return obj


def section(axis, points, t):
    if axis == 'z':
        return [(x, y, t) for x, y in points]
    if axis == 'y':
        return [(x, t, z) for x, z in points]
    return [(t, y, z) for z, y in points]


def panel(name, mat, axis, points, lo, hi, *args, **kw):
    return loft(name, mat, [section(axis, points, t) for t in (lo, hi)], *args, **kw)


def rect(x, y, width, height, cut=0):
    w, h = width/2, height/2
    pts = [(-w, -h), (w, -h), (w, h), (-w, h)] if not cut else [
        (-w+cut, -h), (w-cut, -h), (w, -h+cut), (w, h-cut),
        (w-cut, h), (-w+cut, h), (-w, h-cut), (-w, -h+cut)]
    return [(x+a, y+b) for a, b in pts]


def disc(name, mat, axis, u, v, radius, lo, hi, bevel=0, steps=20, trim=None):
    steps = min(steps, 12 if radius < 1.71 else 16 if radius < 2.8 else 24)
    points = [(u+radius*cos(i*2*pi/steps), v+radius*sin(i*2*pi/steps)) for i in range(steps)]
    return panel(name, mat, axis, points, lo, hi, bevel, 2, trim, smooth=True)


def pair(right):
    return right + [(-x, y) for x, y in reversed(right)]


def shell():
    # A continuous crown. The taper near the player's eye catches a broad strip of sky.
    profile = pair([(11.6, 42), (13.5, 43.45), (13.5, 47.1), (12.95, 48.3),
                    (12.95, 59.4), (13.55, 60), (13.4, 61.6), (12.98, 62.55),
                    (9.21, 67.25), (8.54, 67.83), (7.47, 68.36), (4.8, 68.86)])
    rings = []
    for z, scale, dy in [(-145, .805, 2.16), (-144.15, .898, 1.17), (-141, .988, .13),
                         (-137.5, 1, 0), (32.7, 1, 0), (36.35, .988, .12),
                         (38.45, .922, .96), (39.65, .848, 1.95)]:
        rings.append([(x*scale, y+dy*(55-y)/13, z) for x, y in profile])
    loft('Crown', blue, rings, .25, 2, edge, smooth=True)
    for side in (-1, 1):
        # The flutes are cut into the silhouette. Use a single zigzag extrusion per bank.
        for start, count, step in [(-131, 5, 3.92), (-2.5, 8, 4.12)]:
            line = [(start-1.6, 12.62)]
            for j in range(count):
                t = start+j*step
                line += [(t-.59, 14.54), (t+.97, 14.54), (t+1.79, 13.16), (t+2.67, 13.16)]
            line += [(line[-1][0]+1.1, 14.54), (line[-1][0]+2.25, 12.62)]
            loft('Swept flutes', slate,
                 [[(side*x, y, z+shift) for z, x in line] for y, shift in [(45.3, -1.84), (60.86, 1.84)]],
                 .17, 2, blue)
        panel('Lower arris', charcoal, 'x', rect(-52, 45.7, 176, 1.4, .55), side*13.2, side*13.82, .13)
        panel('Inset keyline', edge, 'x', rect(-52, 45.87, 172, .29), side*13.77, side*13.87)
        panel('Cheek', slate, 'x', rect(-57.8, 54, 104, 11.6, 2.7), side*12.69, side*13.47, .28, 2, blue)
        # Repeated shallow vents follow the diagonal shoulder.
        for j in range(5):
            z = -129+j*4.05
            a = [(side*13.12, 62.5, z), (side*9.48, 67.05, z+1.15),
                 (side*9.48, 67.05, z+3.1), (side*13.12, 62.5, z+1.96)]
            loft('Shoulder relief', charcoal, [a, [(x-side*.34, y-.26, t) for x, y, t in a]], .085, 1)
    # A low stepped bed, satin inset and two fine tracks along the top.
    panel('Dorsal seam', seam, 'y', rect(0, -89, 11.8, 62, 2.4), 68.3, 69.08, .18)
    panel('Dorsal flat', slate, 'y', rect(0, -89, 10.83, 60.9, 2), 68.91, 69.27, .13)
    for side in (-1, 1):
        panel('Silk line', blue, 'y', rect(side*4.17, -89, .6, 56.9), 69.18, 69.38, .08, 1)
        panel('Spine', charcoal, 'y', rect(side*1.1, -89, .71, 58.2), 69.2, 69.35)
    panel('Hood border', seam, 'y', rect(.75, -40.5, 15.4, 35, 2.14), 67.76, 69.45, .38)
    panel('Hood', edge, 'y', rect(.85, -40.3, 13.65, 33.25, 1.46), 69.22, 69.96, .29, 3, nickel)
    for s in (-1, 1):
        panel('Hood brush', blue, 'y', rect(.85+s*5.32, -40, .42, 30.1), 69.84, 70.01)
    panel('Service cover', charcoal, 'y', rect(0, -.26, 13.92, 40.2, 2.43), 68, 69.27, .27)
    panel('Service insert', slate, 'y', rect(0, -.26, 12.83, 38.9, 2.1), 69.05, 69.47, .18, 2, blue)
    for side in (-1, 1):
        disc('Inlet', seam, 'y', side*3.25, -13.27, 2.25, 69.35, 69.53)
        disc('Flush stud', blue, 'y', side*3.25, -13.27, 1.86, 69.44, 69.78, .13, 18, edge)
        disc('Stamp', charcoal, 'y', side*3.25, -13.27, 1.14, 69.69, 69.83, 0, 6)
    for i in range(5):
        panel('Bridge rib', charcoal, 'y', rect(0, 4+2.39*i, 11.3, 1.21, .53), 69.32, 69.85, .205, 2, slate)


def mark(axis, u, v, scale, depth, mat):
    # Hand drawn, stencil cut P12 lettering. No embedded font or decal texture.
    strokes = [
        [(0, 0), (0, 6), (3.15, 6), (4.14, 5), (4.14, 3), (3.15, 2.02),
         (1.6, 2.02), (1.6, 3.23), (2.9, 3.23), (2.9, 4.79), (1.27, 4.79), (1.27, 0)],
        [(4.76, 4.86), (5.96, 6), (7, 6), (7, 0), (5.7, 0), (5.7, 4.24), (4.76, 3.65)],
        [(8.03, 4.42), (8.03, 5.17), (8.91, 6), (11.4, 6), (12.29, 5.11),
         (12.29, 3.43), (9.36, 1.29), (12.34, 1.29), (12.34, 0), (8, 0), (8, 1.91),
         (11.01, 4.08), (11.01, 4.81), (9.27, 4.81), (9.27, 4.42)]]
    direction = 1 if depth > 0 else -1
    for polygon in strokes:
        flip = -1 if axis == 'x' and direction > 0 else 1
        coords = [(u+scale*flip*(x-6.17+.105*(y-3)), v+scale*(y-3)) for x, y in polygon]
        panel('P12 | mark', mat, axis, coords, depth-direction*.06, depth+direction*.06)


def rear():
    shield = pair([(6.23, 42.8), (8.6, 45.17), (8.6, 58.8), (8.34, 60.44),
                   (7.5, 62.18), (5.33, 64.09), (3.3, 64.59)])
    panel('Rear frame', seam, 'z', shield, 38, 40.32, .54, 3)
    for factor, mat, low, high, width, border in [(.925, blue, 40.11, 40.89, .28, edge),
                                                   (.842, charcoal, 40.77, 41.31, .23, slate)]:
        panel('Inset escutcheon', mat, 'z', [(x*factor, 54+(y-54)*factor) for x, y in shield],
              low, high, width, 3, border)
    # Concentric bevels and a small amber lozenge just above the model name.
    for radius, front, back, mat, border in [
        (4.73, 41.18, 41.65, seam, None), (4.04, 41.47, 42.15, blue, nickel),
        (3.14, 42.02, 42.26, seam, None), (2.51, 42.17, 42.54, slate, blue),
        (1.37, 42.42, 42.68, brass, None)]:
        disc('Medallion', mat, 'z', 0, 57.76, radius, front, back, .115, 28, border)
    mark('z', 0, 50.07, .78, 41.35, nickel)
    for i, w in enumerate((11.3, 9.2)):
        panel('Tail scallop', slate, 'z', rect(0, 46.5-i*1.21, w, .71, .31), 41.2, 41.64, .13, 2, blue)
    for s in (-1, 1):
        panel('Upright', slate, 'z', rect(s*10.34, 52.13, 2.26, 15.47, .98), 39.38, 39.95, .2, 2, blue)
        panel('Upright polished land', edge, 'z', rect(s*10.34, 51.29, .63, 10.1), 39.87, 40.01)
        disc('Rear lock', seam, 'z', s*10.34, 58.88, 1.93, 39.51, 40.12, .12)
        disc('Rear lock cap', edge, 'z', s*10.34, 58.88, 1.48, 40, 40.35, .14)
        disc('Rear lock recess', charcoal, 'z', s*10.34, 58.88, .86, 40.24, 40.39, 0, 6)
        mark('x', -88, 54.83, 1.03, s*13.51, nickel)
        for j in range(3):
            z = -75+j*2.7
            panel('Division', brass if j == 0 else blue, 'x', [(z, 51.9), (z+2, 57.7),
                  (z+3.56, 57.7), (z+1.56, 51.9)], s*13.38, s*13.62)


def sights():
    panel('Rear shoe', seam, 'y', rect(0, 27, 19.9, 15.9, 2.71), 67.23, 69.18, .4, 3)
    notch = pair([(10.99, 68.45), (11.54, 69.34), (11.38, 71.44), (9.94, 74.95),
                  (8.52, 76.4), (3.62, 76.4), (3.34, 76.05), (3.19, 73.24),
                  (2.91, 72.1), (2.09, 71.14), (1.11, 70.7)])
    loft('Rear wings', charcoal,
         [[(x*s, y, z+(y-69)*r) for x, y in notch] for z, s, r in (
             (19.9, .88, .61), (29, 1, 0), (35.8, 1, -.092))], .32, 3, slate)
    for s in (-1, 1):
        cx = s*6.92
        for radius, front, back, mat, trim in [(2.6, 34.37, 35.88, seam, None),
                                                (2.22, 35.78, 36.22, edge, nickel),
                                                (1.91, 36.11, 36.29, charcoal, None),
                                                (1.52, 36.18, 36.51, ivory, enamel)]:
            disc('Opal window', mat, 'z', cx, 73.5, radius, front, back, .084, 22, trim)
        for i in range(3):
            panel('Sight rib', slate, 'z', rect(s*7.18, 69.01+i*.61, 7.5-i*.45, .32),
                  35.48, 35.97-i*.044, .086, 1)
    panel('Front shoe', seam, 'y', rect(0, -129.55, 7.51, 15.5, 1.96), 68.31, 69.37, .25)
    panel('Front blade', charcoal, 'x', [(-136.8, 69), (-134.5, 72.91),
          (-131.16, 76.38), (-125.1, 76.38), (-124.58, 69)], -2.29, 2.29, .33, 3, slate)
    disc('Citrine rim', amber, 'z', 0, 73.6, 1.96, -125.15, -124.47, .12, 24)
    disc('Citrine centre', honey, 'z', 0, 73.6, 1.13, -124.57, -124.34, .095, 22)


def body():
    # The curved saddle is visible directly below the steel. It flows into the palm.
    rings = [(-140, 11, 32, 40.1), (-133, 12, 29, 41.3), (-80, 12, 28, 41.3),
             (-62, 14.4, 26.2, 41.3), (-24, 15.3, 26.4, 41.3), (11, 16, 21, 41.3),
             (24, 16, 22.8, 41.3), (33, 15.7, 27.1, 41.3), (40, 14.6, 30, 41.09),
             (45.3, 12.7, 32, 40.25), (47.4, 10.02, 34.08, 39.05)]
    loft('Saddle', poly, [section('z', pair([(w*.63, a), (w*.85, a+.99), (w, a+(b-a)*.49),
         (w, b-.94), (w-.92, b)]), t) for t, w, a, b in rings], .54, 3, smooth=True)
    panel('Under slide', seam, 'y', rect(0, -51, 25.9, 178, 3), 40.54, 42.24, .38)
    panel('Tail inset', rubber, 'z', rect(0, 36.54, 16.53, 3.74, 1.67), 47, 47.8, .38)
    panel('Tail inlay', slate, 'z', rect(0, 36.54, 10.6, 1.68, .68), 47.63, 48, .16)
    for s in (-1, 1):
        disc('Side insert', seam, 'x', -18, 34.7, 3.68, s*14.19, s*15.86, .28)
        disc('Side cap', blue, 'x', -18, 34.7, 2.66, s*15.56, s*16.31, .26, 22, edge)
        panel('Thumb shelf', charcoal, 'x', [(-11, 34), (-9, 38), (5, 38),
              (15, 40), (22, 39), (22.6, 34), (16, 32.4)], s*14.68, s*17.64, .62, 3, slate)
        for i in range(5):
            panel('Shelf rib', blue, 'x', rect(11.57+i*2, 36.55, .91, 4.12),
                  s*17.49, s*17.96, .16, 1)
        panel('Mould seam', rubber, 'x', rect(-106, 34.4, 50.6, 4, 1.79), s*11.77, s*12.23, .21)
    # A continuous loop with a broad, swept curve.
    guard = [(-72.3, 28), (-71.12, 10), (-68, 3), (-64, -2.2), (-56.74, -5.51),
             (-22, -6.68), (-14, -5.3), (-16, 2.8), (-25, -.44), (-56.6, -.28),
             (-61, 1.32), (-64.53, 5.41), (-66, 12.5), (-65.38, 22.44), (-60, 28)]
    panel('Finger bow', poly, 'x', guard, -6.48, 6.48, 1.31, 3)
    panel('Dark curl', charcoal, 'x', [(-48.7, 27), (-42, 27), (-40.51, 19), (-41, 12.64),
          (-43, 7), (-46.3, 4), (-48.4, 4.2), (-46.61, 9.17), (-45.46, 16)], -3.68, 3.68, .88)
    disc('Front collar', charcoal, 'z', 0, 56, 9.29, -151.51, -105, .6, 28, blue)
    disc('Front bevel', edge, 'z', 0, 56, 8.19, -153.12, -150.57, .49, 28, nickel)
    disc('Dark cap', seam, 'z', 0, 56, 5.92, -153.5, -152.69, .25, 28)


def grip():
    def perimeter(y, width, front, back):
        return section('y', pair([(width*.52, front), (width*.81, front+1.6), (width, front+6.6),
                       (width, back-10), (width*.89, back-4.1), (width*.63, back-1),
                       (width*.32, back)]), y)

    sections = [(-65, 16.3, -6.5, 41), (-60.4, 17.1, -8, 41.49), (-55, 16.1, -9, 40),
                (-34, 16, -14, 35.6), (-10, 16.3, -19.2, 30.1), (4, 15.7, -23.6, 25.56),
                (15, 15.55, -23.4, 24.9), (24, 15.4, -26.5, 28.7), (31, 14.5, -31, 36.2)]
    loft('Curved grip', poly, [perimeter(*p) for p in sections], 1, 3, smooth=True)
    loft('Palm pad', rubber, [perimeter(y, w*.84, z-11, z+2.7) for y, w, _, z in sections[1:-1]],
         .86, 2, smooth=True)
    for i in range(16):
        y = 12-i*4.43
        z = 29.05-.237*y
        shape = pair([(9, -1.32), (9, .18), (6.59, 1.08), (4.39, 1.55)])
        loft('Grip rib', pebble, [[(x, y+t, z+b) for x, b in shape] for t in (0, 1.58)], .31, 1)
    for s in (-1, 1):
        panel('Grip insert', rubber, 'x', [(-15, 9.2), (-.6, -55), (27, -55), (13, 9.2)],
              s*14.27, s*16.63, .78, 2)
        for i in range(9):
            y = 3-i*6.54
            for j in range(4):
                z = -9.1+j*6.41-y*.225 + (i % 2)*2.21
                diamond = [(z, y-2.91), (z+2.87, y), (z, y+2.91), (z-2.87, y)]
                loft('Knurl', pebble, [section('x', diamond, s*16.57),
                     section('x', [((x+z)*.5, (t+y)*.5) for x, t in diamond], s*17.17)])


def magazine():
    def sloped(name, mat, w, d, z, bottom, top, bevel):
        loft(name, mat, [[(x, y, v-y*.24) for x, v in rect(0, z, w, d, 3.62)]
                         for y in (bottom, top)], bevel, 2)
    sloped('Inner', slate, 22.9, 32.8, 1.7, -69, 14, .94)
    sloped('Heel seam', seam, 31.7, 45, 1.58, -67, -63.98, .5)
    sloped('Heel', rubber, 34.8, 49.2, 1.85, -72.31, -66, 1.4)
    for side in (-1, 1):
        panel('Witness strip', charcoal, 'x', [(6, -63.68), (13.5, -63.68), (-3.55, 6), (-11.05, 6)],
              side*11.26, side*11.83, .21)
        for i in range(6):
            y = 2-11*i
            disc('Witness', seam, 'x', -5.56-y*.24, y, 2.11, side*11.68, side*12.01, .12, 10, blue)


group = parts['Slide']
shell()
rear()
sights()
group = parts['Frame']
body()
grip()
group = parts['Magazine']
magazine()


def studio():
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 6
    scene.cycles.max_bounces = 3
    scene.cycles.use_denoising = True
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = 1
    scene.world = bpy.data.worlds.new('Cool studio')
    scene.world.color = (.215, .239, .285)
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.render.resolution_percentage = 100
    scene.render.resolution_x = 920
    scene.render.resolution_y = 660

    def aim(obj, where, target):
        obj.location = local(where)
        obj.rotation_euler = (Vector(local(target))-obj.location).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(obj)
    for name, pos, color, power, size, height in [
            ('Window', (-165, 217, 46), (1, .927, .854), 1200000, 315, 145),
            ('Strip', (131, 118, -84), (.59, .785, 1), 775000, 285, 58),
            ('Bounce', (73, 24, 238), (.92, .85, .72), 430000, 220, 226),
            ('Rim', (-57, 55, -281), (.77, .87, 1), 530000, 196, 60)]:
        lamp = bpy.data.lights.new(name, 'AREA')
        lamp.shape = 'RECTANGLE'
        lamp.size, lamp.size_y, lamp.color, lamp.energy = size, height, color, power
        aim(bpy.data.objects.new(name, lamp), pos, (0, 27, -32))
    for label, pos, target, lens in [('Profile', (-342, 131, 192), (0, 9, -38), 51),
                                     ('First person crop', (-188, 162, 421), (0, 49, -32), 151)]:
        cam = bpy.data.cameras.new(label)
        cam.lens, cam.clip_end = lens, 2000
        obj = bpy.data.objects.new(label, cam)
        aim(obj, pos, target)
        scene.camera = obj
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            view = area.spaces.active
            view.clip_end = 2000
            view.region_3d.view_distance = 244
            view.region_3d.view_location = local((0, 14, -32))
            view.region_3d.view_rotation = bpy.data.objects['Profile'].rotation_euler.to_quaternion()
            view.shading.color_type = 'MATERIAL'
            view.overlay.show_overlays = False


def contacts(tree, pos, normal):
    # Short, deterministic rays only within a single moving part. No stale moving shadows.
    axis = normal.orthogonal().normalized()
    across = normal.cross(axis)
    offset = pos+normal*.037
    shade = 0
    for i in range(12):
        t = i*2.39996323
        z = math.sqrt((i+.5)/12)
        ray = normal*z+(axis*cos(t)+across*sin(t))*math.sqrt(1-z*z)
        d = tree.ray_cast(offset, ray, 4.8)[3]
        if d is not None:
            shade += (1-d/4.8)**2
    return 1-.64*shade/12


def merge(name, objects, graph):
    # Gather evaluated Blender loops, keeping the bevels and split normals. One primitive
    # per moving part. COLOR_0 contains linear albedo with local contact shadows.
    verts, faces, corners, materials = [], [], [], []
    for obj in objects:
        mesh = obj.evaluated_get(graph).data
        start = len(verts)
        verts.extend(v.co.copy() for v in mesh.vertices)
        for tri in mesh.loop_triangles:
            if tri.area < .000001:
                continue
            faces.append(tuple(start+i for i in tri.vertices))
            materials.append(mesh.materials[tri.material_index])
            corners.extend(mesh.corner_normals[loop].vector.copy() for loop in tri.loops)
    tree = BVHTree.FromPolygons(verts, faces, all_triangles=True)
    data = bpy.data.meshes.new(name)
    data.from_pydata([v*.001 for v in verts], [], faces)
    data.shade_smooth()
    data.normals_split_custom_set(corners)
    color = data.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='CORNER')
    params = data.uv_layers.new(name='Finish')
    occlusion = {}
    for i, lp in enumerate(data.loops):
        mat = materials[i//3]
        key = lp.vertex_index, tuple(round(v, 4) for v in corners[i])
        if key not in occlusion:
            occlusion[key] = contacts(tree, verts[lp.vertex_index], corners[i])
        light = 1 if mat in (ivory, amber, honey) else occlusion[key]
        color.data[i].color = (*[v*light for v in mat.diffuse_color[:3]], 1)
        # Blender flips V in glTF. The shader receives (roughness, metallic).
        params.uv[i].vector = (mat.roughness, 1-mat.metallic)
    print(f'{name}: {len(faces)} triangles')
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.select_set(True)


def export():
    # Keep the studio model editable at full detail. Simplify the subpixel
    # fillets for the game before evaluating normals and baking occlusion.
    for collection in parts.values():
        for obj in collection.objects:
            rim = obj.modifiers.get('Rolled rim')
            if not rim:
                continue
            if rim.width < .1 or collection == parts['Magazine'] and rim.width < .4:
                obj.modifiers.clear()
            elif rim.width < .48:
                rim.segments = 1
    graph = bpy.context.evaluated_depsgraph_get()
    bpy.ops.object.select_all(action='DESELECT')
    for key, items in parts.items():
        merge(key, items.objects, graph)
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', use_selection=True,
                              export_normals=True, export_yup=True, export_materials='NONE',
                              export_vertex_color='ACTIVE', export_texcoords=True,
                              export_animations=False, export_skins=False, export_cameras=False)
    print('P12 GLB', glb.stat().st_size, 'bytes')


studio()
bpy.data.texts.load(str(Path(__file__).resolve()), internal=True)
bpy.ops.wm.save_as_mainfile(filepath=str(out / 'p12.blend'), compress=True)
if 'preview' in args:
    scene.render.filepath = str(out / 'p12-view.png')
    bpy.ops.render.render(write_still=True)
export()
