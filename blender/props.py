"""Supporting cast: companion robot, pickup, survey aircraft, farmhouse, ring station.
All original designs, metres, front toward -Y.
Usage: blender -b --python blender/props.py -- <asset> [look|bake]"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

ASSET, MODE = (args() + ["companion", "look"])[:2] if len(args()) > 1 else (args()[0], "look")
reset({"companion": 3, "truck": 5, "drone": 8, "house": 13, "station": 21}[ASSET])
X90 = (math.pi / 2, 0, 0)
Y90 = (0, math.pi / 2, 0)
shot = dict(center=(0, 0, 1), radius=6, height=2.5, lens=50)
res, ss, shrink = 1024, 1, {}


def companion():
    """A walking toolbox: one body slab slung between two long leg slabs, a strip of light, a carry handle."""
    global shot
    shot = dict(center=(0, 0, 1.0), radius=5.2, height=1.7, lens=50)
    shell = surface("shell", (0.30, 0.31, 0.31), 0.4, 0.75, tone=0.12, wear=0.6, wear_color=(0.6, 0.58, 0.55), grime=0.35, streak=0.45, salt=(0.25, 0.8), edge=0.014)
    dark = surface("dark", (0.035, 0.036, 0.04), 0.55, tone=0.2, grime=0.1, edge=0.01)
    amber = surface("amber", (0.74, 0.31, 0.045), 0.42, tone=0.05, wear=0.8, grime=0.35, streak=0.3, edge=0.012)
    steel = surface("steel", (0.6, 0.6, 0.6), 0.2, 1.0, grime=0.2, edge=0.006)
    lamp = plain("lamp", (1.0, 0.6, 0.2), 0.3, 0.0, (1.0, 0.5, 0.13), 6.0)
    root = empty("companion")
    HIP = 1.42

    def slab(p, x, w, z0, z1, d):
        """Slab with panels on both broad faces and grooves between them."""
        p.box((w, d, z1 - z0), (x, 0, (z0 + z1) / 2), dark, bevel=0.02)
        zs = [z0 + 0.03]
        while zs[-1] < z1 - 0.25:
            zs.append(min(z1 - 0.03, zs[-1] + random.uniform(0.24, 0.52)))
        zs[-1] = z1 - 0.03
        for a, b in zip(zs, zs[1:]):
            for s in (1, -1):
                y = s * d / 2
                q = [(x - w / 2 + 0.012, y, a), (x + w / 2 - 0.012, y, a), (x + w / 2 - 0.012, y, b), (x - w / 2 + 0.012, y, b)]
                p.tile(q if s < 0 else q[::-1], shell, 0.008, 0.018)
                xx = x + s * w / 2
                q = [(xx, -d / 2 + 0.012, a), (xx, d / 2 - 0.012, a), (xx, d / 2 - 0.012, b), (xx, -d / 2 + 0.012, b)]
                p.tile(q if s > 0 else q[::-1], shell, 0.008, 0.012)

    b = Part("torso")
    slab(b, 0, 0.62, 0.42, 1.86, 0.34)
    b.box((0.5, 0.05, 0.16), (0, -0.185, 1.6), dark, bevel=0.012)
    b.box((0.4, 0.02, 0.045), (0, -0.212, 1.6), lamp)
    b.box((0.3, 0.03, 0.2), (0, -0.196, 1.24), amber, bevel=0.01, tone=0.5)
    for k in range(5):
        b.box((0.3, 0.02, 0.018), (0, -0.196, 0.86 + k * 0.045), steel)
    b.tube([(-0.2, 0, 1.86), (-0.2, 0, 1.97), (-0.15, 0, 2.02), (0.15, 0, 2.02), (0.2, 0, 1.97), (0.2, 0, 1.86)], 0.024, amber, 10)
    b.box((0.34, 0.16, 0.7), (0, 0.24, 1.3), shell, bevel=0.03)
    b.cyl(0.05, 0.36, (0, 0.33, 1.72), dark, Y90, 14)
    b.cyl(0.075, 1.14, (0, 0, HIP), steel, Y90, 20)
    b.box((0.56, 0.3, 0.06), (0, 0, 0.40), dark, bevel=0.015)
    b.build(root, (0, 0, HIP))
    for s, tag in ((1, "R"), (-1, "L")):
        l = Part("leg_" + tag)
        slab(l, s * 0.455, 0.24, 0.10, 1.80, 0.40)
        l.cyl(0.16, 0.05, (s * 0.60, 0, HIP), dark, Y90, 28, bevel=0.012)
        l.cyl(0.105, 0.075, (s * 0.60, 0, HIP), steel, Y90, 24, bevel=0.01)
        l.box((0.27, 0.46, 0.10), (s * 0.455, 0, 0.05), dark, bevel=0.025)
        if s > 0:
            l.box((0.02, 0.26, 0.3), (s * 0.595, 0, 0.78), amber, bevel=0.006, tone=0.5)
        l.build(root, (s * 0.455, 0, HIP))


def wheel(p, c, r, w, tyre, rim, n=26):
    p.lathe([(r * 0.58, -w / 2), (r * 0.9, -w / 2), (r, -w * 0.33), (r, w * 0.33), (r * 0.9, w / 2), (r * 0.58, w / 2)], c, tyre, Y90, n)
    for k in range(n):  # tread blocks
        a = 2 * math.pi * k / n
        p.box((w * 0.72, r * 0.12, 0.03), Vector(c) + Vector((0, math.cos(a) * r, math.sin(a) * r)), tyre, (a + math.pi / 2, 0, 0))
    s = 1 if c[0] > 0 else -1
    f = 1 if s > 0 else -1
    p.lathe([(r * 0.6, 0.0), (r * 0.6, f * w * 0.4), (r * 0.5, f * w * 0.42), (r * 0.42, f * w * 0.2), (r * 0.2, f * w * 0.26), (r * 0.16, f * w * 0.44), (0.0, f * w * 0.46)][::f], c, rim, Y90, n)


def truck():
    """A tired farm pickup, square-shouldered and generic."""
    global shot, res
    res = 1024
    shot = dict(center=(0, 0, 0.8), radius=8.5, height=3.2, lens=50)
    red = surface("red", (0.36, 0.045, 0.028), 0.42, tone=0.04, wear=0.55, wear_color=(0.19, 0.085, 0.045), wear_metal=0.1, grime=0.45, grime_color=(0.24, 0.17, 0.11), streak=0.25, salt=(0.1, 0.95), salt_color=(0.27, 0.19, 0.125), color2=(0.42, 0.07, 0.04), edge=0.02)
    cream = surface("cream", (0.62, 0.56, 0.45), 0.45, wear=0.5, wear_color=(0.2, 0.1, 0.05), wear_metal=0.1, grime=0.4, edge=0.02)
    chrome = surface("chrome", (0.62, 0.61, 0.58), 0.24, 1.0, grime=0.5, grime_color=(0.16, 0.10, 0.06), edge=0.012)
    black = surface("black", (0.02, 0.02, 0.021), 0.75, grime=0.4, grime_color=(0.2, 0.15, 0.1), edge=0.012)
    tyre = surface("tyre", (0.028, 0.027, 0.026), 0.9, grime=0.8, grime_color=(0.3, 0.22, 0.15), salt=(-0.2, 0.8), salt_color=(0.27, 0.19, 0.125), edge=0.008)
    wood = surface("wood", (0.30, 0.2, 0.12), 0.8, tone=0.3, grain=(7, (6, 0.5, 6)), grime=0.4, edge=0.006)
    glass = plain("glass", (0.02, 0.03, 0.035), 0.08)
    lampf = plain("headlamp", (1, 0.9, 0.7), 0.2, 0, (1.0, 0.82, 0.55), 3)
    lampr = plain("taillamp", (0.6, 0.02, 0.01), 0.3, 0, (1.0, 0.05, 0.02), 2.0)
    root = empty("truck")
    body = empty("truck_body", (0, 0, 0.62), root)
    p = Part("truck_shell")
    W = 0.92
    # cab and bonnet from side profile, extruded with tumblehome
    def loft(prof, w0, w1, mat, zlo, zhi):
        n = len(prof)
        L = [p.bm.verts.new((-(w0 + (w1 - w0) * max(0, (z - zlo) / (zhi - zlo))), y, z)) for y, z in prof]
        R = [p.bm.verts.new((-v.co.x, v.co.y, v.co.z)) for v in L]
        f = [p.bm.faces.new(L), p.bm.faces.new(R[::-1])]
        f += [p.bm.faces.new((L[i], R[i], R[(i + 1) % n], L[(i + 1) % n])) for i in range(n)]
        bmesh.ops.recalc_face_normals(p.bm, faces=f)
        keep = set(p.bm.faces) - set(f)
        bmesh.ops.bevel(p.bm, geom=list({e for x in f for e in x.edges}), offset=0.045, segments=2, profile=0.6, affect="EDGES", clamp_overlap=True)
        p.paint([x for x in p.bm.faces if x not in keep], mat, 0.5, True)
    loft([(-2.42, 0.52), (-2.45, 1.02), (-2.36, 1.13), (-1.0, 1.20), (0.62, 1.20), (0.62, 0.52)], W, W * 0.97, red, 0.5, 1.2)
    loft([(-1.08, 1.17), (-0.52, 1.78), (0.36, 1.80), (0.58, 1.17)], W * 0.95, W * 0.78, red, 1.17, 1.8)
    # glass
    def pane(q, back=False):
        p.tile(q, black, -0.02, 0.012, 0.5)
        p.tile(q, glass, 0.012, 0.02)
    pane([(-0.76, -1.065, 1.235), (0.76, -1.065, 1.235), (0.655, -0.575, 1.735), (-0.655, -0.575, 1.735)])
    pane([(0.72, 0.585, 1.24), (-0.72, 0.585, 1.24), (-0.64, 0.41, 1.70), (0.64, 0.41, 1.70)])
    for s in (1, -1):
        q = [(s * 0.873, -0.86, 1.25), (s * 0.873, 0.42, 1.25), (s * 0.752, 0.28, 1.70), (s * 0.752, -0.50, 1.70)]
        pane(q if s > 0 else [q[1], q[0], q[3], q[2]])
        p.box((0.02, 0.02, 0.62), (s * 0.925, -0.86, 0.86), black)
        p.box((0.02, 0.02, 0.62), (s * 0.925, 0.50, 0.86), black)
        p.box((0.035, 0.16, 0.03), (s * 0.945, 0.34, 1.04), chrome, bevel=0.008)
        p.box((0.03, 3.0, 0.035), (s * 0.935, -0.9, 0.93), chrome, bevel=0.008)
        p.tube([(s * 0.9, -0.78, 1.2), (s * 1.06, -0.8, 1.24), (s * 1.1, -0.8, 1.32)], 0.012, chrome, 6)
        p.box((0.05, 0.03, 0.22), (s * 1.12, -0.8, 1.42), chrome, bevel=0.01)
        # wheel arches
        for y in (-1.55, 1.62):
            p.tube([(s * 0.945, y + 0.49 * math.cos(a), 0.44 + 0.49 * math.sin(a)) for a in (math.pi * k / 16 for k in range(17))], 0.036, red, 8, 0.5)
            p.cyl(0.47, 0.03, (s * 0.918, y, 0.44), black, Y90, 28)
    # bed: walls, floor boards, tailgate, stake rails, load
    for s in (1, -1):
        p.box((0.07, 2.02, 0.56), (s * 0.885, 1.70, 0.87), red, bevel=0.018, tone=0.5)
        p.box((0.11, 2.02, 0.05), (s * 0.885, 1.70, 1.17), red, bevel=0.012, tone=0.6)
        for y in (0.9, 1.7, 2.5):
            p.box((0.05, 0.06, 0.42), (s * 0.885, y, 1.38), wood, bevel=0.008)
        for z in (1.34, 1.5):
            p.box((0.025, 1.9, 0.09), (s * 0.85, 1.70, z), wood, bevel=0.005)
    p.box((1.74, 0.07, 0.56), (0, 2.72, 0.87), cream, bevel=0.018, tone=0.4)
    p.box((1.5, 0.02, 0.09), (0, 2.765, 0.95), red, bevel=0.005)
    p.box((1.74, 0.06, 0.62), (0, 0.68, 0.9), red, bevel=0.015)
    for k in range(9):
        p.box((0.185, 2.02, 0.03), (-0.78 + k * 0.195, 1.70, 0.62), wood, bevel=0.004)
    p.box((0.62, 0.5, 0.42), (-0.42, 1.2, 0.85), wood, (0, 0, 0.12), 0.01)
    p.box((0.5, 0.72, 0.3), (0.45, 1.35, 0.79), cream, (0, 0, -0.2), 0.05)
    p.cyl(0.23, 0.6, (0.42, 2.2, 0.94), black, n=20, bevel=0.02)
    p.tube([(-0.6, 2.4, 0.68), (-0.3, 2.5, 0.72), (0.0, 2.35, 0.7), (-0.2, 2.1, 0.7), (-0.55, 2.15, 0.7), (-0.6, 2.38, 0.74)], 0.03, wood, 7)
    # nose and tail
    p.box((1.52, 0.05, 0.40), (0, -2.445, 0.83), black, bevel=0.01)
    for k in range(6):
        p.box((1.16, 0.05, 0.022), (0, -2.475, 0.70 + k * 0.055), chrome)
    p.box((1.9, 0.12, 0.17), (0, -2.55, 0.50), chrome, bevel=0.03)
    p.box((1.8, 0.10, 0.15), (0, 2.84, 0.50), chrome, bevel=0.03)
    for s in (1, -1):
        p.cyl(0.125, 0.07, (s * 0.68, -2.47, 0.84), chrome, X90, 24, bevel=0.015)
        p.cyl(0.10, 0.09, (s * 0.68, -2.475, 0.84), lampf, X90, 22)
        p.box((0.09, 0.05, 0.24), (s * 0.80, 2.755, 0.86), lampr, bevel=0.01)
    p.box((0.42, 0.02, 0.14), (0, 2.90, 0.50), cream, bevel=0.004)
    p.box((1.3, 4.7, 0.16), (0, 0.15, 0.48), black, bevel=0.02)
    for y in (-1.55, 1.62):
        p.cyl(0.05, 1.5, (0, y, 0.42), black, Y90, 10)
    p.tube([(0.5, 0.6, 0.38), (0.55, 2.2, 0.36), (0.6, 2.95, 0.36)], 0.035, chrome, 8)
    p.build(body, (0, 0, 0.62))
    for tag, x, y in (("FL", 0.915, -1.55), ("FR", -0.915, -1.55), ("RL", 0.915, 1.62), ("RR", -0.915, 1.62)):
        w = Part("wheel_" + tag)
        wheel(w, (x, y, 0.40), 0.40, 0.24, tyre, chrome)
        w.build(root, (x, y, 0.40))


def drone():
    """High-altitude survey aircraft: long glider wings, twin booms, pusher propeller."""
    global shot
    shot = dict(center=(0, 0.3, 0), radius=13, height=4.5, lens=42)
    white = surface("white", (0.72, 0.72, 0.70), 0.35, tone=0.05, wear=0.35, wear_color=(0.35, 0.35, 0.34), grime=0.3, streak=0.2, edge=0.01)
    solar = surface("solar", (0.012, 0.018, 0.045), 0.16, 0.3, tone=0.45, grime=0.1, bump=0.0, edge=0.004)
    dark = surface("dark", (0.03, 0.03, 0.033), 0.5, grime=0.1, edge=0.01)
    amber = surface("amber", (0.74, 0.31, 0.045), 0.42, wear=0.5, grime=0.3, edge=0.01)
    glass = plain("glass", (0.02, 0.025, 0.03), 0.05)
    root = empty("drone")
    p = Part("airframe")
    p.lathe([(0.0, -1.7), (0.12, -1.66), (0.24, -1.48), (0.31, -1.1), (0.33, -0.4), (0.30, 0.3), (0.2, 0.9), (0.13, 1.12), (0.0, 1.14)], (0, 0, 0), white, (-math.pi / 2, 0, 0), 26, 0.5)

    def wing(x0, x1, y0, c0, c1, sweep, z0, z1, t0, t1, mat, cells=0):
        """Tapered aerofoil between two span stations."""
        prof = [(0, 0), (0.08, 0.5), (0.3, 0.62), (0.65, 0.4), (1, 0.02), (0.65, -0.16), (0.3, -0.3), (0.08, -0.28)]
        n = 6
        rings = []
        for i in range(n + 1):
            k = i / n
            x, c, z, t, y = x0 + (x1 - x0) * k, c0 + (c1 - c0) * k, z0 + (z1 - z0) * k * k, t0 + (t1 - t0) * k, y0 + sweep * k
            rings.append([p.bm.verts.new((x, y + a * c, z + b * t)) for a, b in prof])
        fs = []
        flip = x1 < x0
        for a, b in zip(rings, rings[1:]):
            for j in range(8):
                q = (a[j], b[j], b[(j + 1) % 8], a[(j + 1) % 8])
                fs.append(p.bm.faces.new(q[::-1] if not flip else q))
        fs.append(p.bm.faces.new(rings[-1] if not flip else rings[-1][::-1]))
        p.paint(fs[:-1], mat, 0.5, True)
        p.paint(fs[-1:], mat, 0.5)
        for i in range(cells):
            k0, k1 = (i + 0.35) / (cells + 0.6), (i + 1.25) / (cells + 0.6)
            q = []
            for k, a, b in ((k0, 0.34, 0.615), (k1, 0.34, 0.615), (k1, 0.66, 0.392), (k0, 0.66, 0.392)):
                q.append((x0 + (x1 - x0) * k, y0 + sweep * k + a * (c0 + (c1 - c0) * k), z0 + (z1 - z0) * k * k + b * (t0 + (t1 - t0) * k) + 0.004))
            p.tile(q if not flip else [q[1], q[0], q[3], q[2]], solar, 0.004, 0.006)
    for s in (1, -1):
        wing(s * 0.2, s * 6.6, -0.62, 0.92, 0.42, 0.16, 0.16, 0.52, 0.15, 0.06, white, 13)
        wing(s * 6.55, s * 6.95, -0.46, 0.42, 0.24, 0.16, 0.52, 0.86, 0.06, 0.03, amber)
        p.tube([(s * 1.35, -0.7, 0.13), (s * 1.35, 0.4, 0.13), (s * 1.35, 2.75, 0.2)], 0.058, white, 12)
        p.lathe([(0, -0.95), (0.06, -0.9), (0.075, -0.7), (0.058, -0.6)], (s * 1.35, 0, 0.13), dark, (-math.pi / 2, 0, 0), 12)
        p.box((0.045, 0.5, 0.72), (s * 1.35, 2.72, 0.52), white, (0.18, 0, 0), 0.015)
        p.box((0.05, 0.14, 0.6), (s * 1.35, 3.0, 0.52), amber, (0.18, 0, 0), 0.015)
    p.box((2.78, 0.44, 0.045), (0, 2.8, 0.88), white, bevel=0.018)
    for i in range(6):
        p.box((0.38, 0.24, 0.01), (-1.05 + i * 0.42, 2.77, 0.906), solar)
    p.lathe([(0.0, -0.17), (0.12, -0.12), (0.17, 0.0), (0.15, 0.08), (0.1, 0.12)], (0, -1.08, -0.33), dark, n=22)
    p.cyl(0.075, 0.06, (0, -1.22, -0.37), glass, (1.25, 0, 0), 18)
    p.box((0.12, 0.6, 0.1), (0, -0.1, 0.34), dark, bevel=0.025)
    p.cyl(0.13, 0.12, (0, 1.14, 0), dark, X90, 20, bevel=0.02)
    p.build(root, (0, 0, 0))
    pr = Part("prop")
    pr.lathe([(0.075, 0), (0.07, 0.08), (0.0, 0.2)], (0, 1.2, 0), amber, (-math.pi / 2, 0, 0), 16)
    for s in (1, -1):
        pr.box((0.78, 0.018, 0.09), (s * 0.44, 1.24, 0), dark, (s * 0.35, 0, 0), 0.006)
    pr.build(root, (0, 1.2, 0))


def house():
    """Two-storey farmhouse with a porch. Weathered boards, warm windows."""
    global shot, res, ss
    res, ss = 2048, 1
    shot = dict(center=(0, 0, 3.4), radius=22, height=4.5, lens=42)
    board = surface("board", (0.60, 0.58, 0.52), 0.72, tone=0.14, wear=0.75, wear_color=(0.20, 0.155, 0.12), wear_metal=0.0, grime=0.45, grime_color=(0.12, 0.09, 0.065), streak=0.55, bump=0.35, bump_scale=18, edge=0.01)
    trim = surface("trim", (0.68, 0.66, 0.60), 0.6, tone=0.08, wear=0.7, wear_color=(0.24, 0.18, 0.13), wear_metal=0.0, grime=0.4, streak=0.35, edge=0.012)
    shingle = surface("shingle", (0.085, 0.075, 0.07), 0.88, tone=0.5, grime=0.3, streak=0.3, color2=(0.13, 0.115, 0.10), bump=0.5, edge=0.01)
    deck = surface("deck", (0.27, 0.2, 0.14), 0.8, tone=0.3, grain=(5, (5, 0.4, 5)), grime=0.4, grime_color=(0.08, 0.055, 0.04), edge=0.008)
    brick = surface("brick", (0.25, 0.09, 0.055), 0.85, tone=0.35, grime=0.5, bump=0.5, edge=0.01)
    dark = surface("dark", (0.03, 0.028, 0.026), 0.7, grime=0.1)
    tin = surface("tin", (0.34, 0.34, 0.33), 0.45, 0.9, tone=0.2, wear=0.5, wear_color=(0.22, 0.09, 0.04), wear_metal=0.1, grime=0.4, streak=0.5, edge=0.01)
    win = plain("window_lit", (0.9, 0.6, 0.3), 0.3, 0, (1.0, 0.62, 0.27), 3.0)
    winoff = plain("window_dark", (0.02, 0.025, 0.03), 0.06)
    root = empty("house")
    p = Part("farmhouse")
    BW, BD, H0, H1 = 4.1, 3.6, 0.6, 6.3  # half width, half depth

    def clad(a, b, z0, z1, holes=(), step=0.24, top=None):
        """Lapped boards from corner a to b; `holes` are (u0,u1,z0,z1) openings; `top(u)` trims a gable."""
        a, b = Vector((*a, 0)), Vector((*b, 0))
        L = (b - a).length
        d = (b - a) / L
        z = z0
        while z < z1 - 0.01:
            zt = min(z + step, z1)
            spans = [(0.0, L)]
            if top:
                r = top((z + zt) / 2 + step * 0.5)
                spans = [(L / 2 - r, L / 2 + r)] if r > 0.05 else []
            for u0, u1, h0, h1 in holes:
                if zt > h0 + 0.01 and z < h1 - 0.01:
                    spans = [q for s, e in spans for q in ((s, min(e, u0)), (max(s, u1), e)) if q[1] - q[0] > 0.02]
            for s, e in spans:
                n = max(1, round((e - s) / 3.2))
                for i in range(n):
                    u, v = s + (e - s) * i / n, s + (e - s) * (i + 1) / n
                    P0, P1 = a + d * u, a + d * v
                    nrm = d.cross(Vector((0, 0, 1)))
                    t = random.random()
                    lo = nrm * 0.045
                    hi = nrm * 0.008
                    p.quad([P0 + lo + Vector((0, 0, z)), P1 + lo + Vector((0, 0, z)), P1 + hi + Vector((0, 0, zt + 0.02)), P0 + hi + Vector((0, 0, zt + 0.02))], board, t)
                    p.quad([P0 + Vector((0, 0, z)), P1 + Vector((0, 0, z)), P1 + lo + Vector((0, 0, z)), P0 + lo + Vector((0, 0, z))], board, t * 0.4)
            z = zt

    def window(a, d, u, z, w=0.95, h=1.55, lit=True):
        d = Vector((*d, 0))
        n = d.cross(Vector((0, 0, 1)))
        c = Vector((*a, 0)) + d * u
        yaw = math.atan2(d.y, d.x)
        R = (0, 0, yaw)
        up = Vector((0, 0, 1))
        p.quad([c - d * w / 2 + up * z - n * 0.05, c + d * w / 2 + up * z - n * 0.05, c + d * w / 2 + up * (z + h) - n * 0.05, c - d * w / 2 + up * (z + h) - n * 0.05], win if lit else winoff)
        for sx in (-1, 1):
            p.box((0.13, 0.16, h + 0.22), c + d * sx * (w / 2 + 0.05) + up * (z + h / 2) + n * 0.02, trim, R, 0.012)
        p.box((w + 0.42, 0.2, 0.14), c + up * (z + h + 0.1) + n * 0.03, trim, R, 0.012)
        p.box((w + 0.36, 0.26, 0.08), c + up * (z - 0.06) + n * 0.06, trim, R, 0.012)
        p.box((w, 0.07, 0.07), c + up * (z + h / 2) + n * 0.0, trim, R, 0.008)
        p.box((0.04, 0.05, h), c + up * (z + h / 2) - n * 0.01, trim, R)
    WH = 1.55
    front = [(-2.6, 1.55, 1), (2.6, 1.55, 1), (-2.6, 4.25, 0), (0, 4.25, 1), (2.6, 4.25, 0)]
    fh = [(BW + x - 0.5, BW + x + 0.5, z - 0.02, z + WH + 0.02) for x, z, _ in front] + [(BW - 0.55, BW + 0.55, H0, 2.95)]
    clad((-BW, -BD), (BW, -BD), H0, H1, fh)
    for x, z, lit in front:
        window((-BW, -BD), (1, 0), BW + x, z, lit=bool(lit))
    side = [(-1.6, 1.55, 1), (1.6, 1.55, 0), (-1.6, 4.25, 0), (1.6, 4.25, 1)]
    sh = [(BD + y - 0.5, BD + y + 0.5, z - 0.02, z + WH + 0.02) for y, z, _ in side]
    clad((BW, -BD), (BW, BD), H0, H1, sh)
    clad((-BW, BD), (-BW, -BD), H0, H1, sh)
    clad((BW, BD), (-BW, BD), H0, H1)
    for y, z, lit in side:
        window((BW, -BD), (0, 1), BD + y, z, lit=bool(lit))
        window((-BW, BD), (0, -1), BD + y, z, lit=bool(1 - lit))
    for x in (-BW, BW):
        for y in (-BD, BD):
            p.box((0.2, 0.2, H1 - H0), (x, y, (H0 + H1) / 2), trim, bevel=0.015)
    p.box((2 * BW + 0.1, 2 * BD + 0.1, H0), (0, 0, H0 / 2), brick, bevel=0.02)
    # door
    p.box((1.0, 0.08, 2.25), (0, -BD + 0.02, H0 + 1.13), surface("door", (0.10, 0.17, 0.17), 0.5, wear=0.7, wear_color=(0.22, 0.16, 0.11), wear_metal=0, grime=0.4, edge=0.01), bevel=0.012)
    p.quad([(-0.32, -BD - 0.03, 1.95), (0.32, -BD - 0.03, 1.95), (0.32, -BD - 0.03, 2.65), (-0.32, -BD - 0.03, 2.65)], win)
    for x in (-0.6, 0.6):
        p.box((0.14, 0.16, 2.42), (x, -BD - 0.02, H0 + 1.2), trim, bevel=0.012)
    p.box((1.4, 0.2, 0.16), (0, -BD - 0.03, H0 + 2.43), trim, bevel=0.012)
    p.cyl(0.035, 0.08, (0.38, -BD - 0.06, H0 + 1.05), tin, X90, 10)
    # main roof, ridge along X, with overlapping shingle courses
    RZ = 9.4
    g = lambda z: BD * (RZ - z) / (RZ - H1)
    clad((BW, -BD), (BW, BD), H1, RZ - 0.1, [(BD - 0.45, BD + 0.45, 7.0, 8.1)], top=g)
    clad((-BW, BD), (-BW, -BD), H1, RZ - 0.1, [(BD - 0.45, BD + 0.45, 7.0, 8.1)], top=g)
    window((BW, -BD), (0, 1), BD, 7.0, 0.8, 1.05)
    window((-BW, BD), (0, -1), BD, 7.0, 0.8, 1.05, False)

    def roof(x0, x1, ya, za, yb, zb, rows, mat, sag=0.0):
        """Courses from eave (a) to ridge (b)."""
        d = Vector((0, yb - ya, zb - za))
        nrm = Vector((0, -d.z, d.y)).normalized()
        if nrm.z < 0:
            nrm = -nrm
        for r in range(rows):
            k0, k1 = r / rows, (r + 1.12) / rows
            n = 9
            off = random.random() * 0.5
            xs = [x0] + sorted(x0 + (x1 - x0) * min(0.995, max(0.005, (i + off + random.uniform(-0.12, 0.12)) / n)) for i in range(n)) + [x1]
            for xa, xb in zip(xs, xs[1:]):
                if xb - xa < 0.03:
                    continue
                s = lambda x: -sag * math.sin(math.pi * (x - x0) / (x1 - x0))
                A = Vector((0, ya, za)) + d * k0 + nrm * (0.07 + random.uniform(0, 0.02))
                B = Vector((0, ya, za)) + d * min(k1, 1.0) + nrm * 0.02
                q = [Vector((xa, A.y, A.z + s(xa))), Vector((xb, A.y, A.z + s(xb))), Vector((xb, B.y, B.z + s(xb))), Vector((xa, B.y, B.z + s(xa)))]
                if (q[1] - q[0]).cross(q[3] - q[0]).z < 0:
                    q = [q[1], q[0], q[3], q[2]]
                t = random.random()
                p.quad(q, mat, t)
                e = nrm * 0.055
                p.quad([q[0] - e, q[1] - e, q[1], q[0]], mat, t * 0.4)
        # underside
        q = [Vector((x0, ya, za)), Vector((x1, ya, za)), Vector((x1, yb, zb)), Vector((x0, yb, zb))]
        if (q[1] - q[0]).cross(q[3] - q[0]).z > 0:
            q = q[::-1]
        p.quad(q, trim, 0.3)
    ov = 0.45
    ex = BD + ov
    ez = H1 - ov * (RZ - H1) / BD
    roof(-BW - ov, BW + ov, -ex, ez, 0, RZ, 17, shingle, 0.10)
    roof(-BW - ov, BW + ov, ex, ez, 0, RZ, 17, shingle, 0.10)
    p.box((2 * (BW + ov), 0.22, 0.1), (0, 0, RZ + 0.03), tin, bevel=0.02)
    pitch = math.atan2(RZ - ez, ex)
    for x in (-BW - ov, BW + ov):
        for s in (1, -1):
            p.box((0.06, math.hypot(ex, RZ - ez) + 0.05, 0.22), (x, s * ex / 2, (ez + RZ) / 2 - 0.05), trim, (-s * pitch, 0, 0), 0.01)
    # chimney, laid in courses
    for k in range(15):
        o = 0.02 * (k % 2)
        p.box((0.78 + o, 0.62 + o, 0.17), (2.3, 1.1, 7.75 + k * 0.175), brick, bevel=0.012)
    p.box((0.94, 0.78, 0.14), (2.3, 1.1, 10.42), brick, bevel=0.02)
    p.cyl(0.17, 0.35, (2.3, 1.1, 10.65), dark, n=16)
    # porch
    PY = -BD - 2.3
    for k in range(38):
        x = -BW + 0.108 + k * 0.2155
        p.box((0.2, 2.35, 0.05), (x, -BD - 1.15, H0 - 0.03 + random.uniform(-0.006, 0.006)), deck, bevel=0.006)
    p.box((2 * BW, 0.06, 0.42), (0, PY + 0.04, 0.33), trim, bevel=0.01)
    for x in (-BW + 0.1, -1.05, 1.05, BW - 0.1):
        p.box((0.16, 0.16, 2.55), (x, PY + 0.1, H0 + 1.27), trim, bevel=0.018)
        p.box((0.26, 0.26, 0.1), (x, PY + 0.1, H0 + 0.05), trim, bevel=0.012)
        p.box((0.26, 0.26, 0.1), (x, PY + 0.1, H0 + 2.5), trim, bevel=0.012)
        for s in (-1, 1):
            if abs(x + s * 0.4) < BW:
                p.box((0.07, 0.06, 0.62), (x + s * 0.24, PY + 0.1, H0 + 2.32), trim, (0, s * 0.8, 0), 0.008)
    for x0, x1 in ((-BW + 0.1, -1.05), (1.05, BW - 0.1)):
        L = x1 - x0
        for z in (H0 + 0.18, H0 + 0.88):
            p.box((L, 0.07, 0.07), ((x0 + x1) / 2, PY + 0.1, z), trim, bevel=0.01)
        for k in range(1, 15):
            p.box((0.04, 0.04, 0.68), (x0 + L * k / 15, PY + 0.1, H0 + 0.53), trim)
    p.box((2 * BW + 0.2, 0.14, 0.22), (0, PY + 0.1, H0 + 2.65), trim, bevel=0.012)
    roof(-BW - 0.35, BW + 0.35, PY - 0.35, H0 + 2.72, -BD, H0 + 3.45, 7, tin, 0.05)
    for k in range(4):
        p.box((1.9, 0.32, 0.15), (0, PY - 0.14 - k * 0.3, H0 - 0.1 - k * 0.15), deck, bevel=0.012)
    # porch life: a swing seat, a lantern, boots
    for z, y, r in ((H0 + 0.52, 0, 0.0), (H0 + 0.82, 0.24, 1.35)):
        for k in range(4):
            p.box((1.35, 0.1, 0.025), (2.6, -BD - 1.1 + y + (k * 0.115 if r == 0 else 0.02 * k), z + (0 if r == 0 else k * 0.115 - 0.1)), deck, (r, 0, 0), 0.005)
    for x in (1.95, 3.25):
        p.tube([(x, -BD - 1.05, H0 + 0.52), (x, -BD - 0.9, H0 + 2.75)], 0.012, tin, 5)
    p.cyl(0.075, 0.16, (-1.05, PY + 0.1, H0 + 2.12), win, n=12)
    p.cyl(0.09, 0.04, (-1.05, PY + 0.1, H0 + 2.22), dark, n=12)
    p.cyl(0.09, 0.03, (-1.05, PY + 0.1, H0 + 2.03), dark, n=12)
    for x in (0.95, 1.12):
        p.box((0.1, 0.26, 0.08), (x - 0.3, -BD - 0.35, H0 + 0.04), dark, bevel=0.02)
        p.cyl(0.055, 0.24, (x - 0.3, -BD - 0.28, H0 + 0.18), dark, n=10)
    p.build(root, (0, 0, 0))


def station():
    """A slow-turning ring: eight drum modules on a truss, a long keel through the middle, amber radiators."""
    global shot, res
    res = 1024
    shot = dict(center=(0, 0, 0), radius=60, height=20, lens=55)
    white = surface("white", (0.60, 0.60, 0.58), 0.42, 0.1, tone=0.16, wear=0.4, grime=0.35, bump_scale=3, edge=0.08)
    dark = surface("dark", (0.045, 0.045, 0.05), 0.55, 0.3, tone=0.3, grime=0.1, edge=0.08)
    metal = surface("metal", (0.42, 0.41, 0.4), 0.34, 1.0, tone=0.2, grime=0.3, edge=0.05)
    gold = surface("gold", (0.62, 0.34, 0.09), 0.3, 1.0, tone=0.25, grime=0.1, bump=0.5, bump_scale=4, edge=0.05)
    solar = surface("solar", (0.015, 0.02, 0.05), 0.2, 0.4, tone=0.5, grime=0.05, bump=0, edge=0.02)
    lamp = plain("lamp", (1, 0.75, 0.45), 0.3, 0, (1.0, 0.7, 0.36), 4)
    root = empty("station")
    spin = empty("ring", (0, 0, 0), root)
    r = Part("ringmesh")
    R = 16.0
    for ring, zz in ((R - 0.6, 0.9), (R - 0.6, -0.9), (R + 0.7, 0.0)):
        pts = [(ring * math.cos(a), zz, ring * math.sin(a)) for a in (2 * math.pi * k / 64 for k in range(65))]
        r.tube(pts, 0.13, metal, 6)
    for k in range(32):
        a = 2 * math.pi * k / 32
        b = a + math.pi / 32
        A, B_ = Vector((math.cos(a), 0, math.sin(a))), Vector((math.cos(b), 0, math.sin(b)))
        r.tube([A * (R - 0.6) + Vector((0, 0.9, 0)), B_ * (R + 0.7)], 0.06, metal, 4)
        r.tube([A * (R - 0.6) + Vector((0, -0.9, 0)), B_ * (R + 0.7)], 0.06, metal, 4)
        r.tube([A * (R - 0.6) + Vector((0, 0.9, 0)), A * (R - 0.6) - Vector((0, 0.9, 0))], 0.06, metal, 4)
    for k in range(8):
        a = 2 * math.pi * k / 8
        c = Vector((R * math.cos(a), 0, R * math.sin(a)))
        rot = (0, -a, 0)
        T = Euler(rot).to_matrix()
        at = lambda x, y, z: c + T @ Vector((x, y, z))
        L = [5.2, 4.2, 6.0, 4.2][k % 4]
        big = k % 2 == 0
        rr = 1.75 if big else 1.4
        r.lathe([(0.0, -L / 2 - 0.5), (rr * 0.6, -L / 2 - 0.45), (rr, -L / 2), (rr, L / 2), (rr * 0.6, L / 2 + 0.45), (0.0, L / 2 + 0.5)], c, white if k != 3 else gold, rot, 24, random.random())
        for j in range(5):
            z = -L / 2 + L * (j + 0.5) / 5
            r.lathe([(rr, z - 0.1), (rr + 0.09, z - 0.07), (rr + 0.09, z + 0.07), (rr, z + 0.1)], c, dark, rot, 24)
        for j in range(4):
            r.box((0.08, 0.5, 0.26), at(-rr - 0.02, 0, -L / 2 + L * (j + 1) / 5), lamp, rot)
        for y in (-1, 1):
            r.box((1.1, 0.4, L * 0.5), at(0.2, y * (rr + 0.12), 0), dark if big else gold, rot, 0.08)
        if big:
            r.tube([at(-rr, 0, 0), Vector((math.cos(a) * 2.2, 0, math.sin(a) * 2.2))], 0.36, white, 10)
            for u in (0.25, 0.5, 0.75):
                q = at(-rr, 0, 0).lerp(Vector((math.cos(a) * 2.2, 0, math.sin(a) * 2.2)), u)
                r.cyl(0.5, 0.3, q, dark, (0, math.pi / 2 - a, 0), 12)
    r.cyl(2.5, 2.4, (0, 0, 0), white, X90, 28, bevel=0.25)
    r.cyl(2.62, 0.5, (0, 0, 0), dark, X90, 28, bevel=0.06)
    r.build(spin, (0, 0, 0))
    k_ = Part("keel")
    k_.cyl(1.25, 9.0, (0, 1.5, 0), white, X90, 24, bevel=0.15)
    for y in (-2.2, 0.4, 3.0, 5.2):
        k_.cyl(1.36, 0.34, (0, y, 0), dark, X90, 24, bevel=0.05)
    k_.lathe([(0.0, -5.2), (0.7, -5.1), (1.15, -4.6), (1.6, -3.8), (1.5, -3.0), (1.1, -2.7)], (0, 0, 0), white, (-math.pi / 2, 0, 0), 24)
    for n in range(6):
        a = 2 * math.pi * n / 6
        k_.cyl(0.24, 0.1, (1.2 * math.cos(a), -4.35, 1.2 * math.sin(a)), lamp, X90, 12)
    for s in (1, -1):
        for t in (1, -1):
            k_.tube([(s * 0.7, 6, t * 0.7), (s * 0.7, 15, t * 0.7)], 0.12, metal, 6)
    for i in range(8):
        y = 6.4 + i * 1.15
        for a, b in (((0.7, 0.7), (-0.7, 0.7)), ((-0.7, 0.7), (-0.7, -0.7)), ((-0.7, -0.7), (0.7, -0.7)), ((0.7, -0.7), (0.7, 0.7))):
            k_.tube([(a[0], y, a[1]), (b[0], y + 0.55, b[1])], 0.06, metal, 4)
    for s in (1, -1):
        for i in range(6):
            k_.box((1.7, 3.6, 0.07), (s * (2.6 + i * 1.8), 9.6, 0), solar, bevel=0.0)
            k_.box((1.78, 0.12, 0.12), (s * (2.6 + i * 1.8), 9.6, 0), metal)
        k_.box((0.09, 3.0, 5.0), (0, 13.0, s * 3.4), gold)
    for a in range(3):
        b = 2 * math.pi * a / 3 + 0.5
        k_.cyl(1.0, 1.4, (1.05 * math.cos(b), 15.6, 1.05 * math.sin(b)), dark, X90, 16, bevel=0.1)
        k_.lathe([(0.45, 0), (0.6, 0.5), (0.95, 1.4), (0.9, 1.4), (0.5, 0.5), (0.0, 0.3)], (1.05 * math.cos(b), 16.3, 1.05 * math.sin(b)), metal, (-math.pi / 2, 0, 0), 18)
    k_.build(root, (0, 0, 0))


{"companion": companion, "truck": truck, "drone": drone, "house": house, "station": station}[ASSET]()
meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
print("TRIS", tris(meshes), "PARTS", len(meshes), flush=True)

if MODE == "look":
    world((0.42, 0.5, 0.58), 0.6)
    r = shot["radius"]
    if ASSET not in ("drone", "station"):
        g = Part("ground")
        g.quad([(-90, -90, -0.01), (90, -90, -0.01), (90, 90, -0.01), (-90, 90, -0.01)], plain("floor", (0.16, 0.14, 0.11), 0.8))
        g.build()
    c = Vector(shot["center"])
    area(c + Vector((-r * 0.8, -r * 0.9, r * 0.8)), c, r * 0.4, r * r * 32, (1, 0.92, 0.82))
    area(c + Vector((r, r * 0.4, r * 0.6)), c, r * 0.4, r * r * 18, (0.65, 0.8, 1))
    for i, (ax, ay) in enumerate(((-0.62, -0.78), (0.72, 0.7))):
        cam = camera((c.x + ax * r, c.y + ay * r, shot["height"]), shot["center"], shot["lens"])
        shoot(f"{ASSET}_look_{i}.png", (960, 600), 32)
else:
    unwrap(meshes, 0.0015, 66, shrink)
    maps = bake_atlas(meshes, ASSET, res, ss, 40, 6)
    swap_to_baked(meshes, baked_material(ASSET + "_mat", maps, double=ASSET == "house"))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "blender", ASSET + "_baked.blend"), compress=True)
    export(ASSET, 82)
