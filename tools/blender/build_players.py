# Last Ball Legends - player models, built in Blender.
# Run:  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/build_players.py
# Writes public/models/players.glb:
#   Body      one smooth skinned cricketer (shirt / trousers / skin / hair / shoes / trim materials)
#   Armature  the skeleton the game poses every frame (bone names match the game's joints)
#   Helmet, Cap, SunHat, PadL, PadR, GloveL, GloveR, Bat   rigid kit, modelled in place on the rest pose
# Made by Darsh Shah and Vion Dsouza.
import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "public", "models", "players.glb")


def B(x, y, z):
    """Game coords (x right, y up, z forward) -> Blender coords (z up, -y forward)."""
    return Vector((x, -z, y))


# ---------- reset ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, color, rough=0.7, metal=0.0, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*color, 1.0)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1.0)
        p.inputs["Emission Strength"].default_value = 1.0
    return m


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c)


M = {
    "shirt": material("shirt", srgb("#1f4fa8"), 0.78),
    "trousers": material("trousers", srgb("#1f4fa8"), 0.8),
    "trim": material("trim", srgb("#f5c542"), 0.7),
    "skin": material("skin", srgb("#c68a5e"), 0.55),
    "hair": material("hair", srgb("#1b1410"), 0.85),
    "eye": material("eye", srgb("#141414"), 0.2),
    "shoe": material("shoe", srgb("#f2f2f2"), 0.45),
    "sole": material("sole", srgb("#2b2f36"), 0.9),
}

# ---------- skeleton (game coords). Arms in an A-pose so the weights separate cleanly ----------
A = math.radians(38)
SH_L = (-0.19, 1.445, 0.0)
EL_L = (SH_L[0] - 0.27 * math.sin(A), SH_L[1] - 0.27 * math.cos(A), 0.0)
WR_L = (EL_L[0] - 0.26 * math.sin(A), EL_L[1] - 0.26 * math.cos(A), 0.0)
HA_L = (WR_L[0] - 0.085 * math.sin(A), WR_L[1] - 0.085 * math.cos(A), 0.0)


def mirror(p):
    return (-p[0], p[1], p[2])


BONES = [
    # name, head, tail, parent
    ("hips", (0, 0.95, 0), (0, 1.10, 0), None),
    ("spine", (0, 1.10, 0), (0, 1.28, 0), "hips"),
    ("chest", (0, 1.28, 0), (0, 1.50, 0), "spine"),
    ("neck", (0, 1.50, 0), (0, 1.60, 0.01), "chest"),
    ("head", (0, 1.60, 0.01), (0, 1.82, 0.01), "neck"),
    ("shoulder.L", (-0.05, 1.45, 0), SH_L, "chest"),
    ("upperarm.L", SH_L, EL_L, "shoulder.L"),
    ("forearm.L", EL_L, WR_L, "upperarm.L"),
    ("hand.L", WR_L, HA_L, "forearm.L"),
    ("shoulder.R", (0.05, 1.45, 0), mirror(SH_L), "chest"),
    ("upperarm.R", mirror(SH_L), mirror(EL_L), "shoulder.R"),
    ("forearm.R", mirror(EL_L), mirror(WR_L), "upperarm.R"),
    ("hand.R", mirror(WR_L), mirror(HA_L), "forearm.R"),
    ("thigh.L", (-0.1, 0.92, 0), (-0.11, 0.49, 0.0), "hips"),
    ("shin.L", (-0.11, 0.49, 0.0), (-0.12, 0.085, 0.0), "thigh.L"),
    ("foot.L", (-0.12, 0.085, 0.0), (-0.12, 0.03, 0.17), "shin.L"),
    ("thigh.R", (0.1, 0.92, 0), (0.11, 0.49, 0.0), "hips"),
    ("shin.R", (0.11, 0.49, 0.0), (0.12, 0.085, 0.0), "thigh.R"),
    ("foot.R", (0.12, 0.085, 0.0), (0.12, 0.03, 0.17), "shin.R"),
]
BONE = {b[0]: b for b in BONES}

