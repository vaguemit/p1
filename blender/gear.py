"""Takes the landing gear of the supplied Ranger apart at its own pins, so that it can fold.
blender -b --factory-startup --python blender/gear.py -- <the Ranger's .gltf> <out.glb>
Nothing is remodelled: every strut, knuckle, piston and foot is the supplied mesh, given its own origin.
Added: the bay doors and the dark opening behind them, pressed out of the shape of the supplied belly."""
import bpy, math, sys
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

SRC, DST = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)

# The same placing as supplied.py: nose toward -Y, 12 m long, feet on the ground.
K = 12 / 4.173
PLACE = Matrix.Rotation(math.pi, 4, "Z") @ Matrix.Scale(K, 4) @ Matrix.Translation((0, 0.085, 0.233))

# Lower corner of each loose piece of the right-hand legs, and the moving part it belongs to.
A = {(1.011, .103, -.192): "foot", (.984, -.019, -.157): "shank", (.977, .069, -.233): "foot", (.853, -.483, -.137): "strut", (1.025, .104, -.19): "foot",
     (1.012, .109, -.153): "shank", (.98, -.027, -.136): "shank", (.864, -.485, -.135): "strut", (1.019, .105, -.198): "foot", (.994, .08, -.203): "foot"}
B = {(.529, -1.97, -.189): "shin", (.535, -1.93, -.129): "shank", (.522, -1.887, -.066): "strut", (.542, -1.87, -.193): "foot", (.545, -1.983, -.187): "foot",
     (.534, -1.819, -.039): "shank", (.545, -1.847, -.183): "rod", (.529, -1.924, -.124): "shin", (.541, -1.843, -.15): "barrel", (.539, -1.847, -.188): "foot",
     (.538, -1.98, -.194): "foot", (.5, -2.05, -.227): "foot", (.505, -2.04, -.197): "foot"}
# Where each part turns.
PIN = {"a": {"strut": (.862, -.475, .09), "shank": (1.037, .131, -.135), "foot": (1.037, .131, -.135)},
       "b": {"strut": (.55, -1.655, .16), "shank": (.55, -1.907, -.106), "shin": (.55, -1.907, -.106), "foot": (.55, -1.942, -.1815), "barrel": (.55, -1.808, -.028), "rod": (.55, -1.842, -.182)}}

gold = bpy.data.materials.new("gold")
black = bpy.data.materials.new("black")
bay = bpy.data.materials.new("bay")
for m, c, r, k in ((gold, (.36, .23, .07), .38, .9), (black, (.025, .026, .03), .55, .3), (bay, (0, 0, 0), 1, 0)):
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value = (*c, 1), r, k
    m.use_backface_culling = m is not bay

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
V, F = [], []
for o in meshes:
    if o.name.startswith(("Leg", "Latt")):
        continue
    n = len(V)
    V += [o.matrix_world @ v.co for v in o.data.vertices]
    F += [[n + i for i in p.vertices] for p in o.data.polygons]
hull = BVHTree.FromPolygons(V, F)
made = []


def keep(name, verts, faces, pin, material, smooth):
    """World-space points of the source model become a part of the finished one, turning about pin."""
    at = PLACE @ Vector(pin)
    me = bpy.data.meshes.new(name)
    me.from_pydata([(PLACE @ Vector(v)) - at for v in verts], [], faces)
    me.materials.append(material)
    me.update()
    o = bpy.data.objects.new(name, me)
    o.location = at
    bpy.context.scene.collection.objects.link(o)
    if smooth:
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(35))
    made.append(o)


def islands(o):
    """Loose pieces after welding the split corners."""
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    left = set(bm.verts)
    while left:
        seed = left.pop()
        group, stack = {seed}, [seed]
        while stack:
            for e in stack.pop().link_edges:
                for v in e.verts:
                    if v in left:
                        left.discard(v)
                        group.add(v)
                        stack.append(v)
        vs = list(group)
        ix = {v: i for i, v in enumerate(vs)}
        faces = [[ix[v] for v in f.verts] for f in bm.faces if f.verts[0] in ix]
        yield [o.matrix_world @ v.co for v in vs], faces
    bm.free()


