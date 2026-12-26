"""Models every item and structure and renders its card art (inked outlines, soft flat colour)."""
import math
import os
import random
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from common import *  # noqa: E402,F403

OUT = os.environ.get('RENDER_OUT') or os.path.join(HERE, 'renders')
os.makedirs(OUT, exist_ok=True)
random.seed(5)

WOOD, WOOD_D = '#a8765c', '#7a5250'
STONE, STONE_L, STONE_D = '#b3abb8', '#d3cbc9', '#8b8294'
GOLD, CLOTH_R, CLOTH_B, LEAF, LEAF_D = '#ebbd5c', '#c65a5e', '#5478c4', '#8aab6e', '#64875f'
CREAM, INK = '#f3ece2', '#3f3240'


def healing_potion():
    liquid, glass = mat('#d65f6c', 0.35), mat('#f0dfe4', 0.3)
    sphere('body', 0.62, liquid, (0, 0, 0.68))
    cyl('neck', 0.2, 0.2, 0.5, glass, (0, 0, 1.4), seg=24, smooth=True)
    torus('lip', 0.21, 0.055, glass, (0, 0, 1.66))
    cyl('cork', 0.17, 0.2, 0.26, mat(WOOD), (0, 0, 1.8), seg=14)
    torus('cord', 0.22, 0.035, mat(GOLD), (0, 0, 1.36))
    rhombus('mark', 0.3, 0.42, 0.05, mat(CREAM), (0, -0.63, 0.68))
    sphere('shine', 0.1, mat('#ffe9ec', 0.3, 0.4), (-0.3, -0.5, 1.0), (0.7, 0.5, 1.2))


def poison_vial():
    cyl('body', 0.66, 0.19, 1.15, mat('#7fae5d', 0.35), (0, 0, 0.6), seg=30, bevel=0.08, smooth=True)
    cyl('neck', 0.19, 0.19, 0.46, mat('#dfe8d6', 0.3), (0, 0, 1.38), seg=20, smooth=True)
    torus('lip', 0.2, 0.05, mat('#dfe8d6', 0.3), (0, 0, 1.62))
    cyl('cork', 0.16, 0.19, 0.22, mat('#6a4e66'), (0, 0, 1.74), seg=12)
    rhombus('mark', 0.3, 0.4, 0.05, mat(INK), (0, -0.56, 0.45), (math.radians(-22), 0, 0))
    for x, z, r in [(0.55, 1.45, 0.11), (0.74, 1.72, 0.075), (-0.6, 1.3, 0.07)]:
        sphere('bubble', r, mat('#a9d37f', 0.3, 0.3), (x, -0.1, z))


def fire_flask():
    sphere('body', 0.6, mat('#e2834a', 0.35), (0, 0, 0.62))
    cyl('neck', 0.18, 0.18, 0.36, mat('#f2dcc4', 0.3), (0, 0, 1.3), seg=20, smooth=True)
    torus('lip', 0.19, 0.05, mat('#f2dcc4', 0.3), (0, 0, 1.48))
    torus('band', 0.6, 0.045, mat(WOOD_D), (0, 0, 0.62))
    for x, h, w, c in [(0.0, 0.85, 0.36, '#f08a3c'), (-0.17, 0.55, 0.24, '#d9554a'), (0.19, 0.6, 0.26, '#f6b84c'), (0.02, 0.45, 0.2, '#ffe08a')]:
        z = 1.5
        poly('flame', [(x - w / 2, z + h * 0.3), (x - w * 0.2, z), (x + w * 0.3, z + 0.02), (x + w / 2, z + h * 0.35), (x + w * 0.05, z + h * 0.6), (x + w * 0.15, z + h), (x - w * 0.15, z + h * 0.62)],
             0.06, mat(c, 0.6, 0.5), (0, -0.06 - h * 0.03 if c != '#f08a3c' else 0, 0))


