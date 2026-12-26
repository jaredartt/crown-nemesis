"""Builds the battlefield diorama and exports public/models/environment.glb.

Blender is Z-up; the glTF exporter turns +Y (far side here) into three.js -Z.
The 4x5 board sits at the origin with its surface at z = 0; its tiles are built by the game.
Trees, rocks and flowers come from Kenney's Nature Kit (CC0).
"""
import math
import os
import random
import sys

import bmesh
import bpy

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from common import *  # noqa: E402,F403
from mathutils import Matrix, Vector  # noqa: E402

KIT = os.path.join(HERE, 'kit')
random.seed(11)
clear()

PALETTE = {  # Kenney material name -> colour that matches the game
    'leafsGreen': '#7f9a78', 'leafsDark': '#5f7d6b', 'leafsFall': '#c98e63', 'grass': '#8fa882',
    'woodBark': '#7a5b57', 'woodBarkDark': '#5d4548', 'wood': '#9a7560', 'woodInner': '#c9a68a',
    'stone': '#b6aeb8', 'stoneDark': '#8a8392', 'dirt': '#a58a7e', 'dirtDark': '#7d655f',
    'colorRed': '#c56a5c', 'colorPurple': '#9a86b8', 'colorYellow': '#e3c171', 'colorWhite': '#efe9e4',
    '_defaultMat': '#b6aeb8', 'water': '#8fb4c9',
}


