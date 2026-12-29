"""Shared Blender 5 helpers: rigid-part modelling, worn-paint materials, atlas baking, GLB export."""
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Vector, Matrix, Euler

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS = os.path.join(ROOT, "public", "models")
RENDERS = os.path.join(ROOT, "blender", "renders")
os.makedirs(MODELS, exist_ok=True)
os.makedirs(RENDERS, exist_ok=True)


def args():
    return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def reset(seed=7):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(seed)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("CUDA", "OPTIX"):  # OptiX spends minutes compiling bevel and AO kernels
        try:
            prefs.compute_device_type = kind
            prefs.get_devices()
            if any(d.type == kind for d in prefs.devices):
                for d in prefs.devices:
                    d.use = d.type == kind
                s.cycles.device = "GPU"
                break
        except TypeError:
            pass
    s.cycles.use_denoising = True
    s.view_settings.view_transform = "AgX"
    return s


# ---------- geometry ----------
class Part:
    """A bmesh being assembled. Every face carries a random `tone` and a material slot."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.tone = self.bm.loops.layers.float_color.new("tone")
        self.mats = []

    def slot(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def paint(self, faces, mat, tone=None, smooth=False):
        i = self.slot(mat)
        t = random.random() if tone is None else tone
        for f in faces:
            f.material_index = i
            f.smooth = smooth
            for l in f.loops:
                l[self.tone] = (t, t, t, 1)

    def _add(self, op, mat, M, tone, smooth, **kw):
        before = set(self.bm.faces)
        r = op(self.bm, matrix=M, **kw)
        faces = [f for f in self.bm.faces if f not in before]
        self.paint(faces, mat, tone, smooth)
        return r["verts"], faces

    def box(self, size, loc, mat, rot=(0, 0, 0), bevel=0.0, seg=1, tone=None, taper=None):
        M = Matrix.Translation(loc) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*size, 1))
        verts, faces = self._add(bmesh.ops.create_cube, mat, Matrix.Identity(4), tone, False, size=1.0)
        if taper:
            for v in verts:
                if v.co.z > 0:
                    v.co.x *= taper[0]
                    v.co.y *= taper[1]
        for v in verts:
            v.co = M @ v.co
        if bevel:
            t = faces[0].loops[0][self.tone][0]
            keep = set(self.bm.faces) - set(faces)
            bmesh.ops.bevel(self.bm, geom=list({e for f in faces for e in f.edges}), offset=bevel,
                            segments=seg, profile=0.6, affect="EDGES", clamp_overlap=True)
            self.paint([f for f in self.bm.faces if f not in keep], mat, t, seg > 1)
        return self

    def cyl(self, r, depth, loc, mat, rot=(0, 0, 0), n=20, r2=None, caps=True, tone=None, bevel=0.0):
        M = Matrix.Translation(loc) @ Euler(rot).to_matrix().to_4x4()
        verts, faces = self._add(bmesh.ops.create_cone, mat, M, tone, False, cap_ends=caps, segments=n,
                                 radius1=r, radius2=r if r2 is None else r2, depth=depth)
        for f in faces:
            f.smooth = len(f.verts) == 4
        if bevel and caps:
            t = faces[0].loops[0][self.tone][0]
            rim = list({e for f in faces if len(f.verts) > 4 for e in f.edges})
            keep = set(self.bm.faces) - set(faces)
            bmesh.ops.bevel(self.bm, geom=rim, offset=bevel, segments=1, affect="EDGES", clamp_overlap=True)
            new = [f for f in self.bm.faces if f not in keep]
            self.paint(new, mat, t)
            for f in new:
                f.smooth = len(f.verts) == 4
        return self

    def tube(self, pts, r, mat, n=8, tone=None):
        """Round tube through points, with parallel-transported rings so it never twists."""
        pts = [Vector(p) for p in pts]
        rings, up = [], None
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            if up is None:
                up = d.orthogonal().normalized()
            up = (up - d * up.dot(d)).normalized()
            side = d.cross(up)
            rings.append([self.bm.verts.new(p + r * (math.cos(a) * up + math.sin(a) * side))
                          for a in (2 * math.pi * k / n for k in range(n))])
        faces = []
        for a, b in zip(rings, rings[1:]):
            for k in range(n):
                faces.append(self.bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k])))
        ends = [self.bm.faces.new(rings[0][::-1]), self.bm.faces.new(rings[-1])]
        self.paint(faces, mat, tone, True)
        self.paint(ends, mat, tone, False)
        return self

    def lathe(self, prof, loc, mat, rot=(0, 0, 0), n=28, tone=None, smooth=True):
        """Revolve (radius, z) points about local Z."""
        M = Matrix.Translation(loc) @ Euler(rot).to_matrix().to_4x4()
        rings = []
        for r, z in prof:
            if r < 1e-5:
                rings.append([self.bm.verts.new(M @ Vector((0, 0, z)))])
            else:
                rings.append([self.bm.verts.new(M @ Vector((r * math.cos(a), r * math.sin(a), z)))
                              for a in (2 * math.pi * k / n for k in range(n))])
        faces = []
        for a, b in zip(rings, rings[1:]):
            for k in range(n):
                j = (k + 1) % n
                if len(a) == 1 and len(b) == 1:
                    continue
                if len(a) == 1:
                    faces.append(self.bm.faces.new((a[0], b[j], b[k])))
                elif len(b) == 1:
                    faces.append(self.bm.faces.new((a[k], a[j], b[0])))
                else:
                    faces.append(self.bm.faces.new((a[k], a[j], b[j], b[k])))
        self.paint(faces, mat, tone, smooth)
        return self

    def quad(self, pts, mat, tone=None):
        f = self.bm.faces.new([self.bm.verts.new(p) for p in pts])
        self.paint([f], mat, tone)
        return f

    def tile(self, quad, mat, gap=0.012, h=0.03, tone=None):
        """A raised, chamfered panel sitting on a surface quad (four corners, counter-clockwise)."""
        q = [Vector(p) for p in quad]
        c = sum(q, Vector()) / 4
        n = (q[2] - q[0]).cross(q[3] - q[1]).normalized()

        def inset(d):
            out = []
            for i in range(4):
                a, b, e = q[i], q[(i + 1) % 4], q[i - 1]
                u, w = (b - a), (e - a)
                u = u.normalized() if u.length > 1e-6 else (c - a).normalized()
                w = w.normalized() if w.length > 1e-6 else (c - a).normalized()
                s = max(u.cross(w).length, 0.35)
                out.append(a + (u + w) * d / s)
            return out
        lo = [self.bm.verts.new(p - n * 0.004) for p in inset(gap)]
        hi = [self.bm.verts.new(p + n * h) for p in inset(gap + h * 0.7)]
        faces = [self.bm.faces.new(hi)] + [self.bm.faces.new((lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i]))
                                          for i in range(4)]
        self.paint(faces, mat, tone)
        return faces

    def text(self, s, size, M, mat):
        cu = bpy.data.curves.new("t", "FONT")
        cu.body, cu.size, cu.align_x, cu.align_y, cu.resolution_u = s, size, "CENTER", "CENTER", 2
        ob = bpy.data.objects.new("t", cu)
        me = bpy.data.meshes.new_from_object(ob)
        me.transform(M)
        before = set(self.bm.faces)
        self.bm.from_mesh(me)
        self.paint([f for f in self.bm.faces if f not in before], mat, 0.5)
        bpy.data.objects.remove(ob)
        bpy.data.curves.remove(cu)
        bpy.data.meshes.remove(me)
        return self

    def build(self, parent=None, loc=(0, 0, 0), fix=True):
        """Finish the mesh. Coordinates stay authored in world space; `loc` becomes the pivot."""
        if fix:
            bmesh.ops.dissolve_degenerate(self.bm, dist=1e-5, edges=self.bm.edges)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        for m in self.mats:
            me.materials.append(m)
        me.transform(Matrix.Translation(-Vector(loc)))
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.location = loc
        if parent:
            attach(ob, parent)
        return ob


def attach(ob, parent):
    bpy.context.view_layer.update()
    ob.parent = parent
    ob.matrix_parent_inverse = Matrix.Identity(4)
    ob.location = Vector(ob.location) - parent.matrix_world.translation
    bpy.context.view_layer.update()


def empty(name, loc=(0, 0, 0), parent=None):
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = loc
    bpy.context.view_layer.update()
    if parent:
        attach(ob, parent)
    return ob


# ---------- materials ----------
def _n(t, kind, **kw):
    n = t.nodes.new(kind)
    for k, v in kw.items():
        setattr(n, k, v)
    return n


def _mix(t, fac, a, b, blend="MIX"):
    m = _n(t, "ShaderNodeMix", data_type="RGBA", blend_type=blend)
    for sock, v in ((m.inputs[0], fac), (m.inputs[6], a), (m.inputs[7], b)):
        if isinstance(v, bpy.types.NodeSocket):
            t.links.new(v, sock)
        else:
            sock.default_value = v if not isinstance(v, tuple) or len(v) == 4 else (*v, 1)
    return m.outputs[2]


def _math(t, op, a, b=0.0, c=None, clamp=False):
    m = _n(t, "ShaderNodeMath", operation=op, use_clamp=clamp)
    for i, v in enumerate((a, b, c)):
        if v is None:
            continue
        if isinstance(v, bpy.types.NodeSocket):
            t.links.new(v, m.inputs[i])
        else:
            m.inputs[i].default_value = v
    return m.outputs[0]


def _ramp(t, v, lo, hi):
    m = _n(t, "ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
    t.links.new(v, m.inputs[0])
    m.inputs[1].default_value, m.inputs[2].default_value = lo, hi
    return m.outputs[0]


def _noise(t, scale, detail=5, rough=0.6, stretch=None, distort=0.0):
    geo = _n(t, "ShaderNodeNewGeometry")
    v = geo.outputs["Position"]
    if stretch:
        m = _n(t, "ShaderNodeVectorMath", operation="MULTIPLY")
        t.links.new(v, m.inputs[0])
        m.inputs[1].default_value = stretch
        v = m.outputs[0]
    n = _n(t, "ShaderNodeTexNoise")
    t.links.new(v, n.inputs["Vector"])
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = rough
    n.inputs["Distortion"].default_value = distort
    return n.outputs[0]


def surface(name, color, rough=0.5, metal=0.0, tone=0.12, wear=0.0, wear_color=(0.42, 0.40, 0.37), wear_metal=1.0,
            grime=0.3, grime_color=(0.05, 0.04, 0.03), bump=0.15, bump_scale=30, salt=None, soot=None,
            salt_color=(0.62, 0.6, 0.55), edge=0.012, streak=0.0, emit=None, emit_strength=0.0, color2=None, grain=None):
    """Worn physical material. Edges, crevices and surface breakup are all procedural, so no two panels match."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    b = t.nodes["Principled BSDF"]
    att = _n(t, "ShaderNodeVertexColor", layer_name="tone").outputs[0]
    tv = _n(t, "ShaderNodeSeparateColor")
    t.links.new(att, tv.inputs[0])
    tv = tv.outputs[0]
    # panel-to-panel value shift plus broad mottling
    big = _noise(t, 1.3, 4)
    fine = _noise(t, 9, 8, 0.7)
    k = _math(t, "ADD", _math(t, "MULTIPLY", tv, tone * 2), 1 - tone)
    k = _math(t, "MULTIPLY", k, _math(t, "ADD", _math(t, "MULTIPLY", big, 0.22), 0.89))
    base = _mix(t, 1.0, color, color, "MIX")
    if grain:  # wood: stretched rings
        g = _noise(t, grain[0], 6, 0.65, grain[1], 0.6)
        base = _mix(t, _ramp(t, g, 0.35, 0.65), color, color2 or tuple(c * 0.55 for c in color))
    elif color2:
        base = _mix(t, _ramp(t, fine, 0.42, 0.62), color, color2)
    comb = _n(t, "ShaderNodeCombineColor")
    for i in range(3):
        t.links.new(k, comb.inputs[i])
    base = _mix(t, 1.0, base, comb.outputs[0], "MULTIPLY")
    r = _math(t, "ADD", rough - 0.12, _math(t, "MULTIPLY", fine, 0.24))
    met = metal
    geo = _n(t, "ShaderNodeNewGeometry")
    if grime:
        ao = _n(t, "ShaderNodeAmbientOcclusion", samples=8)
        ao.inputs["Distance"].default_value = 0.25
        cav = _math(t, "SUBTRACT", 1.0, ao.outputs["AO"])
        d = _math(t, "MULTIPLY", _ramp(t, _math(t, "ADD", cav, _math(t, "MULTIPLY", fine, 0.55)), 0.38, 0.95), grime * 2, clamp=True)
        base = _mix(t, d, base, grime_color)
        r = _math(t, "ADD", r, _math(t, "MULTIPLY", d, 0.25), clamp=True)
    if streak:
        s = _ramp(t, _noise(t, 3.0, 6, 0.7, (3.2, 3.2, 0.22)), 0.52, 0.78)
        base = _mix(t, _math(t, "MULTIPLY", s, streak), base, grime_color)
    if soot:  # (z_full, z_none)
        sep = _n(t, "ShaderNodeSeparateXYZ")
        t.links.new(geo.outputs["Position"], sep.inputs[0])
        h = _math(t, "ADD", sep.outputs[2], _math(t, "MULTIPLY", _math(t, "SUBTRACT", fine, 0.5), 0.9))
        s = _math(t, "SUBTRACT", 1.0, _ramp(t, h, soot[0], soot[1]))
        base = _mix(t, _math(t, "MULTIPLY", s, 0.82), base, (0.022, 0.019, 0.018))
        r = _math(t, "ADD", r, _math(t, "MULTIPLY", s, 0.3), clamp=True)
    if wear:
        bev = _n(t, "ShaderNodeBevel", samples=6)
        bev.inputs[0].default_value = edge * 1.6
        dot = _n(t, "ShaderNodeVectorMath", operation="DOT_PRODUCT")
        t.links.new(bev.outputs[0], dot.inputs[0])
        t.links.new(geo.outputs["Normal"], dot.inputs[1])
        e = _ramp(t, _math(t, "SUBTRACT", 1.0, dot.outputs["Value"]), 0.004, 0.09)
        chips = _ramp(t, _noise(t, 14, 9, 0.75), 0.60 - wear * 0.25, 0.68 - wear * 0.2)
        w = _math(t, "MULTIPLY", e, chips, clamp=True)
        spots = _ramp(t, _noise(t, 5.5, 10, 0.8), 0.735 - wear * 0.05, 0.75 - wear * 0.05)
        w = _math(t, "MAXIMUM", w, spots)
        base = _mix(t, w, base, wear_color)
        r = _math(t, "ADD", _math(t, "MULTIPLY", r, _math(t, "SUBTRACT", 1.0, w)), _math(t, "MULTIPLY", w, 0.42))
        met = _math(t, "ADD", _math(t, "MULTIPLY", w, wear_metal - metal), metal)
    if salt:  # (z_low, z_high) dried water line
        sep = _n(t, "ShaderNodeSeparateXYZ")
        t.links.new(geo.outputs["Position"], sep.inputs[0])
        h = _math(t, "ADD", sep.outputs[2], _math(t, "MULTIPLY", _math(t, "SUBTRACT", big, 0.5), 0.5))
        band = _math(t, "MULTIPLY", _ramp(t, h, salt[0], salt[0] + 0.1), _math(t, "SUBTRACT", 1.0, _ramp(t, h, salt[1] - 0.25, salt[1])))
        band = _math(t, "MULTIPLY", band, _ramp(t, fine, 0.4, 0.62))
        base = _mix(t, _math(t, "MULTIPLY", band, 0.6), base, salt_color)
        r = _math(t, "ADD", r, _math(t, "MULTIPLY", band, 0.3), clamp=True)
    t.links.new(base, b.inputs["Base Color"])
    t.links.new(r, b.inputs["Roughness"])
    if isinstance(met, bpy.types.NodeSocket):
        t.links.new(met, b.inputs["Metallic"])
    else:
        b.inputs["Metallic"].default_value = met
    # rounded edges and micro relief go to the normal map
    bv = _n(t, "ShaderNodeBevel", samples=8)
    bv.inputs[0].default_value = edge
    bp = _n(t, "ShaderNodeBump")
    bp.inputs["Strength"].default_value = bump
    bp.inputs["Distance"].default_value = 0.01
    t.links.new(_noise(t, bump_scale, 6, 0.65, grain[1] if grain else None), bp.inputs["Height"])
    t.links.new(bv.outputs[0], bp.inputs["Normal"])
    t.links.new(bp.outputs[0], b.inputs["Normal"])
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = emit_strength
    return m


