"""The probe: a wide, low lander with one round lamp for an eye and a dish that tilts like a head.
Authored in metres, nose toward -Y, water line at z=0 (feet stand at z=-0.45).
Usage: blender -b --python blender/probe.py -- [look|bake]"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *

MODE = (args() or ["look"])[0]
reset(11)

CREAM = (0.66, 0.61, 0.52)
paint = surface("paint", CREAM, 0.46, tone=0.10, wear=0.55, grime=0.34, streak=0.4, soot=(1.0, 1.75), salt=(0.75, 1.9), edge=0.02)
char = surface("char", (0.055, 0.057, 0.06), 0.62, tone=0.35, wear=0.3, wear_color=(0.2, 0.19, 0.18), grime=0.1, salt=(0.55, 1.15), edge=0.02)
amber = surface("amber", (0.74, 0.31, 0.045), 0.42, tone=0.05, wear=0.8, grime=0.35, streak=0.35, edge=0.02)
under = surface("under", (0.02, 0.021, 0.023), 0.75, grime=0.1, bump=0.3)
metal = surface("metal", (0.46, 0.45, 0.43), 0.34, 1.0, tone=0.18, grime=0.5, grime_color=(0.06, 0.035, 0.018), salt=(-0.4, 0.9), edge=0.01)
steel = surface("steel", (0.66, 0.66, 0.65), 0.18, 1.0, tone=0.04, grime=0.18, bump=0.04, edge=0.006)
rubber = surface("rubber", (0.03, 0.03, 0.032), 0.82, grime=0.3, grime_color=(0.22, 0.2, 0.17), salt=(-0.5, 0.4), bump=0.35, edge=0.02)
burnt = surface("burnt", (0.24, 0.2, 0.19), 0.42, 1.0, tone=0.2, color2=(0.16, 0.13, 0.2), grime=0.7, grime_color=(0.01, 0.01, 0.01), edge=0.01)
ink = surface("ink", (0.06, 0.06, 0.065), 0.55, tone=0.0, wear=0.5, wear_color=CREAM, wear_metal=0.0, grime=0.1, edge=0.0)
glass = plain("glass", (0.012, 0.02, 0.026), 0.06, 0.0)
lens = plain("lens", (0.05, 0.03, 0.015), 0.04, 0.0, alpha=0.22)
lamp = plain("lamp", (1.0, 0.55, 0.16), 0.3, 0.0, (1.0, 0.46, 0.1), 6.0)
beacon = plain("beacon", (1.0, 0.12, 0.05), 0.3, 0.0, (1.0, 0.08, 0.03), 4.0)
flame = plain("flame", (0.02, 0.02, 0.02), 0.6, 0.0, (0.25, 0.6, 1.0), 0.0)

root = empty("probe")
body = empty("body", (0, 0, 1.5), root)
Z0 = 0.95  # underside height

# ---- hull: lofted cross-sections, skinned with individual raised panels ----
SEC = [  # y, belly, chine, shoulder, top  -> (x, z)
    (-3.75, (0.62, 0.30), (1.02, 0.52), (0.92, 1.02), (0.58, 1.24)),
    (-2.75, (1.05, 0.08), (1.78, 0.42), (1.58, 1.28), (1.00, 1.66)),
    (-1.15, (1.35, 0.00), (2.48, 0.42), (2.10, 1.52), (1.22, 2.02)),
    (0.90, (1.42, 0.00), (2.72, 0.48), (2.28, 1.56), (1.28, 2.02)),
    (2.55, (1.25, 0.08), (2.42, 0.54), (2.04, 1.42), (1.18, 1.76)),
    (3.45, (0.95, 0.30), (1.72, 0.62), (1.50, 1.20), (0.92, 1.42)),
]
hull = Part("hull")


def P(s, i, side):
    y, *pts = SEC[s]
    x, z = pts[i]
    return Vector((x * side, y, z + Z0))


def lerp4(q, u, v):
    return (q[0] * (1 - u) + q[1] * u) * (1 - v) + (q[3] * (1 - u) + q[2] * u) * v


def cuts(n, jitter):
    c = [0.0]
    w = [1 + random.uniform(-jitter, jitter) for _ in range(n)]
    for k in w:
        c.append(c[-1] + k / sum(w))
    c[-1] = 1.0
    return c


def skin(q, nu, nv, mat, jitter=0.25, h=0.028, special=None, merge=0.0):
    """Cover a hull quad with panels; staggered rows avoid a grid look."""
    hull.quad([p - (q[2] - q[0]).cross(q[3] - q[1]).normalized() * 0.004 for p in q], under)
    vs = cuts(nv, jitter * 0.5)
    for j in range(nv):
        us = cuts(nu + (j % 2 if nu > 1 else 0), jitter)
        i = 0
        while i < len(us) - 1:
            step = 2 if merge and random.random() < merge and i < len(us) - 2 else 1
            a, b = us[i], us[i + step]
            m = mat
            if special:
                m = special(i, j) or mat
            hull.tile([lerp4(q, a, vs[j]), lerp4(q, b, vs[j]), lerp4(q, b, vs[j + 1]), lerp4(q, a, vs[j + 1])], m,
                      gap=0.011, h=h * random.uniform(0.75, 1.2))
            i += step


for s in range(5):
    L = SEC[s + 1][0] - SEC[s][0]
    nl = max(2, round(L / 0.62))
    for side in (1, -1):
        A = [P(s, i, side) for i in range(4)]
        B = [P(s + 1, i, side) for i in range(4)]
        for lo, hi, m, nv in ((0, 1, char, 2), (1, 2, paint, 2), (2, 3, paint, 2)):
            q = [A[lo], B[lo], B[hi], A[hi]] if side > 0 else [B[lo], A[lo], A[hi], B[hi]]
            window = s == 1 and lo == 2
            if window:
                continue
            sp = None
            if s == 3 and lo == 1 and side > 0:  # one mismatched replacement panel
                sp = lambda i, j: amber if (i, j) == (1, 1) else None
            skin(q, nl, nv, m, special=sp, merge=0.25)
    # belly and roof
    a, b = P(s, 0, -1), P(s, 0, 1)
    c, d = P(s + 1, 0, 1), P(s + 1, 0, -1)
    skin([b, a, d, c], 3, nl, char)
    a, b = P(s, 3, -1), P(s, 3, 1)
    c, d = P(s + 1, 3, 1), P(s + 1, 3, -1)
    if s != 1:
        skin([a, b, c, d], 3, nl, paint, merge=0.3)

# windscreen: dark panes in a heavy frame (roof and shoulders of section 1)
rl, rr = [P(1, 3, -1), P(2, 3, -1)], [P(1, 3, 1), P(2, 3, 1)]
for q, n in (([rl[0], rr[0], rr[1], rl[1]], 2),
             ([P(1, 2, 1), P(2, 2, 1), P(2, 3, 1), P(1, 3, 1)], 1),
             ([P(2, 2, -1), P(1, 2, -1), P(1, 3, -1), P(2, 3, -1)], 1)):
    hull.quad(q, under)
    for i in range(n):
        for j, (v0, v1) in enumerate(((0.05, 0.62), (0.66, 0.97))):
            a, b = i / n + 0.02, (i + 1) / n - 0.02
            t = [lerp4(q, a, v0), lerp4(q, b, v0), lerp4(q, b, v1), lerp4(q, a, v1)]
            roof = n == 2
            if roof and j == 1:
                hull.tile(t, paint, 0.0, 0.04)
                continue
            if not roof:
                v0, v1 = (0.08, 0.9)
                if j == 1:
                    continue
                t = [lerp4(q, 0.1, v0), lerp4(q, 0.66, v0), lerp4(q, 0.66, v1), lerp4(q, 0.1, v1)]
                hull.tile([lerp4(q, 0.72, 0.02), lerp4(q, 0.99, 0.02), lerp4(q, 0.99, 0.98), lerp4(q, 0.72, 0.98)], paint, 0.0, 0.04)
            hull.tile(t, char, -0.05, 0.045, 0.6)
            hull.tile(t, glass, 0.012, 0.062)

# nose and tail bulkheads
for s, flip in ((0, 1), (5, -1)):
    pts = [P(s, i, 1) for i in range(4)] + [P(s, i, -1) for i in (3, 2, 1, 0)]
    f = hull.bm.faces.new([hull.bm.verts.new(p) for p in (pts[::-1] if flip > 0 else pts)])
    f.normal_update()
    if f.normal.y * flip > 0:
        f.normal_flip()
    hull.paint([f], char if flip > 0 else under)
for x in (-0.95, 0, 0.95):  # tail radiators
    for k in range(6):
        hull.box((0.78, 0.09, 0.035), (x, 3.50, Z0 + 0.62 + k * 0.095), metal, (0.5, 0, 0))
    hull.box((0.86, 0.05, 0.64), (x, 3.47, Z0 + 0.86), under)

# proud rubbing strake along each chine: a strong horizontal line for the silhouette
for side in (1, -1):
    for s in range(5):
        a, b = P(s, 1, side), P(s + 1, 1, side)
        mid, d = (a + b) / 2, b - a
        yaw = math.atan2(d.y, d.x) - math.pi / 2
        pitch = math.atan2(d.z, math.hypot(d.x, d.y))
        hull.box((0.16, d.length - 0.03, 0.17), mid + Vector((side * 0.03, 0, 0)), metal if s % 2 else char,
                 (pitch, 0, yaw), 0.03)
    # thruster blocks, handrails, side hatch
    for y, s in ((-2.35, 1), (2.15, 3)):
        x = 1.86 if y < 0 else 2.28
        hull.box((0.3, 0.42, 0.3), (side * x, y, Z0 + 1.02), char, (0, side * -0.12, 0), 0.04)
        for dy, dz in ((-0.1, 0.07), (0.1, 0.07), (0, -0.08)):
            hull.cyl(0.05, 0.1, (side * (x + 0.18), y + dy, Z0 + 1.02 + dz), metal, (0, side * 1.45, 0), 10, 0.075)
    hull.tube([(side * 1.72, -0.7, Z0 + 1.86), (side * 1.80, -0.7, Z0 + 1.98), (side * 1.84, 0.5, Z0 + 1.99), (side * 1.76, 0.5, Z0 + 1.86)], 0.022, amber, 8)
    hull.tube([(side * 1.40, 2.62, Z0 + 1.62), (side * 1.43, 2.62, Z0 + 1.74), (side * 1.28, 3.2, Z0 + 1.60), (side * 1.24, 3.2, Z0 + 1.46)], 0.022, amber, 8)
hx = 2.56
hull.cyl(0.46, 0.08, (-hx + 0.05, -0.1, Z0 + 1.03), metal, (0, -1.24, 0), 28, bevel=0.02)
hull.cyl(0.37, 0.12, (-hx + 0.04, -0.1, Z0 + 1.03), paint, (0, -1.24, 0), 28, bevel=0.03, tone=0.8)
hull.cyl(0.13, 0.15, (-hx + 0.03, -0.1, Z0 + 1.05), glass, (0, -1.24, 0), 18)
for k in range(8):
    a = k * math.pi / 4
    hull.cyl(0.022, 0.11, (-hx + 0.05 - 0.13 * math.sin(a) * 0.95, -0.1 + 0.415 * math.cos(a), Z0 + 1.03 + 0.415 * math.sin(a) * 0.95), steel, (0, -1.24, 0), 8)

# roof kit: spine, sensor box, whip aerials, cable run
hull.box((0.5, 2.3, 0.14), (0, 0.55, Z0 + 2.09), char, (0, 0, 0), 0.04)
for k in range(5):
    hull.box((0.36, 0.26, 0.06), (0, -0.3 + k * 0.42, Z0 + 2.18), metal, (0, 0, 0), 0.015)
hull.box((0.44, 0.62, 0.24), (0.78, -0.55, Z0 + 2.13), paint, (0, 0, 0.0), 0.05, tone=0.1)
hull.cyl(0.085, 0.1, (0.78, -0.89, Z0 + 2.14), steel, (1.571, 0, 0), 14)
hull.cyl(0.068, 0.12, (0.78, -0.89, Z0 + 2.14), glass, (1.571, 0, 0), 14)
hull.tube([(0.78, -0.2, Z0 + 2.1), (0.78, 0.1, Z0 + 2.12), (0.55, 0.4, Z0 + 2.09), (0.26, 0.5, Z0 + 2.1)], 0.028, rubber, 8)
hull.tube([(0.68, -0.2, Z0 + 2.1), (0.66, 0.2, Z0 + 2.13), (0.5, 0.6, Z0 + 2.09), (0.26, 0.75, Z0 + 2.1)], 0.02, amber, 8)
hull.cyl(0.05, 0.12, (-0.95, 1.9, Z0 + 2.0), metal, n=12)
hull.tube([(-0.95, 1.9, Z0 + 2.0), (-0.97, 1.95, Z0 + 2.7), (-1.03, 2.12, Z0 + 3.35)], 0.012, char, 6)
hull.cyl(0.05, 0.1, (0.95, 2.25, Z0 + 1.88), metal, n=12)
hull.cyl(0.055, 0.09, (0.95, 2.25, Z0 + 1.97), beacon, n=12)
# belly lift nozzles
for x, y in ((-0.72, -0.9), (0.72, -0.9), (-0.72, 1.5), (0.72, 1.5)):
    hull.cyl(0.34, 0.12, (x, y, Z0 - 0.03), metal, n=24)
    hull.lathe([(0.15, -0.02), (0.2, -0.16), (0.3, -0.36), (0.31, -0.36), (0.22, -0.14), (0.17, 0.0)], (x, y, Z0 - 0.02), burnt, n=24)
    hull.cyl(0.15, 0.02, (x, y, Z0 - 0.1), flame, n=20)
# markings
M = Matrix.Translation((2.625, 0.0, Z0 + 1.02)) @ Euler((0, 0, 0)).to_matrix().to_4x4()
nq = [P(2, 1, 1), P(3, 1, 1), P(3, 2, 1), P(2, 2, 1)]
c = sum(nq, Vector()) / 4
up = ((nq[3] + nq[2]) - (nq[0] + nq[1])).normalized()
fwd = ((nq[1] + nq[2]) - (nq[0] + nq[3])).normalized()
nn = fwd.cross(up).normalized()
B = Matrix((fwd, up, nn)).transposed().to_4x4()
hull.text("MP-01", 0.34, Matrix.Translation(c + nn * 0.041 + up * 0.27 - fwd * 0.12) @ B, ink)
hull = hull.build(body, body.matrix_world.translation)

# ---- eye: the lamp the whole character hangs on ----
eye = Part("eye")
E = Vector((0, -3.74, Z0 + 0.80))
R = (math.pi / 2, 0, 0)
eye.lathe([(0.0, -0.05), (0.52, -0.05), (0.55, 0.02), (0.55, 0.22), (0.50, 0.29), (0.44, 0.29), (0.42, 0.22), (0.41, 0.06), (0.0, 0.06)], E, metal, R, 40)
eye.lathe([(0.36, 0.06), (0.385, 0.2), (0.35, 0.2), (0.27, 0.075)], E, steel, R, 40)
eye.lathe([(0.0, 0.10), (0.13, 0.095), (0.235, 0.075), (0.235, 0.06)], E, lamp, R, 32)
eye.lathe([(0.41, 0.14), (0.36, 0.215), (0.24, 0.265), (0.12, 0.285), (0.0, 0.29)], E, lens, R, 40)
for k in range(10):
    a = 2 * math.pi * k / 10
    eye.cyl(0.028, 0.03, E + Vector((0.485 * math.cos(a), -0.30, 0.485 * math.sin(a))), steel, R, 8)
# brow: a hooded visor, tilted so the machine looks a little worried
for k in range(9):
    a = math.radians(20 + k * 17.5)
    eye.box((0.215, 0.40, 0.05), E + Vector((0.60 * math.cos(a), -0.22, 0.60 * math.sin(a))), amber,
            (0, math.pi / 2 - a, 0), 0.012, tone=0.5)
eye = eye.build(body, E)

# whisker lamps either side of the eye
w = Part("whiskers")
for side in (1, -1):
    w.cyl(0.1, 0.14, (side * 0.80, -3.80, Z0 + 0.62), metal, R, 18, bevel=0.015)
    w.cyl(0.075, 0.155, (side * 0.80, -3.80, Z0 + 0.62), lamp, R, 16)
w = w.build(body, (0, -3.8, Z0 + 0.62))

# ---- dish: yaw post and tilting bowl ----
D = Vector((-0.55, 0.55, Z0 + 2.0))
yaw = empty("dish_yaw", D, body)
post = Part("dish_post")
post.cyl(0.2, 0.1, D + Vector((0, 0, 0.05)), char, n=24, bevel=0.02)
post.cyl(0.085, 0.66, D + Vector((0, 0, 0.38)), paint, n=18)
post.cyl(0.11, 0.07, D + Vector((0, 0, 0.3)), metal, n=18)
for side in (1, -1):
    post.box((0.05, 0.16, 0.3), D + Vector((side * 0.13, 0, 0.78)), metal, bevel=0.012)
post.cyl(0.04, 0.4, D + Vector((0, 0, 0.86)), steel, (0, math.pi / 2, 0), 12)
post.build(yaw, D)
T = D + Vector((0, 0, 0.86))
tilt = empty("dish_tilt", T, yaw)
bowl = Part("dish_bowl")
prof = [(0.0, 0.10)] + [(r, 0.10 + r * r * 0.42) for r in (0.16, 0.32, 0.48, 0.62, 0.72)] + [(0.745, 0.325)] + \
       [(r, 0.065 + r * r * 0.42) for r in (0.73, 0.62, 0.48, 0.32, 0.16)] + [(0.0, 0.065)]
bowl.lathe(prof, T, paint, R, 40, 0.75)
bowl.cyl(0.09, 0.16, T + Vector((0, 0.02, 0)), char, R, 18, bevel=0.015)
for k in range(3):
    a = 2 * math.pi * k / 3 + math.pi / 2
    bowl.tube([T + Vector((0.6 * math.cos(a), -0.27, 0.6 * math.sin(a))), T + Vector((0.05 * math.cos(a), -0.74, 0.05 * math.sin(a)))], 0.013, metal, 6)
bowl.cyl(0.07, 0.12, T + Vector((0, -0.76, 0)), amber, R, 16, 0.05, bevel=0.01)
for k in range(8):  # back ribs
    a = 2 * math.pi * k / 8
    d = Vector((math.cos(a), 0, math.sin(a)))
    bowl.tube([T + d * 0.1 + Vector((0, -0.05, 0)), T + d * 0.36 + Vector((0, -0.10, 0)), T + d * 0.64 + Vector((0, -0.215, 0))], 0.014, metal, 5)
bowl.build(tilt, T)

# ---- engine pods: stubby shoulders that swing down for lift-off ----
for side, tag in ((1, "R"), (-1, "L")):
    C = Vector((side * 2.98, 1.75, Z0 + 1.02))
    piv = empty("pod_" + tag, C, body)
    p = Part("podmesh_" + tag)
    ax = (-math.pi / 2, 0, 0)  # local +Z -> +Y (aft)
    p.lathe([(0.30, -1.02), (0.40, -1.10), (0.47, -1.06), (0.54, -0.86), (0.58, -0.5), (0.58, 0.45), (0.52, 0.72), (0.47, 0.80), (0.40, 0.80)], C, paint, ax, 32, 0.6)
    p.lathe([(0.0, -0.72), (0.30, -0.80), (0.30, -1.02)], C, under, ax, 32)
    for k in range(9):
        a = 2 * math.pi * k / 9
        p.box((0.3, 0.02, 0.09), C + Vector((0.16 * math.cos(a), -0.84, 0.16 * math.sin(a))), metal, (0.5, -a, 0))
    p.lathe([(0.0, -0.98), (0.05, -0.95), (0.09, -0.84), (0.09, -0.74)], C, steel, ax, 16)
    for yy, m in ((-0.62, char), (0.36, char), (0.02, amber)):
        w_ = 0.05 if m is char else 0.16
        p.lathe([(0.575, yy - w_ - 0.01), (0.598, yy - w_), (0.598, yy + w_), (0.575, yy + w_ + 0.01)], C, m, ax, 32, 0.5)
    p.lathe([(0.40, 0.78), (0.36, 0.86), (0.42, 1.12), (0.49, 1.34), (0.475, 1.345), (0.40, 1.12), (0.32, 0.86), (0.0, 0.84)], C, burnt, ax, 32)
    p.cyl(0.29, 0.02, C + Vector((0, 0.87, 0)), flame, R, 24)
    p.box((0.72, 0.5, 0.26), C - Vector((side * 0.62, 0, 0.02)), char, bevel=0.05)
    p.cyl(0.2, 0.2, C - Vector((side * 0.62, 0, 0.02)), metal, (0, math.pi / 2, 0), 20, bevel=0.02)
    p.tube([C + Vector((-side * 0.4, 0.38, 0.42)), C + Vector((-side * 0.62, 0.4, 0.52)), C + Vector((-side * 0.86, 0.36, 0.36))], 0.03, rubber, 8)
    p.build(piv, C)

# ---- legs: outer sleeve rides with the body, piston and foot stay planted ----
for tag, x, y, a in (("F", 0.0, -2.35, -math.pi / 2), ("L", -2.0, 1.15, math.pi), ("R", 2.0, 1.15, 0.0)):
    top = Z0 + (0.42 if tag == "F" else 0.45)
    out = Vector((math.cos(a), math.sin(a), 0))
    sl = Part("sleeve_" + tag)
    if tag != "F":
        sl.box((0.62, 0.62, 0.34), (x, y, top + 0.02), char, bevel=0.06)
    sl.cyl(0.2, 0.62, (x, y, top - 0.3), paint, n=24, bevel=0.02, tone=0.4)
    sl.cyl(0.235, 0.09, (x, y, top - 0.58), metal, n=24, bevel=0.015)
    sl.cyl(0.235, 0.07, (x, y, top - 0.14), metal, n=24, bevel=0.015)
    for k in (-1, 1):
        o2 = Vector((-out.y, out.x, 0)) * k * 0.62
        sl.tube([Vector((x, y, top - 0.5)) + o2 * 0.28, Vector((x, y, top - 0.02)) + o2 * 0.95 - out * 0.3], 0.045, metal, 8)
    sl.build(body, (x, y, top))
    ft = Part("foot_" + tag)
    ft.cyl(0.125, 1.35, (x, y, 0.42), steel, n=22)
    ft.cyl(0.17, 0.16, (x, y, -0.16), metal, n=22, bevel=0.02)
    ft.lathe([(0.0, -0.14), (0.2, -0.16), (0.5, -0.27), (0.6, -0.33), (0.63, -0.39), (0.6, -0.45), (0.0, -0.45)], (x, y, 0), rubber, n=32)
    ft.lathe([(0.19, -0.145), (0.46, -0.245), (0.45, -0.215), (0.19, -0.115)], (x, y, 0), amber, n=32, tone=0.5)
    for k in range(4):
        b = a + math.pi / 4 + k * math.pi / 2
        d = Vector((math.cos(b), math.sin(b), 0))
        ft.tube([Vector((x, y, -0.05)) + d * 0.12, Vector((x, y, -0.24)) + d * 0.42], 0.035, metal, 7)
    ft.build(root, (x, y, 0))

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
print("TRIS", tris(meshes), "PARTS", len(meshes))

world((0.42, 0.5, 0.58), 0.55)
g = Part("ground")
g.quad([(-60, -60, -0.02), (60, -60, -0.02), (60, 60, -0.02), (-60, 60, -0.02)], plain("sea", (0.02, 0.035, 0.04), 0.12))
g = g.build()
area((-8, -9, 7), (0, 0, 2), 5, 1500, (1.0, 0.93, 0.84))
area((10, 4, 6), (0, 0, 2), 4, 1100, (0.65, 0.8, 1.0))

if MODE == "look":
    tilt.rotation_euler.x = -0.35
    yaw.rotation_euler.z = 0.4
    camera((-6.8, -9.2, 2.6), (0.1, -0.5, 1.75), 46)
    shoot("probe_look_a.png", (1120, 700), 40)
    camera((8.5, -6.0, 3.8), (0, 0.2, 1.7), 46)
    shoot("probe_look_b.png", (1120, 700), 40)
    camera((-5.5, 9.5, 4.2), (0, 0.4, 1.7), 46)
    shoot("probe_look_c.png", (1120, 700), 32)
else:
    g.hide_render = True
    unwrap(meshes, 0.0012, 66, {"under": 0.3, "flame": 0.1, "glass": 0.15, "lens": 0.15, "lamp": 0.15, "beacon": 0.2})
    maps = bake_atlas(meshes, "probe", 2048, 1, 40, 8)
    swap_to_baked(meshes, baked_material("probe_mat", maps))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT, "blender", "probe_baked.blend"), compress=True)
    for o in list(bpy.context.scene.objects):
        if o.type in ("LIGHT", "CAMERA") or o == g:
            bpy.data.objects.remove(o)
    export("probe", 84)
