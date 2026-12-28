"""Models the powder keg and the underworld wall and renders their card art (inked outlines, soft flat colour)."""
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