# ---------- body: a skin-modifier mesh grown along the skeleton, then subdivided ----------
# (point, (width radius, depth radius))
pts = []
edges = []


def P(p, r):
    pts.append((p, r))
    return len(pts) - 1


def chain(ids):
    for a, b in zip(ids, ids[1:]):
        edges.append((a, b))


pelvis = P((0, 0.93, 0), (0.158, 0.11))
waist = P((0, 1.07, 0), (0.145, 0.1))
chest = P((0, 1.27, 0.01), (0.182, 0.122))
upper = P((0, 1.415, 0.0), (0.19, 0.108))
neck0 = P((0, 1.495, 0.0), (0.072, 0.066))
chain([pelvis, waist, chest, upper, neck0])
for side in (-1, 1):
    def s(p, side=side):
        # left side as modelled, right side mirrored
        return p if side < 0 else mirror(p)

    sh = P(s(SH_L), (0.07, 0.068))
    bicep = P(s(((SH_L[0] + EL_L[0]) / 2, (SH_L[1] + EL_L[1]) / 2, 0.0)), (0.056, 0.056))
    el = P(s(EL_L), (0.046, 0.046))
    mid_fore = P(s(((EL_L[0] + WR_L[0]) / 2, (EL_L[1] + WR_L[1]) / 2, 0.005)), (0.045, 0.04))
    wr = P(s(WR_L), (0.033, 0.028))
    ha = P(s(HA_L), (0.048, 0.024))
    chain([upper, sh, bicep, el, mid_fore, wr, ha])
    x = -1 if side < 0 else 1
    hip = P((0.095 * x, 0.9, 0.0), (0.095, 0.095))
    th = P((0.104 * x, 0.7, 0.01), (0.084, 0.084))
    kn = P((0.11 * x, 0.49, 0.01), (0.062, 0.062))
    calf = P((0.115 * x, 0.33, -0.014), (0.064, 0.064))
    an = P((0.12 * x, 0.095, 0.0), (0.042, 0.042))
    heel = P((0.12 * x, 0.06, -0.035), (0.045, 0.04))
    toe = P((0.12 * x, 0.045, 0.16), (0.048, 0.03))
    chain([pelvis, hip, th, kn, calf, an])
    edges.append((an, heel))
    edges.append((an, toe))

me = bpy.data.meshes.new("BodySkin")
me.from_pydata([B(*p) for p, _ in pts], edges, [])
me.update()
skin_obj = bpy.data.objects.new("BodySkin", me)
scene.collection.objects.link(skin_obj)
skin = skin_obj.modifiers.new("Skin", "SKIN")
skin.use_smooth_shade = True
skin.branch_smoothing = 0.6
for i, (_, r) in enumerate(pts):
    sv = me.skin_vertices[0].data[i]
    sv.radius = r
    sv.use_root = i == pelvis
sub = skin_obj.modifiers.new("Sub", "SUBSURF")
sub.levels = 2
deps = bpy.context.evaluated_depsgraph_get()
body_mesh = bpy.data.meshes.new_from_object(skin_obj.evaluated_get(deps))
bpy.data.objects.remove(skin_obj)

bm = bmesh.new()
bm.from_mesh(body_mesh)


def add_sphere(center, scale, segs=(24, 16), mat_name=None):
    ret = bmesh.ops.create_uvsphere(bm, u_segments=segs[0], v_segments=segs[1], radius=1.0,
                                    matrix=Matrix.Translation(B(*center)) @ Matrix.Diagonal((scale[0], scale[2], scale[1], 1.0)))
    return ret["verts"]


head_c = (0, 1.685, 0.012)
neck_ret = bmesh.ops.create_cone(bm, cap_ends=False, cap_tris=False, segments=16, radius1=0.056, radius2=0.048, depth=0.16,
                                 matrix=Matrix.Translation(B(0, 1.55, 0.005)))