def plain(name, color, rough=0.4, metal=0.0, emit=None, strength=0.0, alpha=1.0, transmission=0.0):
    """Unbaked material, exported as constants (glass, lamps)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    b.inputs["Alpha"].default_value = alpha
    b.inputs["Transmission Weight"].default_value = transmission
    if emit:
        b.inputs["Emission Color"].default_value = (*emit, 1)
        b.inputs["Emission Strength"].default_value = strength
    m["plain"] = True
    return m


# ---------- baking ----------
def _select(obs, active=None):
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or obs[0]


def unwrap(obs, margin=0.0015, angle=66, scale=None):
    """One shared, non-overlapping atlas across all parts at uniform texel density."""
    for o in obs:
        if not o.data.uv_layers:
            o.data.uv_layers.new(name="UVMap")
    _select(obs)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=0.0,
                             correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode="OBJECT")
    if scale:  # shrink the islands of hidden or unimportant materials about their own centre
        for o in obs:
            uv = o.data.uv_layers.active.data
            for p in o.data.polygons:
                k = scale.get(o.data.materials[p.material_index].name)
                if k:
                    for li in p.loop_indices:
                        uv[li].uv = uv[li].uv * k
    _select(obs)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=margin, rotate=True, shape_method="AABB")
    bpy.ops.object.mode_set(mode="OBJECT")


def _image(name, res, color=False, fill=(0, 0, 0, 1)):
    im = bpy.data.images.new(name, res, res, alpha=False, float_buffer=False)
    im.colorspace_settings.name = "sRGB" if color else "Non-Color"
    im.generated_color = fill
    return im


def _px(im):
    a = np.empty(im.size[0] * im.size[1] * 4, np.float32)
    im.pixels.foreach_get(a)
    return a.reshape(im.size[1], im.size[0], 4)


def _half(a):
    return (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4


def bake_atlas(obs, name, res=2048, ss=1, samples=48, margin=10, ao_gain=1.0):
    """Bake base colour, normal and occlusion/roughness/metal at ss x resolution, then reduce."""
    s = bpy.context.scene
    big = res * ss
    mats = {m for o in obs for m in o.data.materials if not m.get("plain")}
    imgs = {k: _image(f"{name}_{k}", big, k == "base", (0.5, 0.5, 1, 1) if k == "normal" else (0, 0, 0, 1))
            for k in ("base", "metal", "rough", "normal", "ao")}
    nodes = {}
    for m in mats:
        n = m.node_tree.nodes.new("ShaderNodeTexImage")
        m.node_tree.nodes.active = n
        nodes[m] = n
    s.render.bake.margin = margin * ss
    s.render.bake.use_clear = False
    s.cycles.samples = samples
    s.cycles.use_denoising = False
    s.cycles.use_auto_tile = False  # tile buffers on disk need memory this laptop lacks
    targets = [o for o in obs if any(not m.get("plain") for m in o.data.materials)]

    def run(kind, im):
        for m, n in nodes.items():
            n.image = im
            m.node_tree.nodes.active = n
        for o in targets:
            _select([o])
            bpy.ops.object.bake(type=kind)

    for key, sock in (("base", "Base Color"), ("metal", "Metallic")):
        undo = []
        for m in mats:
            t = m.node_tree
            b = t.nodes["Principled BSDF"]
            out = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL")
            em = t.nodes.new("ShaderNodeEmission")
            i = b.inputs[sock]
            if i.is_linked:
                t.links.new(i.links[0].from_socket, em.inputs[0])
            else:
                v = i.default_value
                em.inputs[0].default_value = tuple(v) if hasattr(v, "__len__") else (v, v, v, 1)
            t.links.new(em.outputs[0], out.inputs[0])
            undo.append((t, b, out, em))
        run("EMIT", imgs[key])
        for t, b, out, em in undo:
            t.links.new(b.outputs[0], out.inputs[0])
            t.nodes.remove(em)
    run("ROUGHNESS", imgs["rough"])
    run("NORMAL", imgs["normal"])
    run("AO", imgs["ao"])
    for m, n in nodes.items():
        m.node_tree.nodes.remove(n)
    a = {k: _px(i) for k, i in imgs.items()}
    for _ in range(int(math.log2(ss))):
        a = {k: _half(v) for k, v in a.items()}
    orm = np.ones((res, res, 4), np.float32)
    orm[..., 0] = np.clip(a["ao"][..., 0] ** ao_gain, 0, 1)
    orm[..., 1] = np.clip(a["rough"][..., 0], 0.04, 1)
    orm[..., 2] = np.clip(a["metal"][..., 0], 0, 1)
    out = {}
    for k, px in (("base", a["base"]), ("normal", a["normal"]), ("orm", orm)):
        px[..., 3] = 1
        im = _image(f"{name}_{k}_final", res, k == "base")
        im.pixels.foreach_set(px.astype(np.float32).ravel())
        im.update()
        im.pack()
        out[k] = im
    for i in imgs.values():
        bpy.data.images.remove(i)
    return out


def baked_material(name, maps, double=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = not double
    t = m.node_tree
    b = t.nodes["Principled BSDF"]
    base = _n(t, "ShaderNodeTexImage", image=maps["base"])
    t.links.new(base.outputs[0], b.inputs["Base Color"])
    o = _n(t, "ShaderNodeTexImage", image=maps["orm"])
    sep = _n(t, "ShaderNodeSeparateColor")
    t.links.new(o.outputs[0], sep.inputs[0])
    t.links.new(sep.outputs[1], b.inputs["Roughness"])
    t.links.new(sep.outputs[2], b.inputs["Metallic"])
    n = _n(t, "ShaderNodeTexImage", image=maps["normal"])
    nm = _n(t, "ShaderNodeNormalMap")
    t.links.new(n.outputs[0], nm.inputs["Color"])
    t.links.new(nm.outputs[0], b.inputs["Normal"])
    # occlusion socket read by the glTF exporter
    g = bpy.data.node_groups.get("glTF Material Output")
    if not g:
        g = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        g.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    gn = t.nodes.new("ShaderNodeGroup")
    gn.node_tree = g
    t.links.new(sep.outputs[0], gn.inputs["Occlusion"])
    return m


def swap_to_baked(obs, mat):
    """Replace every baked slot by the single atlas material; plain slots survive."""
    for o in obs:
        me = o.data
        old = list(me.materials)
        keep = [m for m in old if m.get("plain")]
        new = [mat] + keep if any(not m.get("plain") for m in old) else keep
        idx = [new.index(old[p.material_index]) if old[p.material_index].get("plain") else 0 for p in me.polygons]
        me.materials.clear()
        for m in new:
            me.materials.append(m)
        me.polygons.foreach_set("material_index", idx)
        a = me.attributes.get("tone")
        if a:
            me.attributes.remove(a)


def tris(obs):
    n = 0
    for o in obs:
        if o.type == "MESH":
            o.data.calc_loop_triangles()
            n += len(o.data.loop_triangles)
    return n


def export(name, quality=82, fmt="WEBP"):
    path = os.path.join(MODELS, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_image_format=fmt,
                              export_image_quality=quality, export_yup=True, export_apply=False,
                              export_animations=False, export_extras=False, export_tangents=False)
    print("EXPORT", path, round(os.path.getsize(path) / 1e6, 2), "MB")
    return path


# ---------- rendering ----------
def look_at(ob, target):
    ob.rotation_euler = (Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()


def camera(loc, target, lens=50, fstop=None, focus=None):
    c = bpy.data.cameras.new("cam")
    c.lens = lens
    if fstop:
        c.dof.use_dof = True
        c.dof.aperture_fstop = fstop
        c.dof.focus_distance = focus or (Vector(loc) - Vector(target)).length
    o = bpy.data.objects.new("cam", c)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    look_at(o, target)
    bpy.context.scene.camera = o
    return o


def area(loc, target, size, power, color=(1, 1, 1)):
    l = bpy.data.lights.new("area", "AREA")
    l.size, l.energy, l.color = size, power, color
    o = bpy.data.objects.new("area", l)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    look_at(o, target)
    return o


def world(color=(0.3, 0.35, 0.42), strength=0.6):
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (*color, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = strength
    bpy.context.scene.world = w


def shoot(path, res=(960, 540), samples=48):
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y = res
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.render.filepath = os.path.join(RENDERS, path)
    bpy.ops.render.render(write_still=True)
    print("SHOT", s.render.filepath)


def sheet(prefix, center, radius, height, views=6, lens=60, res=(480, 360), samples=24):
    """Turntable stills around an asset."""
    for i in range(views):
        a = 2 * math.pi * i / views - math.pi / 2 + 0.5
        c = camera((center[0] + radius * math.cos(a), center[1] + radius * math.sin(a), height), center, lens)
        shoot(f"{prefix}_{i}.png", res, samples)
        bpy.data.objects.remove(c)