def temporal_shield():
    outline = [(0, 0), (-0.66, 0.62), (-0.7, 1.55), (0, 1.82), (0.7, 1.55), (0.66, 0.62)]
    poly('rim', outline, 0.14, mat(GOLD, 0.4, 0, 0.3), (0, 0, 0.05))
    poly('face', [(x * 0.82, 0.16 + z * 0.84) for x, z in outline], 0.14, mat(CLOTH_B), (0, -0.04, 0.05))
    rhombus('crest', 0.46, 0.74, 0.08, mat(CREAM), (0, -0.13, 1.02))
    rhombus('core', 0.2, 0.34, 0.08, mat('#9fc0ff', 0.3, 0.8), (0, -0.18, 1.02))
    for a in range(0, 360, 45):
        x, z = math.cos(math.radians(a)) * 1.0, math.sin(math.radians(a)) * 1.08
        rhombus('spark', 0.1, 0.18, 0.04, mat('#bcd3ff', 0.3, 0.6), (x, 0.1, 1.0 + z))


def sunder_hammer():
    tilt = math.radians(32)
    cyl('handle', 0.1, 0.1, 1.55, mat(WOOD), (-0.12, 0, 0.78), (0, tilt, 0), seg=12)
    for k in (0.2, 0.33, 0.46):
        torus('grip', 0.11, 0.03, mat(CLOTH_R), (-0.12 + (k - 0.78) * math.sin(tilt), 0, 0.78 + (k - 0.78) * math.cos(tilt)), (0, tilt, 0))
    hx, hz = -0.12 + 0.7 * math.sin(tilt), 0.78 + 0.7 * math.cos(tilt)
    box('head', (1.05, 0.56, 0.56), mat(STONE), (hx, 0, hz), (0, tilt, 0), bevel=0.11)
    for s in (-1, 1):
        box('cap', (0.16, 0.64, 0.64), mat(STONE_D), (hx + s * 0.55 * math.cos(tilt), 0, hz - s * 0.55 * math.sin(tilt)), (0, tilt, 0), bevel=0.06)
    rhombus('rune', 0.22, 0.36, 0.04, mat('#d98fb0', 0.4, 0.6), (hx, -0.29, hz), (0, tilt, 0))
    for x, z, r in [(0.95, 0.75, 0.13), (1.05, 0.38, 0.09), (0.75, 0.2, 0.07)]:
        gem('shard', r, r * 1.3, mat(STONE_L), (x, -0.1, z))


def cleansing_herb():
    for i, a in enumerate((-48, -26, -6, 14, 34, 52)):
        r = math.radians(a)
        length = 1.2 - abs(a) * 0.004
        x, z = math.sin(r) * length, 0.45 + math.cos(r) * length
        cyl('stem', 0.028, 0.022, length, mat(LEAF_D), (x / 2, 0.02, 0.45 + (z - 0.45) / 2), (0, r, 0), seg=7)
        for k in (0.55, 0.85):
            for s in (-1, 1):
                rhombus('leaf', 0.2, 0.42, 0.045, mat(LEAF if (i + s) % 2 else LEAF_D),
                        (x * k + s * 0.11, -0.03 * s, 0.45 + (z - 0.45) * k + 0.05), (0, r + s * 0.8, 0))
        for p in range(5):
            pa = p * math.tau / 5
            sphere('petal', 0.075, mat(CREAM), (x + math.cos(pa) * 0.085, -0.09, z + math.sin(pa) * 0.085), (1, 0.5, 1), sub=2)
        sphere('pollen', 0.055, mat(GOLD), (x, -0.15, z), sub=2)
    for s in (-1, 1):
        cyl('tail', 0.028, 0.028, 0.5, mat(LEAF_D), (s * 0.11, 0, 0.2), (0, -s * 0.45, 0), seg=7)
    torus('tie', 0.13, 0.07, mat(CLOTH_B), (0, 0, 0.45))
    for s in (-1, 1):
        rhombus('bow', 0.2, 0.46, 0.05, mat(CLOTH_B), (s * 0.24, -0.1, 0.45), (0, s * 1.35, 0))