neck_verts = neck_ret["verts"]
head_verts = add_sphere(head_c, (0.092, 0.112, 0.104))
# jaw / chin gives a face a shape
jaw_verts = add_sphere((0, 1.625, 0.045), (0.066, 0.05, 0.06), (16, 10))
nose_verts = add_sphere((0, 1.672, 0.112), (0.014, 0.024, 0.018), (10, 8))
ear_verts = add_sphere((-0.093, 1.68, 0.0), (0.014, 0.03, 0.022), (10, 8)) + add_sphere((0.093, 1.68, 0.0), (0.014, 0.03, 0.022), (10, 8))
eye_verts = add_sphere((-0.034, 1.7, 0.096), (0.012, 0.009, 0.006), (10, 6)) + add_sphere((0.034, 1.7, 0.096), (0.012, 0.009, 0.006), (10, 6))
bm.verts.ensure_lookup_table()
special = {}
for v in head_verts:
    special[v] = "headsphere"
for v in jaw_verts + nose_verts + ear_verts + neck_verts:
    special[v] = "face"
for v in eye_verts:
    special[v] = "eye"
for f in bm.faces:
    f.smooth = True

# ---------- materials per face ----------
names = ["shirt", "trousers", "trim", "skin", "hair", "eye", "shoe", "sole"]
for n in names:
    body_mesh.materials.append(M[n])
MI = {n: i for i, n in enumerate(names)}


def G(v):
    """Blender coords -> game coords."""
    return (v.x, v.z, -v.y)


def seg_t(p, a, b):
    ax, ay, az = a
    bx, by, bz = b
    dx, dy, dz = bx - ax, by - ay, bz - az
    L2 = dx * dx + dy * dy + dz * dz
    t = ((p[0] - ax) * dx + (p[1] - ay) * dy + (p[2] - az) * dz) / L2
    t = max(0.0, min(1.0, t))
    q = (ax + dx * t, ay + dy * t, az + dz * t)
    return t, math.dist(p, q)


def nearest_bone(p):
    best = None
    for name, h, t, _ in BONES:
        tt, d = seg_t(p, h, t)
        if best is None or d < best[1]:
            best = (name, d, tt)
    return best


for f in bm.faces:
    vs = f.verts
    kinds = {special.get(v) for v in vs}
    c = f.calc_center_median()
    g = G(c)
    if "eye" in kinds:
        f.material_index = MI["eye"]
        continue
    if "headsphere" in kinds:
        # hair on top and at the back of the head
        dy = g[1] - head_c[1]
        dz = g[2] - head_c[2]
        hair = dy > 0.045 or (dz < -0.02 and dy > -0.03) or (abs(g[0]) > 0.075 and dy > 0.015 and dz < 0.04)
        f.material_index = MI["hair" if hair else "skin"]
        continue
    if "face" in kinds:
        f.material_index = MI["skin"]
        continue
    name, d, t = nearest_bone(g)
    if name.startswith("foot") or (name.startswith("shin") and g[1] < 0.115):
        f.material_index = MI["sole" if g[1] < 0.032 else "shoe"]
    elif name.startswith(("thigh", "shin")) or (name == "hips" and g[1] < 0.99):
        f.material_index = MI["trousers"]
    elif name.startswith(("forearm", "hand")) or name in ("neck", "head"):
        f.material_index = MI["skin"]
    elif name.startswith("upperarm"):
        if t > 0.62:
            f.material_index = MI["skin"]
        elif t > 0.5:
            f.material_index = MI["trim"]  # sleeve cuff
        else:
            f.material_index = MI["shirt"]
    else:
        # collar band, a contrasting shoulder yoke, a belt at the waist, the rest of the shirt
        if 1.455 < g[1] < 1.52 and name in ("chest", "neck"):
            f.material_index = MI["trim"]
        elif name.startswith("shoulder") and t > 0.45:
            f.material_index = MI["trim"]
        elif g[1] <= 0.985 and name == "hips":
            f.material_index = MI["trousers"]
        else:
            f.material_index = MI["shirt"]