def rounded_slab(name, w, d, radius, z_top, z_bottom, material, shrink=1.0, jitter=0.0):
    """A rounded rectangle extruded downwards; `shrink` tapers the underside."""
    pts = []
    for cx, cy, a0 in ((w / 2 - radius, d / 2 - radius, 0), (-w / 2 + radius, d / 2 - radius, 90),
                       (-w / 2 + radius, -d / 2 + radius, 180), (w / 2 - radius, -d / 2 + radius, 270)):
        for i in range(7):
            a = math.radians(a0 + i * 15)
            pts.append((cx + radius * math.cos(a), cy + radius * math.sin(a)))
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    top = [bm.verts.new((x, y, z_top)) for x, y in pts]
    bot = [bm.verts.new((x * shrink + random.uniform(-jitter, jitter), y * shrink + random.uniform(-jitter, jitter),
                         z_bottom + random.uniform(-jitter, jitter))) for x, y in pts]
    bm.faces.new(top)
    bm.faces.new(list(reversed(bot)))
    n = len(pts)
    for i in range(n):
        bm.faces.new((top[i], bot[i], bot[(i + 1) % n], top[(i + 1) % n]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return obj(name, me, material)


static = []
# things the wind moves are kept apart so the game can sway them
windy = {'wind_trees': [], 'wind_grass': [], 'wind_flags': []}

# island
static.append(rounded_slab('grass', 11.6, 9.8, 2.6, -0.30, -0.62, mat('#93a886')))
static.append(rounded_slab('lip', 11.35, 9.55, 2.5, -0.60, -0.95, mat('#8c6d66')))
static.append(rounded_slab('earth', 11.1, 9.3, 2.45, -0.93, -2.1, mat('#6f555a'), shrink=0.72, jitter=0.16))
static.append(rounded_slab('root', 8.0, 6.7, 2.0, -2.05, -3.5, mat('#54424d'), shrink=0.34, jitter=0.3))

# board plinth: a two-step stone dais the tiles sit on
static.append(box('dais_low', (4.9, 5.9, 0.16), mat('#8f8795'), (0, 0, -0.245), bevel=0.05))
static.append(box('dais_top', (4.5, 5.5, 0.14), mat('#cfc7c4'), (0, 0, -0.105), bevel=0.04))
for sx in (-1, 1):
    for sy in (-1, 1):
        static.append(box('corner', (0.34, 0.34, 0.3), mat('#8f8795'), (sx * 2.4, sy * 2.9, -0.14), bevel=0.05))
        static.append(gem('corner_gem', 0.1, 0.17, mat('#5b86d6' if sy < 0 else '#b85a62', 0.35, 0.35), (sx * 2.4, sy * 2.9, 0.2)))

# paving stones scattered around the dais
for _ in range(70):
    x, y = random.uniform(-3.6, 3.6), random.uniform(-4.1, 4.1)
    if abs(x) < 2.75 and abs(y) < 3.2:
        continue
    static.append(cyl('pebble', random.uniform(0.07, 0.17), random.uniform(0.05, 0.14), 0.05, mat('#bdb3b4'),
                      (x, y, -0.29), (0, 0, random.uniform(0, 6)), seg=6, bevel=0.012))


def load(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, f'{name}.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = world
        for slot in o.material_slots:
            base = slot.material.name.split('.')[0]
            slot.material = mat(PALETTE.get(base, '#b6aeb8'), name=f'kit_{base}')
    for o in new:
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
    return meshes


library = {}


def place(name, x, y, height, z=-0.31, turn=None):
    """Drop a kit model at (x, y), scaled so that it stands `height` units tall."""
    if name not in library:
        parts = load(name)
        bpy.context.view_layer.update()
        zs = [(p.matrix_world @ Vector(c)).z for p in parts for c in p.bound_box]
        library[name] = (parts, max(zs) - min(zs), min(zs))
        for p in parts:
            p.hide_render = True
            bpy.context.collection.objects.unlink(p)
    parts, h, low = library[name]
    s = height / max(h, 0.01)
    turn = random.uniform(0, math.tau) if turn is None else turn
    for p in parts:
        c = p.copy()
        c.data = p.data.copy()
        bpy.context.collection.objects.link(c)
        c.hide_render = False
        c.matrix_world = (Matrix.Translation((x, y, z - low * s)) @ Matrix.Rotation(turn, 4, 'Z')
                          @ Matrix.Scale(s, 4) @ p.matrix_world)
        if name.startswith('tree'):
            windy['wind_trees'].append(c)
        elif name.startswith(('grass', 'plant', 'flower')):
            windy['wind_grass'].append(c)
        else:
            static.append(c)


# tall things stay behind and beside the board so they never hide a card
trees = ['tree_default', 'tree_oak', 'tree_detailed', 'tree_fat', 'tree_thin']
for x, y, h in [(-4.6, 3.4, 1.9), (-3.6, 3.9, 1.5), (-2.7, 4.25, 1.2), (-4.95, 1.9, 1.5), (-4.4, 0.6, 1.05),
                (4.6, 3.2, 2.0), (3.6, 4.0, 1.45), (2.6, 4.3, 1.1), (5.0, 1.6, 1.3), (4.7, -0.2, 0.95),
                (-1.4, 4.45, 0.95), (1.2, 4.5, 0.9), (-5.0, -1.2, 1.0), (5.0, -1.7, 1.1)]:
    place(random.choice(trees), x, y, h)
for x, y, h in [(-4.0, 2.6, 1.3), (3.9, 2.3, 1.2), (-0.2, 4.55, 1.15)]:
    place(random.choice(['tree_default_fall', 'tree_oak_fall']), x, y, h)
for x, y, h in [(-3.5, 1.4, 0.45), (3.4, 0.9, 0.5), (-4.1, -2.4, 0.55), (4.0, -2.9, 0.4), (-3.0, -3.9, 0.3),
                (3.0, 3.55, 0.45), (-3.2, 2.9, 0.35), (4.4, -1.0, 0.3)]:
    place(random.choice(['rock_largeA', 'rock_largeB', 'rock_largeC', 'rock_tallA']), x, y, h)
for _ in range(120):
    x, y = random.uniform(-5.3, 5.3), random.uniform(-4.5, 4.5)
    if (abs(x) < 2.75 and abs(y) < 3.2) or (abs(x) > 4.2 and abs(y) > 3.3):
        continue
    kind = random.choice(['grass', 'grass_leafs', 'grass_large', 'grass', 'grass_leafs', 'plant_bush',
                          'flower_redA', 'flower_yellowA', 'flower_purpleA', 'mushroom_tanGroup'])
    place(kind, x, y, random.uniform(0.13, 0.24) if kind != 'plant_bush' else random.uniform(0.25, 0.4))
for x, y in [(-3.3, -1.0), (3.35, -0.5)]:
    place('log', x, y, 0.22)


def grid(name, cols, rows, point, material):
    """A single sheet of small quads, so it can ripple. point(u, v) gives its shape, u and v in 0..1."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts = [[bm.verts.new(point(c / cols, r / rows)) for c in range(cols + 1)] for r in range(rows + 1)]
    for r in range(rows):
        for c in range(cols):
            bm.faces.new((verts[r][c], verts[r + 1][c], verts[r + 1][c + 1], verts[r][c + 1]))
    bm.to_mesh(me)
    bm.free()
    return obj(name, me, material)


def banner(x, y, colour):
    static.append(cyl('pole', 0.045, 0.045, 1.55, mat('#4a3c48'), (x, y, 0.46), seg=10))
    static.append(box('arm', (0.62, 0.07, 0.05), mat('#4a3c48'), (x, y - 0.07, 1.18)))

    def cloth(u, v):  # a pennant hanging from z = 1.16, pointed at the bottom
        px = -0.26 + 0.52 * u
        bottom = -0.28 - 0.18 * (1 - abs(px) / 0.26)
        return (x + px, y - 0.115, 0.8 + 0.36 + (bottom - 0.36) * v)

    def crest(u, v):  # a rhombus lying just in front of the cloth
        top, left, low, right = (0, 0.15), (-0.1, 0), (0, -0.15), (0.1, 0)
        ax = top[0] + (left[0] - top[0]) * v
        az = top[1] + (left[1] - top[1]) * v
        bx = right[0] + (low[0] - right[0]) * v
        bz = right[1] + (low[1] - right[1]) * v
        return (x + ax + (bx - ax) * u, y - 0.133, 0.86 + az + (bz - az) * u)

    windy['wind_flags'].append(grid('cloth', 8, 14, cloth, mat(colour)))
    windy['wind_flags'].append(grid('crest', 4, 4, crest, mat('#f4efe8')))
    # an iron bowl with a brass lip; the game lights the fire in it
    static.append(cyl('brazier', 0.055, 0.115, 0.13, mat('#4a3c48'), (x, y, 1.3), seg=8))
    static.append(cyl('brazier_lip', 0.135, 0.135, 0.035, mat('#e3c171', 0.35, 0.2, 0.4), (x, y, 1.375), seg=8, bevel=0.008))


for x in (-2.95, 2.95):
    banner(x, 2.7, '#a94f5c')
    banner(x, -2.7, '#3f6fc4')

# ruined pillars framing the far side
for x, y, h in [(-3.45, 3.3, 1.0), (3.45, 3.25, 0.65)]:
    static.append(box('plinth', (0.55, 0.55, 0.16), mat('#8f8795'), (x, y, -0.22), bevel=0.04))
    static.append(cyl('pillar', 0.19, 0.17, h, mat('#cfc7c4'), (x, y, -0.14 + h / 2), seg=8, bevel=0.025))
    static.append(box('capital', (0.48, 0.48, 0.12), mat('#b6aeb8'), (x, y, -0.1 + h), (0, 0, 0.12), bevel=0.03))

def join(objects, name):
    """Merge into one object so the game draws it in a handful of calls."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        for m in list(o.modifiers):
            bpy.context.view_layer.objects.active = o
            o.select_set(True)
            bpy.ops.object.modifier_apply(modifier=m.name)
            o.select_set(False)
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    bpy.context.object.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


join(static, 'scenery')
for name, objects in windy.items():
    join(objects, name)


def refine(o, longest):
    """Cut long edges so there are vertices to hold the baked shading. Flat faces keep their shape."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for _ in range(7):
        edges = [e for e in bm.edges if e.calc_length() > longest]
        if not edges:
            break
        bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bm.to_mesh(o.data)
    bm.free()


def bake_occlusion():
    """Ambient occlusion, rendered once into the vertex colours."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 96
    if scene.world is None:
        scene.world = bpy.data.worlds.new('w')
    scene.world.light_settings.distance = 0.8
    for o in [o for o in scene.collection.all_objects if o.type == 'MESH' and not o.hide_render]:
        if o.name == 'scenery':
            refine(o, 0.32)
        me = o.data
        while me.color_attributes:
            me.color_attributes.remove(me.color_attributes[0])
        layer = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        me.color_attributes.active_color = layer
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
        values = [0.0] * (len(layer.data) * 4)
        layer.data.foreach_get('color', values)
        # soften: deepest corners keep a little light
        for i in range(0, len(values), 4):
            v = 0.42 + 0.58 * values[i] ** 0.8
            values[i] = values[i + 1] = values[i + 2] = v
        layer.data.foreach_set('color', values)
        print('BAKED', o.name, len(layer.data))


# floating crystals stay separate so the game can bob them
for i, (x, y, z, s) in enumerate([(-5.6, 0.2, 0.9, 1.0), (5.7, 0.9, 1.3, 1.25), (-4.9, -3.6, 0.35, 0.65),
                                  (5.2, -3.4, 0.6, 0.8), (0.0, 5.6, 1.2, 1.4)]):
    g = gem(f'crystal_{i}', 0.2 * s, 0.38 * s, mat('#9fb8ee', 0.2, 0.55), (x, y, z))

bake_occlusion()

out = os.path.join(ROOT, 'public', 'models', 'environment.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True,
                          export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_active_vertex_color_when_no_material=True)
print('EXPORTED', out, os.path.getsize(out), 'tris', sum(len(p.vertices) - 2 for o in bpy.data.objects
                                                        if o.type == 'MESH' for p in o.data.polygons))