def war_drum():
    cyl('shell', 0.72, 0.72, 0.82, mat(CLOTH_R), (0, 0, 0.62), seg=40, smooth=True)
    for z in (0.2, 1.04):
        torus('hoop', 0.73, 0.075, mat(WOOD_D), (0, 0, z))
    cyl('skin', 0.68, 0.68, 0.05, mat(CREAM), (0, 0, 1.08), seg=40)
    for i in range(12):
        a, b = i * math.tau / 12, (i + 0.5) * math.tau / 12
        for p, q in ((Vector((math.cos(a) * 0.755, math.sin(a) * 0.755, 0.98)), Vector((math.cos(b) * 0.755, math.sin(b) * 0.755, 0.26))),
                     (Vector((math.cos(b) * 0.755, math.sin(b) * 0.755, 0.26)), Vector((math.cos(a + math.tau / 12) * 0.755, math.sin(a + math.tau / 12) * 0.755, 0.98)))):
            d = q - p
            o = cyl('rope', 0.022, 0.022, d.length, mat(GOLD), tuple((p + q) / 2), seg=6)
            o.rotation_mode = 'QUATERNION'
            o.rotation_quaternion = d.to_track_quat('Z', 'Y')
    for s in (-1, 1):
        cyl('stick', 0.045, 0.045, 1.1, mat(WOOD), (s * 0.22, -0.05, 1.45), (0, s * math.radians(55), 0), seg=10)
        sphere('head', 0.12, mat(CREAM), (s * 0.67, -0.05, 1.76))


def stone_wall():
    shades = [STONE, STONE_L, STONE_D]
    for row in range(4):
        n = 3 if row % 2 == 0 else 4
        w = 1.8 / 3
        x = -0.9
        widths = [w] * 3 if n == 3 else [w / 2, w, w, w / 2]
        for bw in widths:
            box('block', (bw - 0.045, 0.55 + random.uniform(-0.05, 0.05), 0.34), mat(random.choice(shades)),
                (x + bw / 2, 0, 0.19 + row * 0.37), (0, 0, random.uniform(-0.03, 0.03)), bevel=0.05)
            x += bw
    for x in (-0.62, 0.0, 0.62):
        box('merlon', (0.36, 0.55, 0.28), mat(STONE_L), (x, 0, 1.68), bevel=0.05)
    rhombus('crest', 0.28, 0.44, 0.04, mat(CLOTH_B), (0, -0.31, 0.93))


def healing_spring():
    torus('basin', 0.82, 0.19, mat(STONE_L), (0, 0, 0.25))
    cyl('base', 0.92, 0.84, 0.22, mat(STONE_D), (0, 0, 0.11), seg=10, bevel=0.04)
    cyl('water', 0.74, 0.74, 0.06, mat('#86bcd6', 0.25, 0.25), (0, 0, 0.3), seg=36)
    cyl('column', 0.17, 0.13, 0.62, mat(STONE), (0, 0, 0.6), seg=10)
    cyl('bowl', 0.14, 0.42, 0.2, mat(STONE_L), (0, 0, 0.98), seg=12)
    cyl('water2', 0.36, 0.36, 0.05, mat('#a9d6e8', 0.25, 0.35), (0, 0, 1.09), seg=30)
    gem('heart', 0.2, 0.34, mat('#b9ecf5', 0.2, 0.9), (0, 0, 1.62))
    for i in range(8):
        a = i * math.tau / 8
        sphere('drop', 0.055, mat('#cdeef7', 0.2, 0.5), (math.cos(a) * 0.52, math.sin(a) * 0.52, 0.82 + (i % 2) * 0.16), (1, 1, 1.4), sub=2)
    for x in (-1.02, 1.0):
        for k in range(3):
            rhombus('reed', 0.1, 0.62, 0.035, mat(LEAF), (x + k * 0.07, 0.1, 0.34), (0, (k - 1) * 0.35, 0))


def war_banner():
    cyl('pole', 0.065, 0.065, 2.1, mat(WOOD_D), (0, 0, 1.05), seg=12)
    box('arm', (1.18, 0.09, 0.09), mat(WOOD), (0, 0, 1.86))
    poly('cloth', [(-0.5, 0.55), (0.5, 0.55), (0.5, -0.45), (0, -0.78), (-0.5, -0.45)], 0.05, mat(CLOTH_R), (0, -0.08, 1.28))
    rhombus('crest', 0.42, 0.66, 0.035, mat(CREAM), (0, -0.13, 1.36))
    rhombus('core', 0.2, 0.32, 0.03, mat(GOLD), (0, -0.16, 1.36))
    gem('finial', 0.14, 0.24, mat(GOLD, 0.35, 0.2, 0.4), (0, 0, 2.3))
    for x, y in [(-0.25, 0.1), (0.24, -0.05), (0.02, 0.22)]:
        sphere('rock', 0.2, mat(STONE_D), (x, y, 0.08), (1.2, 1, 0.7), sub=1, smooth=False)


