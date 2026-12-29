"""Simulated effects, baked to files small enough for a phone.
run.sh effects.py smoke|shatter|cloth
smoke    Mantaflow fire and smoke -> flipbook (R light, G cover, B flame), 8 x 8 frames
shatter  Voronoi-cut ice sheet dropped as rigid bodies -> piece meshes + one transform per piece and frame
cloth    pinned sheet in turbulent wind -> looping vertex animation"""
import bpy, bmesh, sys, os, math, random, tempfile
import numpy as np
from mathutils import Vector
OUT = os.path.abspath("public/models/fx"); os.makedirs(OUT, exist_ok=True)
S = bpy.context.scene
what = sys.argv[sys.argv.index("--") + 1]
for o in list(bpy.data.objects): bpy.data.objects.remove(o)

def active(o):
    bpy.ops.object.select_all(action="DESELECT"); o.select_set(True); bpy.context.view_layer.objects.active = o

def smoke():
    N, F, CELL = 72, 64, 128
    bpy.ops.mesh.primitive_cube_add(size=4, location=(0, 0, 2)); dom = bpy.context.object
    m = dom.modifiers.new("fluid", "FLUID"); m.fluid_type = "DOMAIN"; d = m.domain_settings
    d.domain_type = "GAS"; d.resolution_max = N; d.use_adaptive_domain = False
    d.cache_directory = tempfile.mkdtemp(); d.cache_type = "REPLAY"; d.cache_frame_start = 1; d.cache_frame_end = F + 12
    d.vorticity = .35; d.alpha = .6; d.beta = 1.6; d.burning_rate = .9; d.flame_smoke = 1.4; d.flame_vorticity = .7; d.use_dissolve_smoke = True; d.dissolve_speed = 70
    bpy.ops.mesh.primitive_ico_sphere_add(radius=.42, subdivisions=3, location=(0, 0, .75)); src = bpy.context.object
    f = src.modifiers.new("fluid", "FLUID"); f.fluid_type = "FLOW"; fl = f.flow_settings
    fl.flow_type = "BOTH"; fl.flow_behavior = "INFLOW"; fl.fuel_amount = 1.3; fl.temperature = 2; fl.use_initial_velocity = True; fl.velocity_coord = (.1, 0, 1.4)
    fl.surface_distance = .3
    for fr, on in ((1, True), (17, True), (18, False)):
        fl.use_inflow = on; fl.keyframe_insert("use_inflow", frame=fr)
    bpy.ops.object.effector_add(type="TURBULENCE", location=(0, 0, 2)); t = bpy.context.object.field; t.strength = 5; t.size = .7; t.flow = 1
    S.frame_start, S.frame_end = 1, F + 12
    sheet = np.zeros((CELL * 8, CELL * 8, 4), np.float32); sheet[..., 3] = 1; k = 0; peak = 0
    for fr in range(1, F + 12):
        S.frame_set(fr)
        e = dom.evaluated_get(bpy.context.evaluated_depsgraph_get()).modifiers["fluid"].domain_settings
        n = tuple(e.domain_resolution)
        if fr < 9 or k >= F: continue
        D = np.array(e.density_grid[:], np.float32); B = np.array(e.flame_grid[:], np.float32)
        if D.size != n[0] * n[1] * n[2]: print("grid", D.size, n); k += 1; continue
        D = D.reshape(n[2], n[1], n[0]); B = B.reshape(D.shape) if B.size == D.size else D * 0; peak = max(peak, D.max())
        # light from above and to the right: how much smoke stands between each cell and the sun
        shade = np.zeros_like(D); run = np.zeros(D.shape[1:], np.float32)
        for z in range(n[2] - 1, -1, -1):
            run = np.roll(run, -1, 1); run[:, -1] = 0; shade[z] = run; run = run * .985 + D[z]
        lit = np.exp(-shade * .30); T = np.ones((n[2], n[0]), np.float32); L = T * 0; H = T * 0
        for y in range(n[1]):
            a = 1 - np.exp(-D[:, y] * .55); L += T * a * lit[:, y]; H += T * B[:, y]; T *= 1 - a
        cover = 1 - T; im = np.stack([L / np.maximum(cover, 1e-4), cover, 1 - np.exp(-H * .5)], -1)
        # centre on the cloud, so each frame fills its tile
        w = cover.sum() + 1e-6; zz, xx = np.mgrid[0:n[2], 0:n[0]]; cz, cx = (cover * zz).sum() / w, (cover * xx).sum() / w
        half = max(10., 2.5 * math.sqrt((cover * ((zz - cz) ** 2 + (xx - cx) ** 2)).sum() / w / 2)) ; g = (np.arange(CELL) + .5) / CELL * 2 - 1
        Z, X = np.meshgrid(cz + g * half, cx + g * half, indexing="ij"); z0, x0 = np.floor(Z).astype(int), np.floor(X).astype(int); fz, fx = (Z - z0)[..., None], (X - x0)[..., None]
        def at(z, x):
            ok = (z >= 0) & (z < n[2]) & (x >= 0) & (x < n[0]); return im[np.clip(z, 0, n[2] - 1), np.clip(x, 0, n[0] - 1)] * ok[..., None]
        tile = (at(z0, x0) * (1 - fx) + at(z0, x0 + 1) * fx) * (1 - fz) + (at(z0 + 1, x0) * (1 - fx) + at(z0 + 1, x0 + 1) * fx) * fz
        rr = np.sqrt(g[:, None] ** 2 + g[None] ** 2); tile[..., 1] *= np.clip((1 - rr) / .22, 0, 1); tile[..., 2] *= np.clip((1 - rr) / .22, 0, 1)
        row, col = 7 - k // 8, k % 8; sheet[row * CELL:(row + 1) * CELL, col * CELL:(col + 1) * CELL, :3] = tile; k += 1
    print("frames", k, "peak density", peak)
    im = bpy.data.images.new("smoke", CELL * 8, CELL * 8); im.colorspace_settings.name = "Non-Color"; im.pixels.foreach_set(np.clip(sheet, 0, 1).ravel())
    im.file_format = "WEBP"; im.filepath_raw = f"{OUT}/smoke.webp"; im.save(quality=90)
    im.file_format = "PNG"; im.filepath_raw = os.path.abspath("blender/renders/smoke.png"); im.save()