for kind, table in (("a", A), ("b", B)):
    for side, sign in ((0, 1), (1, -1)):
        parts = {}
        for o in meshes:
            if not o.name.startswith("Leg%s.%s" % (kind.upper(), "R" if sign > 0 else "L")):
                continue
            for vs, fs in islands(o):
                low = (min(v.x * sign for v in vs), min(v.y for v in vs), min(v.z for v in vs))
                best = min(table, key=lambda c: sum((c[i] - low[i]) ** 2 for i in range(3)))
                if sum((best[i] - low[i]) ** 2 for i in range(3)) > 1e-4:
                    print("N UNKNOWN PIECE", kind, side, low)
                P = parts.setdefault(table[best], ([], []))
                n = len(P[0])
                P[0].extend(vs)
                P[1].extend([[n + i for i in f] for f in fs])
        for part, (vs, fs) in parts.items():
            x, y, z = PIN[kind][part]
            keep("%s%d_%s" % (kind, side, part), vs, fs, (x * sign, y, z), gold, True)


def belly(x, y):
    h = hull.ray_cast(Vector((x, y, -3)), Vector((0, 0, 1)))
    return h[0].z if h[0] else None


def panel(name, corners, hinge, sign, n=(4, 14)):
    """A door the shape of the belly over it. corners: hinge edge first, then the free edge. Also the dark opening above it."""
    (a, b, c, d) = [Vector((x * sign, y)) for x, y in corners]
    grid, last = [], None
    for i in range(n[0] + 1):
        for j in range(n[1] + 1):
            u, v = i / n[0], j / n[1]
            q = a.lerp(b, v).lerp(d.lerp(c, v), u)
            z = belly(q.x, q.y)
            if z is None:
                z = last
                print("N off the belly", name, [round(t, 3) for t in q])
            last = z
            grid.append((q.x, q.y, z))
    w = n[1] + 1
    quads = [[i * w + j, i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j] for i in range(n[0]) for j in range(n[1])]
    if sign > 0:
        quads = [q[::-1] for q in quads]
    normal = (Vector(grid[quads[0][1]]) - Vector(grid[quads[0][0]])).cross(Vector(grid[quads[0][2]]) - Vector(grid[quads[0][0]]))
    if normal.z > 0:
        quads = [q[::-1] for q in quads]
    m = len(grid)
    outer, inner = [(x, y, z - .0045) for x, y, z in grid], [(x, y, z - .0012) for x, y, z in grid]
    rim = [j for j in range(w)] + [i * w + w - 1 for i in range(1, n[0] + 1)] + [n[0] * w + j for j in range(w - 2, -1, -1)] + [i * w for i in range(n[0] - 1, 0, -1)]
    edge = [[rim[k], rim[(k + 1) % len(rim)], m + rim[(k + 1) % len(rim)], m + rim[k]] for k in range(len(rim))]
    pin = Vector(((a.x + b.x) / 2, (a.y + b.y) / 2, (grid[0][2] + grid[n[1]][2]) / 2 - .003))
    keep(name + "door", outer + inner, quads + [[m + i for i in q[::-1]] for q in quads] + edge + [e[::-1] for e in edge], pin, black, False)
    keep(name + "bay", [(x, y, z - .0004) for x, y, z in grid], quads, pin, bay, False)


for side, sign in ((0, 1), (1, -1)):
    panel("a%d_long" % side, [(.775, -.432), (.535, .045), (.625, .075), (.862, -.40)], None, sign)
    panel("a%d_foot" % side, [(.512, .035), (.512, .385), (.652, .385), (.652, .035)], None, sign)
    panel("b%d_in" % side, [(.490, -1.775), (.490, -1.205), (.55, -1.205), (.55, -1.775)], None, sign, (2, 14))
    panel("b%d_out" % side, [(.608, -1.775), (.608, -1.205), (.55, -1.205), (.55, -1.775)], None, sign, (2, 14))

for o in list(bpy.context.scene.objects):
    if o not in made:
        bpy.data.objects.remove(o)
for o in made:
    print("N", o.name, len(o.data.polygons), [round(t, 3) for t in o.location])
bpy.ops.export_scene.gltf(filepath=DST, export_format="GLB", export_yup=True, export_animations=False, export_texcoords=False)
