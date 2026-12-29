"""Lighter copies of the supplied maize plant, so the whole field is grown from the same model.
run.sh corn_lods.py  - reads public/models/local/corn.glb, writes corn-mid.glb and corn-far.glb beside it."""
import bpy, os, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import ROOT

DIR = os.path.join(ROOT, "public", "models", "local")


def tris(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)


def pick(obs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]


def lod(name, low, leaf, stem):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(DIR, "corn.glb"))
    o = next(x for x in bpy.context.scene.objects if x.type == "MESH")
    pick([o])
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.0004)
    bpy.ops.mesh.separate(type="LOOSE")
    bpy.ops.object.mode_set(mode="OBJECT")
    parts = [x for x in bpy.context.scene.objects if x.type == "MESH"]
    keep = []
    for x in parts:
        c = [x.matrix_world @ v.co for v in x.data.vertices]
        z0, z1 = min(v.z for v in c), max(v.z for v in c)
        wide = max(max(abs(v.x), abs(v.y)) for v in c)
        n = tris(x)
        print("PART", x.name, n, round(z0, 2), round(z1, 2), round(wide, 2))
        if z1 < low or n < 1:
            bpy.data.objects.remove(x)
            continue
        want = leaf if wide > 0.08 else stem
        if n > want:
            m = x.modifiers.new("d", "DECIMATE")
            m.ratio = want / n
            pick([x])
            bpy.ops.object.modifier_apply(modifier="d")
        keep.append(x)
    pick(keep)
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    for p in o.data.polygons:
        p.use_smooth = True
    print("LOD", name, "parts", len(keep), "tris", tris(o))
    bpy.ops.export_scene.gltf(filepath=os.path.join(DIR, name + ".glb"), export_format="GLB", export_yup=True, export_animations=False)


lod("corn-mid", 0.75, 8, 6)
lod("corn-far", 1.25, 4, 3)