bm.to_mesh(body_mesh)
bm.free()
body = bpy.data.objects.new("Body", body_mesh)
scene.collection.objects.link(body)

# ---------- armature ----------
arm_data = bpy.data.armatures.new("Armature")
arm = bpy.data.objects.new("Armature", arm_data)
scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
arm.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
eb = {}
for name, h, t, parent in BONES:
    b = arm_data.edit_bones.new(name)
    b.head = B(*h)
    b.tail = B(*t)
    b.roll = 0
    if parent:
        b.parent = eb[parent]
    eb[name] = b
bpy.ops.object.mode_set(mode="OBJECT")

# ---------- weights: each vertex follows its nearest bones, blended smoothly ----------
for name, *_ in BONES:
    body.vertex_groups.new(name=name)
vg = {g.name: g for g in body.vertex_groups}
bm2 = bmesh.new()
bm2.from_mesh(body_mesh)
bm2.verts.ensure_lookup_table()
# material per vertex: head sphere / face / eyes are rigid to the head
rigid_head = set()
for f in bm2.faces:
    if f.material_index in (MI["eye"], MI["hair"]) or (f.material_index == MI["skin"] and G(f.calc_center_median())[1] > 1.56):
        for v in f.verts:
            rigid_head.add(v.index)
bm2.free()
for v in body_mesh.vertices:
    g = G(v.co)
    if v.index in rigid_head and g[1] > 1.57:
        vg["head"].add([v.index], 1.0, "REPLACE")
        continue
    ds = []
    for name, h, t, _ in BONES:
        _, d = seg_t(g, h, t)
        ds.append((d, name))
    ds.sort()
    top = ds[:3]
    ws = [1.0 / max(d, 0.004) ** 4 for d, _ in top]
    s = sum(ws)
    for (d, name), w in zip(top, ws):
        if w / s > 0.02:
            vg[name].add([v.index], w / s, "REPLACE")

body.parent = arm
mod = body.modifiers.new("Armature", "ARMATURE")
mod.object = arm


# ---------- kit: helper to build smooth rigid pieces ----------
def solid(name, build, mats, subsurf=1):
    bm3 = bmesh.new()
    build(bm3)
    me3 = bpy.data.meshes.new(name)
    bm3.to_mesh(me3)
    bm3.free()
    for m in mats:
        me3.materials.append(m)
    ob = bpy.data.objects.new(name, me3)
    scene.collection.objects.link(ob)
    for p in me3.polygons:
        p.use_smooth = True
    if subsurf:
        s = ob.modifiers.new("Sub", "SUBSURF")
        s.levels = subsurf
        s.render_levels = subsurf
    return ob


def tag(bm3, verts, idx):
    vs = set(verts)
    for f in bm3.faces:
        if all(v in vs for v in f.verts):
            f.material_index = idx


def sphere(bm3, c, s, segs=(20, 12)):
    return bmesh.ops.create_uvsphere(bm3, u_segments=segs[0], v_segments=segs[1], radius=1.0,
                                     matrix=Matrix.Translation(B(*c)) @ Matrix.Diagonal((s[0], s[2], s[1], 1.0)))["verts"]


def box(bm3, c, s):
    return bmesh.ops.create_cube(bm3, size=1.0, matrix=Matrix.Translation(B(*c)) @ Matrix.Diagonal((s[0], s[2], s[1], 1.0)))["verts"]


def cyl(bm3, a, b, r, segs=12, r2=None):
    a, b = Vector(B(*a)), Vector(B(*b))
    d = b - a
    rot = d.to_track_quat("Z", "Y").to_matrix().to_4x4()
    return bmesh.ops.create_cone(bm3, cap_ends=True, cap_tris=False, segments=segs, radius1=r, radius2=r2 if r2 is not None else r,
                                 depth=d.length, matrix=Matrix.Translation((a + b) / 2) @ rot)["verts"]


