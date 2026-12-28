"""Exports public/models/trees.glb: the island's trees, one mesh each, standing on the origin and 1 unit tall.

The shapes come from Kenney's Nature Kit (CC0). Their colours are dropped, the game makes them white, and
ambient occlusion is baked into the vertex colours so their form still reads.

    blender --background --factory-startup --python blender/build_trees.py
"""
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
KIT = os.path.join(HERE, 'kit')
OUT = os.path.join(os.path.dirname(HERE), 'public', 'models', 'trees.glb')
TREES = ['tree_default', 'tree_oak', 'tree_detailed', 'tree_fat', 'tree_thin']


def load(name):
    """One kit model as a single plain object."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, f'{name}.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        world = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = world
        o.data.materials.clear()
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
    o.name = o.data.name = name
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


bpy.ops.wm.read_factory_settings(use_empty=True)
trees = []
for name in TREES:
    tree = load(name)
    stand(tree)
    refine(tree, 0.3)
    trees.append(tree)
bake_occlusion(trees)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=True,
                          export_materials='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=True,
                          export_active_vertex_color_when_no_material=True)
print('EXPORTED', os.path.getsize(OUT), [(o.name, sum(len(p.vertices) - 2 for p in o.data.polygons)) for o in trees])