def gold_mine():
    for x, y, z, r, c in [(-0.55, 0.25, 0.4, 0.62, STONE_D), (0.5, 0.3, 0.5, 0.7, STONE), (0, 0.45, 0.85, 0.66, STONE_D)]:
        sphere('mound', r, mat(c), (x, y, z), (1.1, 0.9, 1), sub=2, smooth=False)
    poly('mouth', [(-0.36, 0), (0.36, 0), (0.36, 0.55), (0.18, 0.78), (-0.18, 0.78), (-0.36, 0.55)], 0.2, mat(INK), (0, -0.34, 0.02))
    for s in (-1, 1):
        box('post', (0.13, 0.16, 0.86), mat(WOOD), (s * 0.45, -0.46, 0.43))
    box('lintel', (1.18, 0.18, 0.15), mat(WOOD), (0, -0.46, 0.93), (0, 0.03, 0))
    for x, z, r in [(-0.72, 0.14, 0.17), (-0.5, 0.1, 0.11), (0.74, 0.13, 0.15), (0.56, 0.09, 0.1), (0.04, 0.09, 0.09), (-0.52, 0.9, 0.11), (0.6, 0.93, 0.13)]:
        gem('gold', r, r, mat(GOLD, 0.3, 0.3, 0.5), (x, -0.55 if z < 0.5 else -0.2, z))
    rhombus('sign', 0.24, 0.34, 0.05, mat(GOLD, 0.35, 0.2), (0, -0.57, 0.95))


def watchtower():
    for sx in (-1, 1):
        for sy in (-1, 1):
            cyl('leg', 0.075, 0.065, 1.3, mat(WOOD_D), (sx * 0.42, sy * 0.36, 0.63), (sy * 0.09, -sx * 0.11, 0), seg=9)
    for s in (-1, 1):
        cyl('brace', 0.04, 0.04, 1.08, mat(WOOD), (0, -0.4, 0.62), (0, s * math.radians(48), 0), seg=8)
    box('deck', (1.12, 0.98, 0.13), mat(WOOD), (0, 0, 1.3))
    for x in (-0.48, -0.24, 0, 0.24, 0.48):
        box('rail', (0.13, 0.08, 0.34), mat(WOOD_D), (x, -0.45, 1.52))
    box('hand', (1.14, 0.1, 0.08), mat(WOOD), (0, -0.45, 1.72))
    for sx in (-1, 1):
        box('post', (0.1, 0.1, 0.72), mat(WOOD_D), (sx * 0.46, 0.34, 1.7))
    cyl('roof', 0.86, 0.02, 0.62, mat(CLOTH_B), (0, 0, 2.33), (0, 0, math.pi / 4), seg=4, bevel=0.03)
    gem('tip', 0.1, 0.18, mat(GOLD, 0.35, 0.2, 0.4), (0, 0, 2.78))


def powder_keg():
    cyl('low', 0.5, 0.64, 0.55, mat(WOOD), (0, 0, 0.3), seg=28, smooth=True)
    cyl('high', 0.64, 0.5, 0.55, mat(WOOD), (0, 0, 0.85), seg=28, smooth=True)
    for z, r in [(0.12, 0.54), (0.42, 0.63), (0.73, 0.63), (1.03, 0.54)]:
        torus('hoop', r, 0.04, mat('#5b5060', 0.5, 0, 0.5), (0, 0, z))
    cyl('lid', 0.46, 0.46, 0.04, mat(WOOD_D), (0, 0, 1.14), seg=28)
    rhombus('mark', 0.34, 0.48, 0.05, mat(CLOTH_R), (0, -0.66, 0.58))
    cyl('fuse', 0.03, 0.03, 0.42, mat(INK), (0.12, 0, 1.32), (0, 0.5, 0), seg=7)
    gem('spark', 0.11, 0.19, mat('#ffd56a', 0.4, 1.2), (0.24, 0, 1.54))