helmet_m = material("helmet", srgb("#14203a"), 0.3, 0.1)
grille_m = material("grille", srgb("#a7afb8"), 0.3, 0.9)
pad_m = material("pad", srgb("#f4f4f0"), 0.6)
strap_m = material("strap", srgb("#2a2d33"), 0.7)
glove_m = material("glove", srgb("#f4f4f0"), 0.6)
glove_trim_m = material("gloveTrim", srgb("#1f4fa8"), 0.6)
cap_m = material("cap", srgb("#1f4fa8"), 0.75)
hat_m = material("sunhat", srgb("#f4f4ef"), 0.85)
band_m = material("hatband", srgb("#23262d"), 0.8)
willow_m = material("willow", srgb("#e8d2a0"), 0.55)
grip_m = material("grip", srgb("#c0392b"), 0.9)
handle_m = material("handle", srgb("#1d1f24"), 0.8)
sticker_m = material("sticker", srgb("#1f4fa8"), 0.5)

hc = head_c


def build_helmet(b):
    shell = sphere(b, (hc[0], hc[1] + 0.012, hc[2] - 0.008), (0.118, 0.118, 0.13), (28, 16))
    # cut away the face: drop shell verts in front of and below the brow
    kill = [v for v in shell if (G(v.co)[2] > 0.06 and G(v.co)[1] < hc[1] + 0.03) or G(v.co)[1] < hc[1] - 0.05]
    bmesh.ops.delete(b, geom=kill, context="VERTS")
    peak = box(b, (hc[0], hc[1] + 0.03, hc[2] + 0.13), (0.19, 0.012, 0.075))
    tag(b, peak, 0)
    # grille: curved bars in front of the face
    gv = []
    for y in (hc[1] - 0.005, hc[1] - 0.045, hc[1] - 0.085):
        pts3 = [(math.sin(a) * 0.115, y, hc[2] + math.cos(a) * 0.125) for a in [math.radians(x) for x in range(-62, 63, 12)]]
        for p, q in zip(pts3, pts3[1:]):
            gv += cyl(b, p, q, 0.0045, 6)
    for x in (-0.03, 0.03):
        gv += cyl(b, (x, hc[1] + 0.02, hc[2] + 0.124), (x, hc[1] - 0.09, hc[2] + 0.118), 0.0045, 6)
    tag(b, gv, 1)
    # ear guards
    for x in (-0.118, 0.118):
        tag(b, sphere(b, (x, hc[1] - 0.025, hc[2] + 0.02), (0.018, 0.055, 0.05), (12, 8)), 0)


def build_cap(b):
    sphere(b, (hc[0], hc[1] + 0.035, hc[2] - 0.005), (0.104, 0.085, 0.112), (24, 12))
    bmesh.ops.delete(b, geom=[v for v in b.verts if G(v.co)[1] < hc[1] + 0.02], context="VERTS")
    box(b, (hc[0], hc[1] + 0.03, hc[2] + 0.135), (0.15, 0.01, 0.1))


def build_sunhat(b):
    cyl(b, (hc[0], hc[1] + 0.02, hc[2]), (hc[0], hc[1] + 0.12, hc[2]), 0.105, 20, 0.095)
    tag(b, cyl(b, (hc[0], hc[1] + 0.03, hc[2]), (hc[0], hc[1] + 0.05, hc[2]), 0.108, 20), 1)
    cyl(b, (hc[0], hc[1] + 0.022, hc[2]), (hc[0], hc[1] + 0.03, hc[2]), 0.21, 28, 0.19)


def rbox(b, c, size, bev=0.02, segs=3):
    """A rounded box: cube with its edges bevelled (no subdivision, so it stays crisp)."""
    v = box(b, c, size)
    es = [e for e in b.edges if all(x in v for x in e.verts)]
    bmesh.ops.bevel(b, geom=es + v, offset=bev, segments=segs, affect="EDGES", profile=0.5)


