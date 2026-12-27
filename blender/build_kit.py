"""Exports public/models/kit.glb: one mesh per scenery model, for the game to place and instance.

The game builds the island itself, to fit whatever board is being played (src/scene/island.ts).
Trees, rocks and flowers come from Kenney's Nature Kit (CC0), recoloured to match.
Each model stands on the origin and is 1 unit tall.

    blender --background --factory-startup --python blender/build_kit.py
"""
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from common import clear, mat  # noqa: E402

KIT = os.path.join(HERE, 'kit')
clear()

PALETTE = {  # Kenney material name -> colour that matches the game
    'leafsGreen': '#7f9a78', 'leafsDark': '#5f7d6b', 'leafsFall': '#c98e63', 'grass': '#8fa882',
    'woodBark': '#7a5b57', 'woodBarkDark': '#5d4548', 'wood': '#9a7560', 'woodInner': '#c9a68a',
    'stone': '#b6aeb8', 'stoneDark': '#8a8392', 'dirt': '#a58a7e', 'dirtDark': '#7d655f',
    'colorRed': '#c56a5c', 'colorPurple': '#9a86b8', 'colorYellow': '#e3c171', 'colorWhite': '#efe9e4',
    '_defaultMat': '#b6aeb8',
}

MODELS = [
    'tree_default', 'tree_oak', 'tree_detailed', 'tree_fat', 'tree_thin', 'tree_default_fall', 'tree_oak_fall',
    'rock_largeA', 'rock_largeB', 'rock_largeC', 'rock_tallA',
    'grass', 'grass_large', 'grass_leafs', 'plant_bush', 'flower_redA', 'flower_yellowA', 'flower_purpleA',
    'mushroom_tanGroup', 'log',
]


# boulders are plain stone: Kenney's grassy caps read as holes from above
BOULDER = {'grass': '#c6bfc6', 'dirt': '#a79ea8', 'dirtDark': '#857d8b', '_defaultMat': '#b6aeb8'}


def load(file):
    """Import one kit model as a single object with the game's colours, in world space."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, f'{file}.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = world
        for slot in o.material_slots:
            base = slot.material.name.split('.')[0]
            if file.startswith('rock'):
                slot.material = mat(BOULDER.get(base, '#b6aeb8'), name=f'kit_stone_{base}')
            else:
                slot.material = mat(PALETTE.get(base, '#b6aeb8'), name=f'kit_{base}')
    for o in new:
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o


def stand(o):
    """Centre the model over the origin, feet on the ground, 1 unit tall."""
    pts = [Vector(c) for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    s = 1 / max(hi.z - lo.z, 0.01)
    o.data.transform(Matrix.Scale(s, 4) @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z)))


def refine(o, longest):
    """Cut long edges so there are vertices to hold the baked shading. Flat faces keep their shape."""
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for _ in range(4):
        edges = [e for e in bm.edges if e.calc_length() > longest]
        if not edges:
            break
        bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1)
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
    bm.to_mesh(o.data)
    bm.free()


def bake_occlusion(objects):
    """Ambient occlusion, rendered once into the vertex colours, each model by itself."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 64
    if scene.world is None:
        scene.world = bpy.data.worlds.new('w')
    scene.world.light_settings.distance = 0.5
    for o in objects:
        for other in objects:
            other.hide_render = other is not o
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
            v = 0.45 + 0.55 * values[i] ** 0.8
            values[i] = values[i + 1] = values[i + 2] = v
        layer.data.foreach_set('color', values)
    for o in objects:
        o.hide_render = False


models = []
for name in MODELS:
    o = load(name)
    stand(o)
    o.name = o.data.name = name
    refine(o, 0.3)
    models.append(o)
bake_occlusion(models)

out = os.path.join(ROOT, 'public', 'models', 'kit.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True,
                          export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_active_vertex_color_when_no_material=True)
print('EXPORTED', out, os.path.getsize(out), 'tris', sum(len(p.vertices) - 2 for o in bpy.data.objects
                                                        if o.type == 'MESH' for p in o.data.polygons))
for o in bpy.data.objects:
    if o.type == 'MESH':
        print('MODEL', o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), [round(v, 2) for v in o.dimensions])