def underworld_wall():
    shades = ['#514458', '#63516c', '#44394d']
    for x, h, w, y in [(-0.72, 1.25, 0.26, 0.05), (-0.34, 1.75, 0.3, -0.08), (0.06, 2.1, 0.34, 0.06), (0.46, 1.6, 0.3, -0.1), (0.8, 1.1, 0.24, 0.04)]:
        cyl('spike', w, 0.015, h, mat(random.choice(shades)), (x, y, h / 2), (0, random.uniform(-0.1, 0.1), random.uniform(0, 1)), seg=5, bevel=0.025)
    for x, z in [(-0.34, 0.75), (0.08, 1.15), (0.46, 0.6)]:
        rhombus('eye', 0.13, 0.27, 0.05, mat('#c99bff', 0.3, 1.3), (x, -0.42, z))
    for x in (-0.95, -0.55, 0.62, 1.0):
        sphere('rubble', random.uniform(0.11, 0.18), mat(shades[2]), (x, -0.2, 0.07), sub=1, smooth=False)


MODELS = {
    'healing-potion': healing_potion, 'poison-vial': poison_vial, 'fire-flask': fire_flask, 'temporal-shield': temporal_shield,
    'sunder-hammer': sunder_hammer, 'cleansing-herb': cleansing_herb, 'war-drum': war_drum, 'stone-wall': stone_wall,
    'healing-spring': healing_spring, 'war-banner': war_banner, 'gold-mine': gold_mine, 'watchtower': watchtower,
    'powder-keg': powder_keg, 'underworld-wall': underworld_wall,
}


def stage():
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x, scene.render.resolution_y = 800, 1120
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'Standard'

    world = bpy.data.worlds.new('w')
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (*rgb('#c9bfe0'), 1)
    bg.inputs['Strength'].default_value = 0.6

    for energy, colour, rot in [(2.6, '#fff0dc', (48, 0, -38)), (0.8, '#b9c4ff', (68, 0, 62))]:
        light = bpy.data.lights.new('sun', 'SUN')
        light.energy, light.color, light.angle = energy, rgb(colour), math.radians(20)
        o = bpy.data.objects.new('sun', light)
        scene.collection.objects.link(o)
        o.rotation_euler = [math.radians(a) for a in rot]

    # ink outlines, to sit beside the hand-drawn cards
    scene.render.use_freestyle = True
    scene.render.line_thickness = 3.4
    settings = bpy.context.view_layer.freestyle_settings
    settings.crease_angle = math.radians(120)
    lineset = settings.linesets[0] if settings.linesets else settings.linesets.new('ink')
    if not lineset.linestyle:
        lineset.linestyle = bpy.data.linestyles.new('ink')
    lineset.linestyle.color = rgb(INK)
    lineset.select_silhouette = lineset.select_border = lineset.select_crease = True


def frame_camera():
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    pts = [o.evaluated_get(deps).matrix_world @ Vector(c) for o in bpy.context.scene.objects if o.type == 'MESH'
           for c in o.evaluated_get(deps).bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    centre = (lo + hi) / 2
    cam_data = bpy.data.cameras.new('cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = max((hi.z - lo.z) * 1.6, (hi.x - lo.x) * 1.7, 2.4)
    cam = bpy.data.objects.new('cam', cam_data)
    bpy.context.scene.collection.objects.link(cam)
    direction = Vector((0.18, -1.0, 0.36)).normalized()
    cam.location = centre + direction * 8
    cam.rotation_mode = 'QUATERNION'
    cam.rotation_quaternion = (-direction).to_track_quat('-Z', 'Y')
    bpy.context.scene.camera = cam


only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
for name, build in MODELS.items():
    if only and name not in only:
        continue
    clear()
    stage()
    build()
    frame_camera()
    bpy.context.scene.render.filepath = os.path.join(OUT, f'{name}.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED', name)