def build_pad(side):
    def f(b):
        x = 0.115 * side
        # main pad wraps the front of the shin; a knee roll above; a wing on the outside
        rbox(b, (x, 0.29, 0.045), (0.17, 0.42, 0.075), 0.03)
        rbox(b, (x, 0.555, 0.055), (0.16, 0.12, 0.075), 0.035)
        rbox(b, (x, 0.68, 0.045), (0.14, 0.09, 0.06), 0.028)
        rbox(b, (x + 0.07 * side, 0.3, -0.01), (0.03, 0.36, 0.1), 0.012)
        before = set(b.verts)
        for y in (0.17, 0.4):
            rbox(b, (x, y, -0.005), (0.185, 0.03, 0.13), 0.01, 2)
        tag(b, [v for v in b.verts if v not in before], 1)
    return f


def build_glove(side):
    def f(b):
        hx = -HA_L[0] if side > 0 else HA_L[0]
        wr = -WR_L[0] if side > 0 else WR_L[0]
        palm = ((hx + wr) / 2, (HA_L[1] + WR_L[1]) / 2 - 0.005, 0.0)
        rbox(b, palm, (0.075, 0.105, 0.06), 0.025)
        before = set(b.verts)
        rbox(b, (wr * 0.98, WR_L[1] + 0.02, 0.0), (0.085, 0.05, 0.07), 0.02)
        tag(b, [v for v in b.verts if v not in before], 1)
    return f


def build_bat(b):
    # handle top at the origin, the bat hangs down -y; face toward +z, spine (the ridge) on the back
    tag(b, cyl(b, (0, 0.0, 0), (0, -0.3, 0), 0.016, 10), 2)
    tag(b, cyl(b, (0, -0.01, 0), (0, -0.22, 0), 0.02, 12), 1)
    blade = bmesh.ops.create_cube(b, size=1.0, matrix=Matrix.Translation(B(0, -0.58, 0)) @ Matrix.Diagonal((0.108, 0.04, 0.56, 1.0)))["verts"]
    # shape the back: a raised spine that peaks low on the blade (the "sweet spot")
    for v in blade:
        g = G(v.co)
        if g[2] < 0:
            k = 1 - abs(g[0]) / 0.054
            swell = 0.018 + 0.03 * math.exp(-((g[1] + 0.66) / 0.18) ** 2)
            v.co = B(g[0] * (1 - 0.15 * k), g[1], g[2] - swell * max(0.0, k))
    bmesh.ops.subdivide_edges(b, edges=[e for e in b.edges if all(v in blade for v in e.verts)], cuts=3, use_grid_fill=True)
    tag(b, box(b, (0, -0.47, 0.022), (0.085, 0.16, 0.002)), 3)


helmet = solid("Helmet", build_helmet, [helmet_m, grille_m])
cap = solid("Cap", build_cap, [cap_m])
sunhat = solid("SunHat", build_sunhat, [hat_m, band_m])
pad_l = solid("PadL", build_pad(-1), [pad_m, strap_m], subsurf=0)
pad_r = solid("PadR", build_pad(1), [pad_m, strap_m], subsurf=0)
glove_l = solid("GloveL", build_glove(-1), [glove_m, glove_trim_m], subsurf=0)
glove_r = solid("GloveR", build_glove(1), [glove_m, glove_trim_m], subsurf=0)
bat = solid("Bat", build_bat, [willow_m, grip_m, handle_m, sticker_m], subsurf=0)
bevel = bat.modifiers.new("Bevel", "BEVEL")
bevel.width = 0.006
bevel.segments = 2

# ---------- export ----------
os.makedirs(os.path.dirname(OUT), exist_ok=True)
for ob in scene.objects:
    ob.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_skins=True,
    export_animations=False,
    export_materials="EXPORT",
    export_texcoords=False,
)
print("WROTE", OUT, os.path.getsize(OUT))
