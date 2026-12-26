"""Small helpers shared by the Blender build scripts."""
import math
import bpy
import bmesh
from mathutils import Vector

_cache = {}


def linear(c):
    return ((c / 12.92) if c <= 0.04045 else (((c + 0.055) / 1.055) ** 2.4))


def rgb(hex_color):
    h = hex_color.lstrip('#')
    return tuple(linear(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4))


def mat(hex_color, rough=0.85, emit=0.0, metal=0.0, name=None):
    key = name or f'{hex_color}_{rough}_{emit}_{metal}'
    if key in _cache:
        return _cache[key]
    m = bpy.data.materials.new(key)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*rgb(hex_color), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*rgb(hex_color), 1)
        b.inputs['Emission Strength'].default_value = emit
    _cache[key] = m
    return m


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _cache.clear()


def obj(name, mesh, material, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), bevel=0.0):
    o = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(o)
    o.location, o.rotation_euler, o.scale = loc, rot, scale
    if material:
        o.data.materials.append(material)
    if bevel:
        m = o.modifiers.new('bevel', 'BEVEL')
        m.width, m.segments = bevel, 2
        m.limit_method = 'ANGLE'
    return o


def _mesh(build):
    me = bpy.data.meshes.new('m')
    bm = bmesh.new()
    build(bm)
    bm.to_mesh(me)
    bm.free()
    return me


def box(name, size, material, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.02):
    def build(bm):
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    return obj(name, _mesh(build), material, loc, rot, bevel=bevel)


def cyl(name, r1, r2, h, material, loc=(0, 0, 0), rot=(0, 0, 0), seg=20, bevel=0.01, smooth=False):
    def build(bm):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=h)
        for f in bm.faces:
            f.smooth = smooth and len(f.verts) == 4
    return obj(name, _mesh(build), material, loc, rot, bevel=bevel)


def sphere(name, r, material, loc=(0, 0, 0), scale=(1, 1, 1), sub=3, smooth=True):
    def build(bm):
        bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
        for f in bm.faces:
            f.smooth = smooth
    return obj(name, _mesh(build), material, loc, scale=scale)


def torus(name, major, minor, material, loc=(0, 0, 0), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=major, minor_radius=minor, location=loc, rotation=rot,
                                     major_segments=36, minor_segments=10)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def poly(name, points, depth, material, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.012):
    """Extrude a 2D outline (drawn in XZ, facing -Y) into a slab."""
    def build(bm):
        front = [bm.verts.new((x, -depth / 2, z)) for x, z in points]
        face = bm.faces.new(front)
        res = bmesh.ops.extrude_face_region(bm, geom=[face])
        verts = [v for v in res['geom'] if isinstance(v, bmesh.types.BMVert)]
        bmesh.ops.translate(bm, vec=(0, depth, 0), verts=verts)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return obj(name, _mesh(build), material, loc, rot, bevel=bevel)


def rhombus(name, w, h, depth, material, loc=(0, 0, 0), rot=(0, 0, 0)):
    return poly(name, [(0, h / 2), (-w / 2, 0), (0, -h / 2), (w / 2, 0)], depth, material, loc, rot)


def gem(name, r, h, material, loc=(0, 0, 0)):
    def build(bm):
        ring = [bm.verts.new((r * math.cos(a), r * math.sin(a), 0)) for a in (i * math.pi / 2 for i in range(4))]
        top, bottom = bm.verts.new((0, 0, h)), bm.verts.new((0, 0, -h))
        for i in range(4):
            a, b = ring[i], ring[(i + 1) % 4]
            bm.faces.new((a, b, top))
            bm.faces.new((b, a, bottom))
    return obj(name, _mesh(build), material, loc)
