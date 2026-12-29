# blender/look.py  - import one downloaded glTF, print its facts and render four views
import bpy, sys, math, os
from mathutils import Vector
src, out = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene; ms = [o for o in sc.objects if o.type == "MESH"]
pts = [o.matrix_world @ Vector(c) for o in ms for c in o.bound_box]
lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
tris = sum(len(p.vertices) - 2 for o in ms for p in o.data.polygons)
print("FACT", os.path.basename(os.path.dirname(src)), "| meshes", len(ms), "| tris", tris, "| size", [round(x, 2) for x in hi - lo], "| materials", len(bpy.data.materials), "| actions", len(bpy.data.actions), "| images", len(bpy.data.images), "max", max([max(i.size) for i in bpy.data.images] or [0]))
for o in sorted(ms, key=lambda o: -len(o.data.polygons))[:14]: print("PART", o.name[:40], len(o.data.polygons), [round(x, 2) for x in o.dimensions], [m.name[:24] for m in o.data.materials if m])
c = (lo + hi) / 2; r = (hi - lo).length / 2
w = bpy.data.worlds.new("w"); sc.world = w; w.use_nodes = True; w.node_tree.nodes["Background"].inputs[0].default_value = (.35, .4, .5, 1); w.node_tree.nodes["Background"].inputs[1].default_value = .7
s = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN")); s.data.energy = 4; s.rotation_euler = (.8, .2, .9); sc.collection.objects.link(s)
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(cam); sc.camera = cam; cam.data.clip_end = r * 20; cam.data.clip_start = r / 500; cam.data.lens = 50
sc.render.engine = "BLENDER_EEVEE"; sc.eevee.taa_render_samples = 16; sc.render.resolution_x, sc.render.resolution_y = 640, 480; sc.view_settings.view_transform = "AgX"
for i, (a, e) in enumerate(((35, 15), (125, 15), (215, 25), (305, 5))):
    a, e = math.radians(a), math.radians(e); d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
    cam.location = c + d * r * 2.7; cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = f"{out}_{i}.png"; bpy.ops.render.render(write_still=True)