def shatter():
    F = 48; R = random.Random(11); W = 1.0; TH = .13; seeds = []
    for i in range(34):
        a, r = R.random() * 6.283, W * math.sqrt(R.random()) * (.35 + .65 * R.random()); seeds.append(Vector((math.cos(a) * r, math.sin(a) * r, (R.random() - .5) * TH * .5)))
    pieces = []
    for i, s in enumerate(seeds):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(W * 2.1, W * 2.1, TH), verts=bm.verts)
        for j, o in enumerate(seeds):
            if i == j: continue
            n = o - s; geo = bm.verts[:] + bm.edges[:] + bm.faces[:]
            cut = bmesh.ops.bisect_plane(bm, geom=geo, plane_co=(s + o) / 2, plane_no=n, clear_outer=True); e = [x for x in cut["geom_cut"] if isinstance(x, bmesh.types.BMEdge)]
            if e: bmesh.ops.holes_fill(bm, edges=bm.edges)
        if not bm.verts: continue
        # rounded outline, not a square
        for v in bm.verts:
            l = math.hypot(v.co.x, v.co.y)
            if l > W: v.co.x *= W / l; v.co.y *= W / l
        me = bpy.data.meshes.new("p"); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new(f"p{i}", me); S.collection.objects.link(ob)
        active(ob); bpy.ops.object.origin_set(type="ORIGIN_CENTER_OF_VOLUME"); ob.location.z += TH; pieces.append(ob)
    bpy.ops.rigidbody.world_add(); S.rigidbody_world.point_cache.frame_end = F + 2; S.rigidbody_world.substeps_per_frame = 20
    bpy.ops.mesh.primitive_plane_add(size=40); fl = bpy.context.object; bpy.ops.rigidbody.object_add(type="PASSIVE"); fl.rigid_body.friction = .4; fl.rigid_body.restitution = .15
    # the foot comes down hard and drives the sheet apart
    bpy.ops.mesh.primitive_cone_add(radius1=.5, radius2=.16, depth=.4, location=(0, 0, .75)); foot = bpy.context.object; foot.rotation_euler.x = math.pi
    bpy.ops.rigidbody.object_add(type="ACTIVE"); foot.rigid_body.kinematic = True
    for fr, z in ((1, .55), (5, .20), (8, .16)): foot.location.z = z; foot.keyframe_insert("location", frame=fr)
    for ob in pieces:
        active(ob); bpy.ops.rigidbody.object_add(type="ACTIVE"); b = ob.rigid_body; b.mass = .4; b.friction = .45; b.restitution = .12; b.linear_damping = .12; b.angular_damping = .2; b.collision_shape = "CONVEX_HULL"; b.collision_margin = .002
    bpy.ops.object.effector_add(type="FORCE", location=(0, 0, -.9)); ff = bpy.context.object.field; ff.strength = 0; ff.use_max_distance = True; ff.distance_max = 2.2
    for fr, v in ((3, 0), (4, 62), (7, 62), (8, 0)): ff.strength = v; ff.keyframe_insert("strength", frame=fr)
    S.frame_start, S.frame_end = 1, F + 1; move = np.zeros((F, len(pieces), 8), np.float32); last = [None] * len(pieces)
    for k in range(F):
        S.frame_set(k + 1); dg = bpy.context.evaluated_depsgraph_get()
        for i, ob in enumerate(pieces):
            M = ob.evaluated_get(dg).matrix_world; q = M.to_quaternion(); p = M.translation
            if last[i] and last[i].dot(q) < 0: q.negate()
            last[i] = q.copy(); move[k, i] = (p.x, p.z, -p.y, 0, q.x, q.z, -q.y, q.w)
    P, Nn, I = [], [], []
    for i, ob in enumerate(pieces):
        me = ob.data; me.calc_loop_triangles()
        for t in me.loop_triangles:
            n = t.normal
            for v in t.vertices: c = me.vertices[v].co; P += [c.x, c.z, -c.y]; Nn += [n.x, n.z, -n.y]; I.append(i)
    with open(f"{OUT}/shatter.bin", "wb") as f:
        np.array([len(pieces), F, len(I), 0], np.uint32).tofile(f); np.array(P, np.float32).tofile(f); np.array(Nn, np.float32).tofile(f); np.array(I, np.float32).tofile(f); move.tofile(f)
    print("pieces", len(pieces), "tris", len(I) // 3, "highest", move[..., 1].max(), "spread", np.sort(np.hypot(move[-1, :, 0], move[-1, :, 2]))[-6:].round(2))

def cloth():
    NX, NY, F, X = 20, 14, 64, 16; bpy.ops.mesh.primitive_grid_add(x_subdivisions=NX - 1, y_subdivisions=NY - 1, size=1); o = bpy.context.object
    co = sorted(range(len(o.data.vertices)), key=lambda i: (round(o.data.vertices[i].co.y, 4), round(o.data.vertices[i].co.x, 4)))
    pin = o.vertex_groups.new(name="pin")
    for r, i in enumerate(co):
        v = o.data.vertices[i]; ix, iy = r % NX, r // NX
        if iy == NY - 1 and ix % 6 == 0 or iy == NY - 1 and ix == NX - 1: pin.add([i], 1, "REPLACE")
        v.co = Vector(((ix / (NX - 1) - .5) * 1.5, .02 * math.sin(ix), iy / (NY - 1) - 1))
    c = o.modifiers.new("cloth", "CLOTH"); st = c.settings; st.quality = 10; st.mass = .22; st.air_damping = .8; st.vertex_group_mass = "pin"; st.tension_stiffness = 18; st.bending_stiffness = .12
    c.collision_settings.use_collision = False; c.point_cache.frame_end = 220
    bpy.ops.object.effector_add(type="WIND", location=(0, -4, -.4), rotation=(-math.pi / 2 - .15, 0, 0)); w = bpy.context.object.field; w.noise = 3
    for fr in range(1, 221, 9): w.strength = 150 + 130 * math.sin(fr * .21) + 70 * math.sin(fr * .47 + 1); w.keyframe_insert("strength", frame=fr)
    bpy.ops.object.effector_add(type="TURBULENCE", location=(.3, 0, 0)); t = bpy.context.object.field; t.strength = 260; t.size = .45; t.flow = .4
    for fr in (1, 220): bpy.context.object.location.x = .3 + fr * .03; bpy.context.object.location.z = fr * .012; bpy.context.object.keyframe_insert("location", frame=fr)
    A = []
    for fr in range(1, 200):
        S.frame_set(fr)
        if fr <= 199 - F - X: continue
        me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); A.append([[me.vertices[i].co.x, me.vertices[i].co.z, -me.vertices[i].co.y] for i in co])
    A = np.array(A, np.float32); L = A[:F].copy()
    for k in range(X): a = (k + .5) / X; L[k] = A[k] * a + A[F + k] * (1 - a)
    with open(f"{OUT}/cloth.bin", "wb") as f: np.array([NX, NY, F, 0], np.uint32).tofile(f); np.concatenate([L, np.ones((*L.shape[:2], 1), np.float32)], -1).astype(np.float16).tofile(f)
    print("cloth", L.shape, "range", L.min((0, 1)), L.max((0, 1)), "motion", np.abs(np.diff(L, axis=0)).max())

{"smoke": smoke, "shatter": shatter, "cloth": cloth}[what]()
