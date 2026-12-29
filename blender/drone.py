"""Solar long-endurance aircraft, built from the six-view reference sheet. Metres, nose toward -Y, wing span 11.7.
SY/SZ turn pixels of the enlarged side view into metres, TY/TX do the same for the top view.
Usage: run.sh drone.py [look|bake]"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
from lib import _n, _math, _mix, _image, _noise, _ramp

MODE = (args() or ["look"])[0]
reset(11)
X90, Y90 = (math.pi / 2, 0, 0), (0, math.pi / 2, 0)
SY = lambda px: (px - 120) * 0.004685 - 3.064
SZ = lambda py: (270 - py) * 0.004685
TY = lambda py: (py - 390) * 0.008959
TX = lambda dx: dx * 0.008959


def seams(m, vals, width=0.007, dark=0.62):
    """Panel gaps around the body: thin recessed lines at fixed stations."""
    t = m.node_tree
    b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    sep = _n(t, "ShaderNodeSeparateXYZ")
    t.links.new(_n(t, "ShaderNodeNewGeometry").outputs["Position"], sep.inputs[0])
    d = None
    for x in vals:
        e = _math(t, "ABSOLUTE", _math(t, "SUBTRACT", sep.outputs[1], x))
        d = e if d is None else _math(t, "MINIMUM", d, e)
    r = _n(t, "ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
    t.links.new(d, r.inputs[0])
    r.inputs[1].default_value, r.inputs[2].default_value = width * 0.4, width
    c = b.inputs["Base Color"].links[0].from_socket
    t.links.new(_mix(t, r.outputs[0], _mix(t, 1.0, c, (dark, dark, dark), "MULTIPLY"), c), b.inputs["Base Color"])
    bp = _n(t, "ShaderNodeBump")
    bp.inputs["Strength"].default_value, bp.inputs["Distance"].default_value = 0.8, 0.006
    t.links.new(r.outputs[0], bp.inputs["Height"])
    t.links.new(b.inputs["Normal"].links[0].from_socket, bp.inputs["Normal"])
    t.links.new(bp.outputs[0], b.inputs["Normal"])
    return m


def scuff(m, amount, big=1.5):
    """Patches where the slate paint has rubbed through to tan primer, clustered and streaked along the airflow."""
    t = m.node_tree
    b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    where = _ramp(t, _noise(t, big, 3, 0.5), 0.60 - amount * 0.22, 0.74 - amount * 0.12)
    grit = _ramp(t, _noise(t, 9.0, 12, 0.80, (1.5, 0.75, 1.5)), 0.555 - amount * 0.045, 0.63 - amount * 0.03)
    k = _math(t, "MULTIPLY", _math(t, "MULTIPLY", where, grit), 0.85, clamp=True)
    c = b.inputs["Base Color"].links[0].from_socket
    t.links.new(_mix(t, k, c, (0.150, 0.125, 0.078)), b.inputs["Base Color"])
    q = b.inputs["Roughness"].links[0].from_socket
    t.links.new(_math(t, "ADD", q, _math(t, "MULTIPLY", k, 0.25), clamp=True), b.inputs["Roughness"])
    return m


# ---------- materials: slate paint worn to a tan primer ----------
TAN = (0.215, 0.165, 0.085)
paint = dict(tone=0.05, wear_color=TAN, wear_metal=0.0, grime_color=(0.020, 0.019, 0.018), bump=0.06, bump_scale=60, edge=0.008)
hull = scuff(seams(surface("hull", (0.036, 0.0385, 0.047), 0.45, wear=0.12, grime=0.35, streak=0.22, color2=(0.028, 0.0295, 0.034), **paint), [-1.24, 0.56, 1.70, 2.80]), 0.3)
belly = scuff(seams(surface("belly", (0.026, 0.027, 0.030), 0.54, wear=0.42, grime=0.45, streak=0.30, color2=(0.021, 0.0215, 0.024), **paint), [-1.95, -1.14, 0.95, 1.95]), 0.75)
skin = scuff(surface("skin", (0.036, 0.0385, 0.047), 0.45, wear=0.10, grime=0.30, streak=0.16, color2=(0.029, 0.0305, 0.035), **paint), 0.2)
under = scuff(surface("under", (0.027, 0.028, 0.031), 0.55, wear=0.50, grime=0.40, streak=0.30, color2=(0.022, 0.0225, 0.025), **paint), 0.55)
keel = scuff(seams(surface("keel", (0.047, 0.049, 0.054), 0.52, wear=0.30, grime=0.40, streak=0.30, color2=(0.038, 0.039, 0.043), **paint), [-1.95, -1.14, 0.95, 1.95]), 0.6)
matte = surface("matte", (0.017, 0.0175, 0.019), 0.66, tone=0.1, grime=0.3, wear=0.1, wear_color=TAN, wear_metal=0.0, edge=0.005)
void = surface("void", (0.006, 0.006, 0.007), 0.85, tone=0.02, grime=0, edge=0.002)
burnt = surface("burnt", (0.070, 0.055, 0.045), 0.5, 0.8, tone=0.1, grime=0.5, edge=0.004)
line = surface("line", (0.007, 0.007, 0.008), 0.7, tone=0.02, grime=0, edge=0.001)
stitch = surface("stitch", (0.165, 0.135, 0.075), 0.6, tone=0.25, grime=0, edge=0.001)
frame = surface("frame", (0.47, 0.47, 0.46), 0.42, tone=0.06, grime=0.2, edge=0.001)
white = surface("white", (0.60, 0.60, 0.58), 0.5, tone=0.04, grime=0.25, streak=0.2, edge=0.001)
yellow = surface("yellow", (0.60, 0.335, 0.045), 0.5, tone=0.04, grime=0.2, edge=0.001)
grey = surface("grey", (0.13, 0.13, 0.14), 0.5, tone=0.04, grime=0, edge=0.001)
glass = plain("glass", (0.010, 0.012, 0.016), 0.05)
lens = plain("lens", (0.10, 0.12, 0.15), 0.08, 0.6)
red = plain("nav_red", (0.5, 0.02, 0.015), 0.15, 0, (1, 0.03, 0.02), 1.5)
green = plain("nav_green", (0.01, 0.35, 0.08), 0.15, 0, (0.03, 1, 0.2), 1.5)
optic = plain("optic", (0.30, 0.31, 0.33), 0.12)
strobe = plain("strobe", (0.7, 0.7, 0.68), 0.12)

root = empty("drone")
p = Part("airframe")


# ---------- body: measured outline, dome above a chine, flat keel below ----------
def curve(pts):
    """Monotone cubic through measured points, so the outline never overshoots."""
    x, y = np.array(pts, float).T
    h, d = np.diff(x), np.diff(y) / np.diff(x)
    m = np.concatenate([[d[0]], np.where(d[:-1] * d[1:] > 0, 2 * d[:-1] * d[1:] / np.where(d[:-1] + d[1:] == 0, 1, d[:-1] + d[1:]), 0), [d[-1]]])

    def f(q):
        i = int(np.clip(np.searchsorted(x, q) - 1, 0, len(h) - 1))
        t = min(max((q - x[i]) / h[i], 0), 1)
        return float((2 * t ** 3 - 3 * t * t + 1) * y[i] + (t ** 3 - 2 * t * t + t) * h[i] * m[i] + (3 * t * t - 2 * t ** 3) * y[i + 1] + (t ** 3 - t * t) * h[i] * m[i + 1])
    return f


side = lambda rows: curve([(SY(a), SZ(b)) for a, b in rows])
TOP = side([(120, 290), (124, 284), (132, 274), (150, 253), (175, 231), (200, 213), (230, 197), (260, 185), (300, 177), (340, 175), (380, 178), (420, 186), (460, 196), (500, 206), (540, 213), (590, 217), (700, 218), (1130, 219), (1220, 223), (1300, 230), (1360, 237), (1400, 245)])
BOT = side([(120, 294), (124, 303), (132, 317), (150, 333), (175, 343), (210, 348), (300, 350), (400, 350), (470, 350), (530, 346), (600, 337), (660, 333), (900, 333), (1000, 332), (1100, 330), (1200, 325), (1290, 315), (1350, 303), (1400, 291)])
CHI = side([(120, 292), (150, 296), (200, 299), (400, 301), (700, 304), (1100, 304), (1250, 298), (1330, 288), (1400, 274)])
WID = curve([(TY(a), TX(b)) for a, b in ((48, 4), (49, 8.5), (50.5, 12), (52, 14.3), (54, 16.8), (56, 19), (60, 23.3), (64, 27.2), (80, 37.2), (90, 42), (110, 49), (130, 53), (160, 54.5), (176, 54), (192, 52.3), (208, 51), (240, 49), (272, 47), (300, 46), (480, 44.5), (590, 44), (620, 42.5), (660, 40), (690, 35.5), (704, 31.5), (712, 27.5), (716, 22))])
END = TY(716)


def half_section(y):
    """Right half, crown to keel."""
    t, b, c, w = TOP(y), BOT(y), CHI(y), WID(y)
    c = min(max(c, b + 0.15 * (t - b)), t - 0.3 * (t - b))
    zm, out = c + 0.12 * (t - c), []
    for k in range(10):
        a = math.pi / 2 * k / 9
        out.append((w * math.sin(a), zm + (t - zm) * max(math.cos(a), 0)))
    for k in (0.5, 1.0):
        out.append((w * (1 - 0.035 * k * k), zm + (c - zm) * k))
    w2 = w * 0.965
    for fx, fz in ((0.94, 0.35), (0.85, 0.66), (0.74, 0.87), (0.64, 0.97), (0.53, 1.0), (0.25, 1.0), (0.0, 1.0)):
        out.append((w2 * fx, c + (b - c) * fz))
    return out


def hull_at(y, z=None, x=None):
    """Surface point on the +X side at a height, or on the crown at an offset."""
    pts = half_section(y)
    k = 1 if z is not None else 0
    v = z if z is not None else x
    for a, b in zip(pts, pts[1:]):
        if min(a[k], b[k]) <= v <= max(a[k], b[k]) and a[k] != b[k]:
            t = (v - a[k]) / (b[k] - a[k])
            return Vector((a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t))
    return Vector((pts[9][0], y, pts[9][1]))


def hull_n(y, z=None, x=None):
    f = lambda dy, d: hull_at(y + dy, None if z is None else z + d, None if x is None else x + d)
    n = (f(0.02, 0) - f(-0.02, 0)).cross(f(0, 0.01) - f(0, -0.01)).normalized()
    return n if n.dot(Vector((1, 0, 0) if z is not None else (0, 0, 1))) > 0 else -n


def loft(rings, mats, caps=(True, True), smooth=True):
    """Closed skin through rings of world points. mats: one per gap, or one for all."""
    vs = [[p.bm.verts.new(q) for q in r] for r in rings]
    n = len(vs[0])
    for i, (a, b) in enumerate(zip(vs, vs[1:])):
        fs = [p.bm.faces.new((a[k], b[k], b[(k + 1) % n], a[(k + 1) % n])) for k in range(n)]
        p.paint(fs, mats[i] if isinstance(mats, list) else mats, 0.5, smooth)
    for on, r, m in ((caps[0], vs[0], 0), (caps[1], vs[-1], -1)):
        if on:
            p.paint([p.bm.faces.new(r)], mats[m] if isinstance(mats, list) else mats, 0.5)
    return vs


nose = [TY(48) + v for v in (0.0, 0.010, 0.026, 0.050, 0.085, 0.13, 0.20, 0.29, 0.40, 0.53, 0.68, 0.84)]
ys = nose + list(np.linspace(TY(48) + 1.0, 2.55, 26)) + [2.64, 2.72, 2.79, 2.85, 2.89, END]
rings = []
for y in ys:
    h = half_section(y)
    rings.append([(x, y, z) for x, z in h] + [(-x, y, z) for x, z in h[-2:0:-1]])
vs = loft(rings, hull)
N, C = len(vs[0]), 11  # C = chine index in the half section
for a, b in zip(vs, vs[1:]):
    for k in (C, N - C):
        p.bm.edges.get((a[k], b[k])).smooth = False
p.bm.faces.ensure_lookup_table()
idx = {v: k for r in vs for k, v in enumerate(r)}
low = [f for f in p.bm.faces if len(f.verts) == 4 and all(C <= idx[v] <= N - C for v in f.verts)]
p.paint(low, belly, 0.5, True)
p.paint([f for f in low if all(C + 4 <= idx[v] <= N - C - 4 for v in f.verts)], keel, 0.5, True)


def oval(c, L, hw, hh, mat, n=16, m=12, power=0.8, sink=0.0):
    """Streamlined pod along Y."""
    c, rs = Vector(c), []
    for i in range(m + 1):
        u = -1 + 2 * i / m
        r = max(1 - u * u, 0.0006) ** power
        rs.append([c + Vector((hw * r * math.cos(a), L * u, hh * r * math.sin(a) - sink * u)) for a in (2 * math.pi * k / n for k in range(n))])
    loft(rs, mat)


def prism(lo, hi, mat):
    """Solid between two matching outlines."""
    loft([lo, hi], mat, smooth=False)


# ---------- wings ----------
def foil(c, thick, camber=0.022):
    t = 5 * thick * (0.2969 * math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4)
    return camber * (1 - (2 * c - 0.8) ** 2 / 1.44), t


TIP = TX(652)


def wing_at(s, x, c, top=True, lift=0.0):
    k = (x - 0.45) / (TIP - 0.45)
    f = min(max((0.58 - x) / 0.22, 0), 1)
    f = f * f * (3 - 2 * f)
    r = max((x - TIP + 0.14) / 0.14, 0)
    le = TY(325) + 0.332 * k - 0.05 * f + 0.07 * r ** 2.5
    te = TY(462) - 0.340 * k + 0.05 * f - 0.03 * r ** 2.5
    ch = te - le
    yc, yt = foil(c, (0.128 - 0.022 * k) * (1 + 0.50 * f) * (1 - 0.35 * r ** 3))
    z = -0.115 + 0.155 * k + 0.03 * (0.5 - c) * ch + (yc + (yt if top else -yt)) * ch + (lift if top else -lift)
    return Vector((s * x, le + c * ch, z))


CS = [0.5 - 0.5 * math.cos(math.pi * i / 12) for i in range(13)]
XS = [0.24, 0.36, 0.41, 0.46, 0.51, 0.56, 0.62, 1.1, 1.7, 2.5, 3.3, 4.1, 4.9, 5.4, TIP - 0.14, TIP - 0.08, TIP - 0.04, TIP - 0.02, TIP]
for s in (1, -1):
    rs = [[wing_at(s, x, c) for c in CS] + [wing_at(s, x, c, False) for c in CS[-2:0:-1]] for x in XS]
    first = len(p.bm.faces)
    vs = loft(rs, skin)
    p.bm.faces.ensure_lookup_table()
    idx = {v: k for r in vs for k, v in enumerate(r)}
    m = len(vs[0])
    p.paint([f for f in list(p.bm.faces)[first:] if len(f.verts) == 4 and all(idx[v] >= 12 or idx[v] == 0 for v in f.verts)], under, 0.5, True)
    # stores pylon and slim hinge fairings under the wing
    for dx, c, L, hw, hh in ((201, 0.47, 0.40, 0.056, 0.036), (336, 0.62, 0.22, 0.024, 0.036), (458, 0.60, 0.20, 0.022, 0.032)):
        q = wing_at(s, TX(dx), c, False)
        oval(q - Vector((0, 0, hh * 0.45)), L, hw, hh, under if dx > 210 else matte, 10, 10, 0.5)
    for k in (-0.24, -0.08, 0.08, 0.24):
        q = wing_at(s, TX(201), 0.47 + k, False)
        p.cyl(0.012, 0.016, (q.x, q.y, q.z - 0.050), grey, n=8)
    # tip lights
    q = wing_at(s, TIP, 0.35)
    for dy, mat in ((-0.028, red if s > 0 else green), (0.028, strobe)):
        oval((q.x + s * 0.004, q.y + dy, q.z - 0.030), 0.024, 0.011, 0.013, mat, 8, 6, 0.5)

# ---------- butterfly tail ----------
RT, TT = Vector((0.37, 0, -0.01)), Vector((TX(176), 0, 0.90))
FN = Vector((-(TT - RT).z, 0, (TT - RT).x)).normalized()


def fin_at(s, k, c, top=True, lift=0.0):
    r = max((k - 0.95) / 0.05, 0)
    le = 2.04 + (2.53 - 2.04) * k + 0.015 * r * r
    te = 2.80 + (2.90 - 2.80) * k - 0.01 * r * r
    ch = te - le
    _, yt = foil(c, 0.108 * (1 - 0.4 * r * r), 0)
    q = RT.lerp(TT, k) + FN * ((yt if top else -yt) * ch + (lift if top else -lift))
    return Vector((s * q.x, le + c * ch, q.z))


for s in (1, -1):
    rs = [[fin_at(s, k, c) for c in CS] + [fin_at(s, k, c, False) for c in CS[-2:0:-1]] for k in (-0.16, 0.0, 0.25, 0.5, 0.75, 0.95, 0.985, 1.0)]
    loft(rs, skin)
    for k in (0.25, 0.52):
        oval(fin_at(s, k, 0.70, False), 0.085, 0.011, 0.014, matte, 8, 8, 0.6)

# ---------- side pods, with the shadowed scoop behind them ----------
for s in (1, -1):
    oval((s * 0.402, -0.91, 0.012), 0.555, 0.074, 0.126, hull, 20, 16, 0.52, -0.006)
    oval((s * 0.350, -0.52, 0.068), 0.19, 0.062, 0.062, void, 16, 10, 0.6)


# ---------- engine nacelle: intake and exhaust are real hollows ----------
def sq(y, hw, lo, hi, tilt=0.0, e=2.1, n=24):
    out = []
    for k in range(n):
        a = 2 * math.pi * k / n
        c, q = math.cos(a), math.sin(a)
        out.append((hw * math.copysign(abs(c) ** (2 / e), c), y + tilt * q, (lo + hi) / 2 + (hi - lo) / 2 * math.copysign(abs(q) ** (2 / e), q)))
    return out


NAC = [(2.00, 0.105, 0.272, 0.345), (1.76, 0.142, 0.272, 0.372, 0.015), (1.660, 0.158, 0.264, 0.377, 0.019), (1.640, 0.166, 0.258, 0.383, 0.020), (1.660, 0.174, 0.248, 0.392, 0.019), (1.76, 0.186, 0.236, 0.405, 0.010),
       (1.92, 0.196, 0.205, 0.411), (2.15, 0.196, 0.150, 0.392), (2.42, 0.182, 0.110, 0.342), (2.62, 0.162, 0.100, 0.300), (2.780, 0.140, 0.108, 0.264), (2.785, 0.122, 0.124, 0.252), (2.64, 0.106, 0.138, 0.242)]
loft([sq(*a) for a in NAC], [void, void, matte, matte, hull, hull, hull, hull, hull, matte, burnt, void])
# tail cone with its small outlet
loft([[(hw * math.cos(a), END + dy, 0.014 - 0.02 * dy + hh * math.sin(a)) for a in (2 * math.pi * k / 24 for k in range(24))] for dy, hw, hh in
      ((-0.04, 0.176, 0.111), (0.036, 0.166, 0.110), (0.09, 0.156, 0.106), (0.143, 0.143, 0.098), (0.197, 0.124, 0.083), (0.251, 0.096, 0.064), (0.286, 0.066, 0.052), (0.292, 0.058, 0.045))], hull)

p.lathe([(0.060, 0.0), (0.054, 0.012), (0.044, 0.006), (0.042, -0.04), (0.0, -0.04)], (0, END + 0.288, 0.008), void, (-math.pi / 2, 0, 0), 20)
p.lathe([(0.024, -0.04), (0.022, 0.018), (0.0, 0.056)], (0, END + 0.288, 0.008), matte, (-math.pi / 2, 0, 0), 14)

# ---------- aerials on the back ----------
y, z = -0.72, TOP(-0.72) - 0.01
prism([(-0.014, y - 0.08, z), (0.014, y - 0.08, z), (0.010, y + 0.075, z), (-0.010, y + 0.075, z)], [(-0.012, y - 0.005, z + 0.14), (0.012, y - 0.005, z + 0.14), (0.010, y + 0.115, z + 0.14), (-0.010, y + 0.115, z + 0.14)], matte)
p.box((0.050, 0.185, 0.012), (0, y + 0.055, z + 0.146), matte, bevel=0.004)
p.lathe([(0.0, 0.028), (0.024, 0.020), (0.032, 0.0)], (0, -0.24, TOP(-0.24) - 0.004), matte, n=12)
p.lathe([(0.0, 0.074), (0.036, 0.069), (0.064, 0.052), (0.080, 0.028), (0.088, 0.008), (0.112, 0.003), (0.114, -0.010)], (0, 0.80, TOP(0.80)), matte, n=22)
y, z = 1.13, TOP(1.13) - 0.01
prism([(-0.012, y - 0.05, z), (0.012, y - 0.05, z), (0.008, y + 0.045, z), (-0.008, y + 0.045, z)], [(-0.008, y - 0.005, z + 0.085), (0.008, y - 0.005, z + 0.085), (0.006, y + 0.045, z + 0.085), (-0.006, y + 0.045, z + 0.085)], matte)

# ---------- belly: nose window, camera bay, radome, vents, keel fin ----------
def keel_at(x, y, lift=0.0):
    """Point on the underside of the body."""
    pts = half_section(y)[C:]
    for a, b in zip(pts, pts[1:]):
        if b[0] <= abs(x) <= a[0] and a[0] != b[0]:
            return Vector((x, y, a[1] + (b[1] - a[1]) * (abs(x) - a[0]) / (b[0] - a[0]) - lift))
    return Vector((x, y, pts[-1][1] - lift))


def patch(y0, radii, mats, n=30):
    """Flush round window that follows the skin."""
    at = lambda q, lift, a: keel_at(q * math.cos(a), y0 + 0.82 * q * math.sin(a), lift)
    vs = [[p.bm.verts.new(at(q, l, 2 * math.pi * k / n)) for k in range(n)] for q, l in radii]
    for a, b, mt in zip(vs, vs[1:], mats):
        p.paint([p.bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k])) for k in range(n)], mt, 0.5, True)
    p.paint([p.bm.faces.new(vs[-1])], mats[-1], 0.5, True)


patch(-2.935, [(0.139, 0.001), (0.134, 0.007), (0.122, 0.006), (0.116, 0.003), (0.06, 0.004)], [matte, matte, void, void])


def rounded(hx, hy, r, n=6):
    """Rounded rectangle, anticlockwise."""
    return [(cx * (hx - r) + r * math.cos(a0 + math.pi / 2 * k / n), cy * (hy - r) + r * math.sin(a0 + math.pi / 2 * k / n))
            for cx, cy, a0 in ((1, 1, 0), (-1, 1, math.pi / 2), (-1, -1, math.pi), (1, -1, 1.5 * math.pi)) for k in range(n + 1)]


# camera bay: rounded frame, dark well, drum turret with its square optic
yb, zk = TY(138.5), BOT(TY(138.5))
loop = [(x, yb + y, zk - 0.002) for x, y in rounded(0.160, 0.207, 0.062)]
p.tube(loop + loop[:1], 0.020, matte, 8)
prism([(x, yb + y, zk + 0.02) for x, y in rounded(0.152, 0.199, 0.058)], [(x, yb + y, zk - 0.004) for x, y in rounded(0.152, 0.199, 0.058)], void)
p.cyl(0.128, 0.225, (0, yb + 0.012, zk + 0.048), matte, Y90, 32, bevel=0.012)
for hw, half, q, mt in ((0.098, 0.60, 0.1285, void), (0.086, 0.50, 0.1300, optic)):
    vs = [[p.bm.verts.new((x, yb + 0.012 - q * math.sin(a), zk + 0.048 - q * math.cos(a))) for x in (-hw, hw)] for a in np.linspace(0.2 - half, 0.2 + half, 9)]
    p.paint([p.bm.faces.new((a[0], a[1], b[1], b[0])) for a, b in zip(vs, vs[1:])], mt, 0.5, True)
# radome: oval blister on a thin collar
yr, zk = TY(221), BOT(TY(221))
loft([[(0.193 * k * math.cos(a), yr + 0.235 * k * math.sin(a), zk + z) for a in (2 * math.pi * i / 32 for i in range(32))] for k, z in
      ((1.0, 0.03), (1.0, -0.004), (0.95, -0.010), (0.90, -0.030), (0.78, -0.056), (0.60, -0.074), (0.38, -0.084), (0.15, -0.088), (0.01, -0.089))], belly)
for s in (1, -1):
    y0, zk = TY(434), BOT(0.4)
    st = [(0.072 * math.cos(a), (0.215 if math.sin(a) >= 0 else -0.215) + 0.072 * math.sin(a)) for a in (math.pi * k / 8 for k in range(17)) if True][:-1]
    loop = [(s * 0.186 + a, y0 + b, zk + 0.001) for a, b in st]
    p.tube(loop + loop[:1], 0.011, matte, 6)
    prism([(a, b, zk + 0.01) for a, b, _ in loop], [(a, b, zk - 0.004) for a, b, _ in loop], void)
    for k in range(9):
        p.box((0.125, 0.012, 0.012), (s * 0.186, y0 - 0.20 + k * 0.05, zk - 0.002), grey, (0.6, 0, 0))
    for x, py in ((25, 523), (17, 565)):
        p.box((0.028, 0.070, 0.030), (s * TX(x), TY(py), BOT(TY(py)) - 0.008), matte, bevel=0.008)
# keel: a low strake, then the short clipped fin the side view shows
for (ya, yb, yc, yd), da, db, w in (((2.06, 2.12, 2.72, 2.73), 0.018, 0.024, 0.010), ((2.38, 2.47, 2.665, 2.675), 0.088, 0.092, 0.013)):
    prism([(-w, ya, BOT(ya) + 0.02), (w, ya, BOT(ya) + 0.02), (w, yd, BOT(yd) + 0.02), (-w, yd, BOT(yd) + 0.02)],
          [(-w * 0.7, yb, BOT(yb) - da), (w * 0.7, yb, BOT(yb) - da), (w * 0.7, yc, BOT(yc) - db), (-w * 0.7, yc, BOT(yc) - db)], matte)
for y, x in ((SY(533), 0.0), (SY(1161), 0.0), (SY(1383), 0.0)):
    p.cyl(0.018, 0.07, (x, min(y, 2.8), BOT(min(y, 2.8)) - 0.025), matte, n=10, bevel=0.004)
bmesh.ops.recalc_face_normals(p.bm, faces=p.bm.faces)


# ---------- thin surface details: seams, rivet lines, frames, markings ----------
def leaf(pts, mat, out):
    f = p.quad(pts, mat, None)
    f.normal_update()
    if f.normal.dot(out) < 0:
        f.normal_flip()


def stroke(pts, w, mat, n, dash=None):
    """Ribbon along surface points; dash = (on, pitch) breaks it into rivets."""
    if dash:
        d = [0]
        for a, b in zip(pts, pts[1:]):
            d.append(d[-1] + (b - a).length)
        q = lambda v: next((a.lerp(b, (v - u) / max(w_ - u, 1e-6)) for a, b, u, w_ in zip(pts, pts[1:], d, d[1:]) if u <= v <= w_), pts[-1])
        segs = [(q(v), q(v + dash[0])) for v in np.arange(0, d[-1] - dash[0], dash[1])]
    else:
        segs = list(zip(pts, pts[1:]))
    for i, (a, b) in enumerate(segs):
        if (b - a).length < 1e-4:
            continue
        nn = n(i / max(len(segs) - 1, 1)) if callable(n) else n
        e = (b - a).cross(nn).normalized() * w / 2
        leaf((a - e, b - e, b + e, a + e), mat, nn)


def flank(rows, s, mat, w=0.008, dash=(0.020, 0.044), lift=0.003, step=0.03):
    """Line over the side of the body through (y, z) points."""
    pts = []
    for (y0, z0), (y1, z1) in zip(rows, rows[1:]):
        k = max(1, int(math.hypot(y1 - y0, z1 - z0) / step))
        pts += [(y0 + (y1 - y0) * i / k, z0 + (z1 - z0) * i / k) for i in range(k)]
    pts.append(rows[-1])
    f = Vector((s, 1, 1))
    ns = [hull_n(y, z) * f for y, z in pts]
    stroke([hull_at(y, z) * f + n * lift for (y, z), n in zip(pts, ns)], w, mat, lambda k: ns[min(int(k * len(ns)), len(ns) - 1)], dash)


def crown(rows, mat, w=0.008, dash=(0.020, 0.044), lift=0.003):
    pts = []
    for y, x in rows:
        q, n = hull_at(y, x=abs(x)), hull_n(y, x=abs(x))
        if x < 0:
            q.x, n.x = -q.x, -n.x
        pts.append(q + n * lift)
    stroke(pts, w, mat, Vector((0, 0, 1)), dash)


for s in (1, -1):
    # curved joint sweeping from the nose up to the neck
    j = side([(140, 268), (190, 268), (240, 271), (300, 281), (340, 283), (390, 274), (440, 259), (490, 240), (512, 226)])
    flank([(y, j(y)) for y in np.linspace(SY(142), SY(512), 34)], s, stitch)
    for a, b, c, d in ((1085, 1131, 257, 292), (1183, 1209, 262, 290)):
        flank([(SY(a), SZ(c)), (SY(b), SZ(c)), (SY(b), SZ(d)), (SY(a), SZ(d)), (SY(a), SZ(c))], s, stitch)
    for a, b in ((770, 890), (1000, 1120)):
        flank([(SY(a), SZ(240)), (SY(b), SZ(240))], s, stitch)
    crown([(y, s * 0.27) for y in np.linspace(-0.75, 1.55, 26)], stitch, 0.005, dash=(0.014, 0.11))
    flank([(y, CHI(y) - 0.012) for y in np.linspace(-2.2, 1.9, 40)], s, line, 0.009, None)
    for a, b, c, d in ((1100, 1170, 306, 321), (400, 470, 312, 338)):
        flank([(SY(a), SZ(c)), (SY(b), SZ(c)), (SY(b), SZ(d)), (SY(a), SZ(d)), (SY(a), SZ(c))], s, line, 0.007, None)
crown([(-1.235, x) for x in np.linspace(-0.36, 0.36, 26)], stitch)


def wing_line(s, rows, top, mat=line, w=0.011, dash=None):
    pts = []
    for (x0, c0), (x1, c1) in zip(rows, rows[1:]):
        k = max(2, int(abs(x1 - x0) / 0.35) + int(abs(c1 - c0) / 0.12))
        pts += [wing_at(s, x0 + (x1 - x0) * i / k, c0 + (c1 - c0) * i / k, top, 0.003) for i in range(k)]
    pts.append(wing_at(s, *rows[-1], top, 0.003))
    stroke(pts, w, mat, Vector((0, 0, 1 if top else -1)), dash)


cells = bpy.data.meshes.new("cells")
cv, cf, cu = [], [], []


def solar(s, d0, d1, c0, c1, nx, ny):
    """Panel laid on the wing, its cells tiled from one small texture, inside a pale frame."""
    x0, x1 = TX(d0), TX(d1)
    X, Cc = np.linspace(x0, x1, 5), np.linspace(c0, c1, 7)
    base = len(cv)
    for i, x in enumerate(X):
        for j, c in enumerate(Cc):
            cv.append(tuple(wing_at(s, x, c, True, 0.006)))
    for i in range(4):
        for j in range(6):
            q = [base + i * 7 + j, base + (i + 1) * 7 + j, base + (i + 1) * 7 + j + 1, base + i * 7 + j + 1]
            uv = [(a / 4 * nx / 4, b / 6 * ny / 4) for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
            cf.append(q if s > 0 else q[::-1])
            cu.extend(uv if s > 0 else uv[::-1])
    up = Vector((0, 0, 1))
    for c in (c0, c1):
        stroke([wing_at(s, x, c, True, 0.009) for x in np.linspace(x0 - 0.012, x1 + 0.012, 7)], 0.019, frame, up)
    for x in (x0, x1):
        stroke([wing_at(s, x, c, True, 0.009) for c in Cc], 0.019, frame, up)


for s in (1, -1):
    solar(s, 62, 222, 0.075, 0.945, 11, 8)
    solar(s, 227, 377, 0.075, 0.925, 10, 7)
    solar(s, 383, 495, 0.085, 0.700, 8, 4)
    solar(s, 500, 616, 0.090, 0.715, 8, 3)
    wing_line(s, [(TX(383), 0.77), (TX(622), 0.77), (TX(622), 0.99)], True)
    wing_line(s, [(TX(624), 0.03), (TX(624), 0.99)], True)
    # underside: flap, aileron, spar joints, and the bottle-shaped gear door
    wing_line(s, [(TX(66), 0.735), (TX(168), 0.755), (TX(395), 0.79), (TX(612), 0.77), (TX(612), 0.98)], False)
    for d in (66, 201, 395):
        wing_line(s, [(TX(d), 0.75 if d > 66 else 0.02), (TX(d), 0.98)], False)
    door = [(62, 0.40), (84, 0.40), (108, 0.51), (168, 0.51), (168, 0.60), (108, 0.60), (84, 0.70), (62, 0.70), (62, 0.40)]
    wing_line(s, [(TX(a), b) for a, b in door], False)
    # tail hinge lines
    for top in (True, False):
        nn = FN * Vector((s, 1, 1)) * (1 if top else -1)
        stroke([fin_at(s, k, 0.73 - 0.15 * k, top, 0.003) for k in np.linspace(0.06, 0.92, 8)], 0.010, line, nn)
        for k in (0.06, 0.92):
            stroke([fin_at(s, k, c, top, 0.003) for c in (0.73 - 0.15 * k, 0.86, 0.985)], 0.010, line, nn)
        if top:
            stroke([fin_at(s, k, 0.69 - 0.15 * k, top, 0.003) for k in np.linspace(0.06, 0.92, 8)], 0.007, stitch, nn, (0.02, 0.06))


def mark(verts2d, faces, y0, z0, s, mat, lift):
    """Lay a flat outline (u along the body, v up) onto the side of the hull."""
    vs = []
    for u, v in verts2d:
        y, z = y0 + s * u, z0 + v
        f = Vector((s, 1, 1))
        vs.append(p.bm.verts.new(hull_at(y, z) * f + hull_n(y, z) * f * lift))
    fs = []
    for q in faces:
        if len(set(q)) > 2 and p.bm.faces.get([vs[i] for i in q]) is None:
            fs.append(p.bm.faces.new([vs[i] for i in q]))
    for f in fs:
        f.normal_update()
        if f.normal.x * s < 0:
            f.normal_flip()
    p.paint(fs, mat, 0.5, True)


def digits(txt, size):
    cu_ = bpy.data.curves.new("t", "FONT")
    for f in ("arialbd.ttf", "bahnschrift.ttf"):
        path = os.path.join(os.environ.get("WINDIR", "C:/Windows"), "Fonts", f)
        if os.path.exists(path):
            cu_.font = bpy.data.fonts.load(path)
            break
    cu_.body, cu_.size, cu_.align_x, cu_.align_y, cu_.resolution_u, cu_.space_character = txt, size, "CENTER", "CENTER", 3, 1.2
    ob = bpy.data.objects.new("t", cu_)
    me = bpy.data.meshes.new_from_object(ob)
    b = bmesh.new()
    b.from_mesh(me)
    # small triangles, so the digits bend with the hull instead of cutting into it
    bmesh.ops.triangulate(b, faces=b.faces)
    for _ in range(3):
        long = [e for e in b.edges if e.calc_length() > 0.03]
        if long:
            bmesh.ops.subdivide_edges(b, edges=long, cuts=1)
            bmesh.ops.triangulate(b, faces=b.faces)
    b.verts.index_update()
    r = [(v.co.x, v.co.y) for v in b.verts], [[v.index for v in f.verts] for f in b.faces]
    b.free()
    bpy.data.objects.remove(ob)
    return r


def ring(r0, r1, n=28):
    v = [(r * math.cos(2 * math.pi * k / n), r * math.sin(2 * math.pi * k / n)) for r in (r0, r1) for k in range(n)]
    return v, [(k, (k + 1) % n, n + (k + 1) % n, n + k) for k in range(n)]


num = digits("2493", 0.182)
for s in (1, -1):
    mark(*num, -2.195, 0.252, s, white, 0.005)
    for r0, r1, m in ((0.066, 0.096, yellow), (0.034, 0.067, white), (0.001, 0.035, grey)):
        mark(*ring(r0, r1), -2.195, 0.086, s, m, 0.004)
air = p.build(root, (0, 0, 0), fix=False)

cells.from_pydata(cv, [], cf)
uvl = cells.uv_layers.new(name="UVMap")
for i, uv in enumerate(cu):
    uvl.data[i].uv = uv
R = 512
g = (np.mgrid[0:R, 0:R] + 0.5) / R * 4
fy, fx = g[0] % 1, g[1] % 1
ex, ey = np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy)
tone = np.random.default_rng(4).uniform(0.88, 1.14, (4, 4))[g[0].astype(int), g[1].astype(int)]
px = np.array([0.098, 0.106, 0.142])[None, None] * tone[..., None] * (1 + 0.10 * (fy - 0.5))[..., None]
bus = np.minimum.reduce([abs(fx - a) for a in (0.25, 0.5, 0.75)]) < 0.016
px = np.where(bus[..., None], px * 1.75, px)
px = np.where((np.minimum(ex, ey) < 0.022)[..., None], (0.34, 0.355, 0.39), px)
px = np.where((ex + ey < 0.115)[..., None], (0.70, 0.71, 0.72), px)
im = _image("cell", R, True)
im.pixels.foreach_set(np.dstack([px, np.ones((R, R))]).astype(np.float32).ravel())
im.update()
im.pack()
sol = plain("solar", (0.02, 0.02, 0.03), 0.17)
t = sol.node_tree
b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
t.links.new(_n(t, "ShaderNodeTexImage", image=im).outputs[0], b.inputs["Base Color"])
t.nodes.active = b
cells.materials.append(sol)
cells.polygons.foreach_set("use_smooth", [True] * len(cells.polygons))
co = bpy.data.objects.new("cells", cells)
bpy.context.scene.collection.objects.link(co)
co.parent = root
print("TRIS", tris([air, co]))


# ---------- pictures: the reference's six views, then three free ones ----------
def stills(tag, free=True):
    s = bpy.context.scene
    world((0.80, 0.82, 0.84), 0.55)
    l = bpy.data.lights.new("sun", "SUN")
    l.energy, l.angle = 2.6, 0.25
    sun = bpy.data.objects.new("sun", l)
    s.collection.objects.link(sun)
    sun.rotation_euler = (0.35, 0.25, 0.4)
    c = camera((0, 0, 9), (0, 0, 0), 50)
    c.data.type = "ORTHO"
    # frame each picture exactly like the matching crop of the sheet
    K, S = 0.008959, 0.004685
    for name, loc, rot, w, res in (
        ("left", (13.6, -0.30, 0.753), (math.pi / 2, 0, math.pi / 2), 1600 * S, (1600, 450)),
        ("right", (-13.6, -0.30, 0.753), (math.pi / 2, 0, -math.pi / 2), 1600 * S, (1600, 450)),
        ("top", (0, TY(394), 9), (0, 0, math.pi), 1400 * K, (1400, 788)),
        ("bottom", (0, TY(394), -9), (math.pi, 0, 0), 1400 * K, (1400, 788))):
        c.location, c.rotation_euler, c.data.ortho_scale = loc, rot, w
        flat = name in ("top", "bottom")
        c.data.type, c.data.lens, c.data.shift_y = ("ORTHO", 50, 0) if flat else ("PERSP", 36 * 13.6 / w, (SZ(225) - 0.753) / w)
        c.data.shift_x = 0 if flat else (SY(800) + 0.30) / w * (1 if name == "left" else -1)
        sun.rotation_euler = (math.pi - 0.35, 0.25, 0) if name == "bottom" else (0.35, 0.25, 0.4)
        shoot(f"{tag}_{name}.png", res, 24)
    sun.rotation_euler = (0.35, 0.25, 0.4)
    bpy.data.objects.remove(c)
    # The floor lines of the sheet meet 117 px above the middle of an 1800 px wide frame: that is the eye level.
    away, up = 18.2, 1.19
    for name, d in (("front", -1), ("rear", 1)):
        c = camera((0, away * d, up), (0, 0, up), 36 * away / 12.52)
        c.data.shift_y = -117 / 1800
        shoot(f"{tag}_{name}.png", (1400, 392), 24)
        bpy.data.objects.remove(c)
    if free:
        for i, (loc, to, L) in enumerate([((-5.2, -6.6, 2.4), (0, -0.4, 0), 45), ((-2.4, -5.2, -1.5), (0, -1.1, 0), 45), ((4.6, 7.0, 3.0), (0, 0.9, 0.1), 45)]):
            c = camera(loc, to, L)
            shoot(f"{tag}_{i}.png", (1100, 620), 32)
            bpy.data.objects.remove(c)


if MODE == "look":
    stills("uav")
else:
    unwrap([air], 0.0012, scale={k: 0.03 for k in ("glass", "lens", "nav_red", "nav_green", "strobe")})
    maps = bake_atlas([air], "drone", 2048, 1, 32, 8, 0.9)
    swap_to_baked([air], baked_material("drone_mat", maps))
    export("drone", 84)
    if "still" in args():
        stills("uav_baked")
