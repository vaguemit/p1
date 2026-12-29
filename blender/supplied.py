"""Turns the 3D files Mit supplied into small web models in public/models/local (git-ignored: not ours to publish).
run.sh supplied.py <house|truck|ring|ranger|tars|ice|corn> <models folder> <small textures folder>"""
import bpy, glob, math, os, sys
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import args, ROOT

WHAT, SRC, TEX = args()[:3]
OUT = os.environ.get("MIT_EXPORT_DIR") or os.path.join(ROOT, "public", "models", "local")
os.makedirs(OUT, exist_ok=True)


def load(pattern):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glob.glob(os.path.join(SRC, pattern, "*_Textured.gltf"))[0])
    obs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in obs:  # flatten: world-space vertices, no parents, no leftovers
        m = o.matrix_world.copy()
        o.parent = None
        o.data = o.data.copy()
        o.data.transform(m)
        o.matrix_world = Matrix()
        o.data.materials.clear()
    for o in [o for o in bpy.context.scene.objects if o.type != "MESH"]:
        bpy.data.objects.remove(o)
    return {o.name: o for o in obs if len(o.data.polygons)}


def mat(name, color=(1, 1, 1), rough=0.6, metal=0.0, tex=None, normal=None, emit=None, alpha=1.0, vcol=False, strength=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if tex:
        n = t.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(os.path.join(TEX, tex + ".png"), check_existing=True)
        t.links.new(n.outputs[0], b.inputs["Base Color"])
    if vcol:
        n = t.nodes.new("ShaderNodeVertexColor")
        n.layer_name = "Color"
        t.links.new(n.outputs[0], b.inputs["Base Color"])
    if normal:
        n = t.nodes.new("ShaderNodeTexImage")
        n.image = bpy.data.images.load(os.path.join(TEX, normal + ".png"), check_existing=True)
        n.image.colorspace_settings.name = "Non-Color"
        k = t.nodes.new("ShaderNodeNormalMap")
        t.links.new(n.outputs[0], k.inputs["Color"])
        t.links.new(k.outputs[0], b.inputs["Normal"])
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    return m


def give(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


def thin(o, target, smooth=35):
    """Weld the split vertices, drop doubled faces, then reduce to about `target` triangles."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    size = max(o.dimensions) or 1
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=size * 1e-5)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=size * 1e-6)
    bm.to_mesh(o.data)
    bm.free()
    if o.data.has_custom_normals:
        with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o], selected_editable_objects=[o]):
            bpy.ops.mesh.customdata_custom_splitnormals_clear()
    n = tris(o)
    if n > target:
        d = o.modifiers.new("d", "DECIMATE")
        d.ratio = target / n
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        o.modifiers.clear()
        o.data = me
    with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o], selected_editable_objects=[o]):
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth))


def join(obs, name):
    a = obs[0]
    if len(obs) > 1:
        with bpy.context.temp_override(object=a, active_object=a, selected_objects=obs, selected_editable_objects=obs):
            bpy.ops.object.join()
    a.name = a.data.name = name
    return a


def move(obs, m):
    for o in obs:
        o.data.transform(m)


def origin(o, at):
    o.data.transform(Matrix.Translation(-Vector(at)))
    o.location = at


def bounds(obs):
    p = [v.co + o.location for o in obs for v in o.data.vertices]
    return Vector(map(min, *p)), Vector(map(max, *p))


def paint(o, f):
    c = o.data.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
    vs = o.data.vertices
    for l in o.data.loops:
        c.data[l.index].color = (*f(vs[l.vertex_index].co), 1)


def out(name, q=80):
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_image_format="WEBP", export_image_quality=q, export_yup=True,
                              export_animations=False, export_extras=False, export_tangents=WHAT in ("house", "tars", "ice"), export_vertex_color="ACTIVE" if WHAT in ("truck",) else "NONE")
    obs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    lo, hi = bounds(obs)
    print("EXPORT", name, round(os.path.getsize(path) / 1e6, 2), "MB | tris", sum(map(tris, obs)), "| min", [round(x, 2) for x in lo], "max", [round(x, 2) for x in hi])


def budget(obs, total, floor=60):
    n = sum(map(tris, obs))
    for o in obs:
        thin(o, max(floor, int(tris(o) * min(1, total / n))))


def house():
    P = load("01- Ranch*")
    g = lambda k: P[f"_gltfNode_{k}"]
    wall = mat("wall", rough=0.85, tex="house_3_c", normal="house_3_n")
    look = {1: mat("deck", rough=0.8, tex="house_9_c"), 2: mat("machine", rough=0.6, metal=0.3, tex="house_0_c"), 3: mat("roof", rough=0.9, tex="house_1_c", normal="house_1_n"),
            5: mat("porch", rough=0.85, tex="house_11_c"), 6: mat("vane", rough=0.7, metal=0.4, tex="house_2_c"), 8: mat("bench", rough=0.8, tex="house_10_c"),
            10: mat("bike", rough=0.6, metal=0.4, tex="house_12_c"), 12: mat("pole", rough=0.9, tex="house_8_c"), 17: mat("frames", rough=0.6, tex="house_7_c"), 18: mat("rails", rough=0.85, tex="house_6_c")}
    same = {4: 3, 9: 8, 11: 10}
    keep = []
    for k in range(19):
        if k in (0, 7):
            continue
        o = g(k)
        give(o, wall if k in (13, 14, 15, 16) else look[same.get(k, k)])
        keep.append(o)
    for k in (0, 7):
        bpy.data.objects.remove(g(k))
    # centimetres to metres, centred on the long side, porch facing the viewer
    move(keep, Matrix.Translation((7.45, 0, 0)) @ Matrix.Scale(0.01, 4))
    budget(keep, 36000)
    groups = {}
    for o in keep:
        groups.setdefault(o.data.materials[0].name, []).append(o)
    for n, l in groups.items():
        join(l, "house_" + n)
    out("house")


def truck():
    P = load("01- 2013*")
    red, dust = Vector((0.23, 0.022, 0.018)), Vector((0.33, 0.235, 0.15))
    M = {"paint": mat("paint", rough=0.42, metal=0.1, vcol=True), "black": mat("black", rough=0.85, vcol=True), "chrome": mat("chrome", (0.5, 0.48, 0.45), 0.32, 0.9),
         "glass": mat("glass", (0.02, 0.03, 0.035), 0.08, 0.0, alpha=0.45), "head": mat("head", (0.8, 0.78, 0.7), 0.2, emit=(1, 0.86, 0.6)), "tail": mat("tail", (0.3, 0.01, 0.01), 0.3, emit=(1, 0.05, 0.02))}
    kind = {"Material2.007": "paint", "Material3.019": "paint", "Material2.001": "chrome", "Material2": "chrome", "Material2.002": "chrome", "Material2.008": "glass",
            "Material3.003": "head", "Material3.005": "head", "Material3.007": "tail"}
    drop = {"Material3", "Material2.006", "Material3.004", "Material3.012", "Material3.024", "Material3.023", "Material2.005"}
    # inches to metres; nose toward -Y, wheels on the ground
    m = Matrix.Rotation(math.radians(-90), 4, "Z") @ Matrix.Scale(0.0254, 4) @ Matrix.Translation((-222, 95.49, 14.257))
    obs = []
    for n, o in P.items():
        if n in drop:
            bpy.data.objects.remove(o)
            continue
        give(o, M[kind.get(n, "black")])
        o["k"] = kind.get(n, "black")
        obs.append(o)
    move(obs, m)
    # the bright trim part also carries a second skin under the roof and tailgate; it would flicker against the paint
    import bmesh
    for n in ("Material2.001", "Material2"):
        b = bmesh.new()
        b.from_mesh(P[n].data)
        bmesh.ops.delete(b, geom=[v for v in b.verts if (v.co.z > 1.72 and abs(v.co.x) < 0.85) or (v.co.y > 2.2 and v.co.z > 0.78)], context="VERTS")
        b.to_mesh(P[n].data)
        b.free()
    # wheels: any loose piece that sits wholly inside a wheel's cylinder
    R, wheels = 0.47, {}
    lo, hi = bounds(obs)
    axles = {"F": None, "R": None}
    tyre = P["Material2.003"]
    ys = sorted(v.co.y for v in tyre.data.vertices)
    axles["F"], axles["R"] = (ys[0] + R * 0.95), (ys[-1] - R * 0.95)
    print("axles", axles)
    parts = []
    for o in obs:
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-5)
        bm.verts.ensure_lookup_table()
        seen, move_to = set(), {}
        for v in bm.verts:
            if v in seen:
                continue
            isl, st = [], [v]
            seen.add(v)
            while st:
                a = st.pop()
                isl.append(a)
                for e in a.link_edges:
                    b = e.other_vert(a)
                    if b not in seen:
                        seen.add(b)
                        st.append(b)
            c = sum((x.co for x in isl), Vector()) / len(isl)
            for fr, y in axles.items():
                if abs(c.x) > 0.5 and all((x.co.y - y) ** 2 + (x.co.z - 0.42) ** 2 < 0.5 ** 2 and abs(x.co.x) > 0.45 for x in isl):
                    for x in isl:
                        move_to[x.index] = "wheel_" + fr + ("L" if c.x > 0 else "R")
        bm.verts.index_update()
        for w in sorted(set(move_to.values())) + [None]:
            b2 = bm.copy()
            b2.verts.ensure_lookup_table()
            bmesh.ops.delete(b2, geom=[v for v in b2.verts if move_to.get(v.index) != w], context="VERTS")
            if len(b2.faces):
                me = bpy.data.meshes.new("x")
                b2.to_mesh(me)
                n = bpy.data.objects.new("x", me)
                bpy.context.scene.collection.objects.link(n)
                n.data.materials.append(M[o["k"]])
                n["k"] = o["k"]
                wheels.setdefault(w or "truck_body", []).append(n)
            b2.free()
        bm.free()
    for o in obs:
        bpy.data.objects.remove(o)
    for w, l in wheels.items():
        budget(l, 34000 if w == "truck_body" else 2600, 40)
        for o in l:
            def f(v, k=o["k"], wheel=w != "truck_body"):
                base = red if k == "paint" else Vector((0.018, 0.018, 0.019)) if k == "black" else Vector((1, 1, 1))
                s = max(0, min(1, (1.15 - v.z) / 0.95)) ** 1.6 * 0.75 + (0.12 if k == "paint" else 0.05)
                s *= 0.75 + 0.5 * abs(math.sin(v.y * 7.1 + v.x * 3.3) * math.sin(v.z * 9.7 + v.y * 2.1))
                return base.lerp(dust, min(0.85, s * (0.7 if wheel else 1)))
            paint(o, f)
        a = join(l, w)
        if w != "truck_body":
            lo, hi = bounds([a])
            origin(a, (lo + hi) / 2)
        print(w, tris(a), [round(x, 2) for x in a.location])
    out("truck")


def ring():
    P = load("01- The.End*")
    g = lambda k: P[f"_gltfNode_{k}"]
    order = [0, 2, 4, 6, 8, 10, 12, 13, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 35, 38, 40, 41, 44]
    t = lambda i, r=0.55, m=0.35: mat(f"m{i}", rough=r, metal=m, tex=f"ring_{i}_c")
    T = {i: t(i) for i in (0, 3, 5, 6, 8, 9, 11, 12, 13, 16, 17)}
    dark, glass = mat("dark", (0.05, 0.05, 0.055), 0.5, 0.7), mat("glass", (0.01, 0.014, 0.02), 0.08, 0.2)
    lamp = mat("lamp", (0.9, 0.9, 0.9), 0.4, emit=(1, 0.95, 0.85))
    use = [T[0], T[0], T[0], lamp, T[3], T[16], T[5], dark, dark, T[13], T[8], dark, glass, T[6], glass, glass, T[6], dark, T[11], T[12], glass, T[17], T[9], T[13]]
    obs = []
    for k, m in zip(order, use):
        give(g(k), m)
        obs.append(g(k))
    move(obs, Matrix.Scale(64 / 262.3, 4))
    budget(obs, 46000)
    groups = {}
    for o in obs:
        groups.setdefault(o.data.materials[0].name, []).append(o)
    root = bpy.data.objects.new("ring", None)
    bpy.context.scene.collection.objects.link(root)
    for n, l in groups.items():
        join(l, "ring_" + n).parent = root
    out("ring")


def ranger():
    P = load("Ranger")
    M = {"hull": mat("hull", rough=0.5, metal=0.15, tex="ranger_0_c"), "wing": mat("wing", rough=0.6, metal=0.2, tex="ranger_%s_c" % WING()), "black": mat("black", (0.025, 0.026, 0.03), 0.55, 0.3),
         "glass": mat("glass", (0.008, 0.01, 0.014), 0.06, 0.2), "white": mat("white", (0.62, 0.62, 0.6), 0.5, 0.1), "gold": mat("gold", (0.36, 0.23, 0.07), 0.38, 0.9),
         "steel": mat("steel", (0.3, 0.3, 0.31), 0.4, 0.9), "engine": mat("engine", (0.05, 0.05, 0.055), 0.4, 0.8)}
    def pick(n):
        if n in ("Ranger_0",): return "hull"
        if n in ("Ranger_4",): return "black"
        if n in ("Ranger_1", "Ranger_2"): return "glass"
        if n.startswith("Leg"): return "gold"
        if n.startswith("Wing"): return "wing"
        if n.startswith("Engine"): return "engine"
        if n.startswith(("Hatch_4", "Panel.R_2", "Panel.L_2")): return "white"
        if n.startswith("Hatch"): return "steel"
        if n.startswith("Cells_1"): return "glass"
        return "black"
    body, legs = [], []
    for n, o in P.items():
        give(o, M[pick(n)])
        (legs if n.startswith("Leg") else body).append(o)
    # nose toward -Y, 12 m long, feet on the ground
    k = 12 / 4.173
    move(body + legs, Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Scale(k, 4) @ Matrix.Translation((0, 0.085, 0.233)))
    budget(body, 24000)
    budget(legs, 3600)
    join(body, "ranger_body")
    join(legs, "ranger_legs")
    out("ranger")


def WING():
    import json
    d = json.load(open(glob.glob(os.path.join(SRC, "Ranger", "*_Textured.gltf"))[0], encoding="utf-8"))
    return next(i for i, m in enumerate(d["materials"]) if m["name"] == "MaterialWing")


def tars():
    P = load("01- TARS*")
    m = mat("slab", rough=0.45, metal=0.6, tex="tars_0_c", normal="tars_0_n")
    obs = sorted(P.values(), key=lambda o: sum(v.co.x for v in o.data.vertices) / len(o.data.vertices))
    k = 1.6 / 13.4
    move(obs, Matrix.Scale(k, 4) @ Matrix.Translation((-1, 0, 6.704)))
    for i, o in enumerate(obs):
        give(o, m)
        thin(o, 400, 30)
        o.name = f"slab_{i}"
        lo, hi = bounds([o])
        origin(o, ((lo.x + hi.x) / 2, 0, 1.12))  # they swing from shoulder height
    out("tars")


def ice():
    P = load("Ice*")
    keep = {"Hills_0": ("ice_near", 8192), "Hills2Top_0": ("ice_mid", 14000), "Hills2dub_0": ("ice_far", 14000)}
    m = mat("ice", rough=0.7, tex="ice_%d_c" % 1, normal="ice_%d_n" % 1)
    obs = []
    for n, o in list(P.items()):
        if n not in keep:
            bpy.data.objects.remove(o)
            continue
        give(o, m)
        o.name = keep[n][0]
        o["t"] = keep[n][1]
        obs.append(o)
    k = 12 / 3.99
    move(obs, Matrix.Rotation(math.radians(-90), 4, "X") @ Matrix.Scale(k, 4))
    for o in obs:
        n0 = tris(o)
        thin(o, o["t"], 180)
        print("ice_thin", o.name, n0, len(o.data.vertices), tris(o))
        print(o.name, [round(x, 1) for x in bounds([o])[0]], [round(x, 1) for x in bounds([o])[1]])
    out("ice")


def corn():
    P = load("01- Maize*")
    obs = list(P.values())
    move(obs, Matrix.Scale(2.2 / 303.5, 4))
    m = mat("corn")
    for o in obs:
        give(o, m)
        n = tris(o)
        thin(o, 16 if n == 54 else 4 if n == 23 else 14 if n < 190 else 4, 60)
        if n >= 190:  # roots, under the soil
            bpy.data.objects.remove(o)
    obs = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    join(obs, "corn")
    out("corn")


globals()[WHAT]()
