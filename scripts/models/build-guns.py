"""
The weapons' 3D models, built in Blender from primitives (bevels and
booleans), and exported as one GLB: src/weapons/models/guns.glb.

    /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
        --python scripts/models/build-guns.py -- src/weapons/models/guns.glb

Every weapon is a generic design (no real maker's gun copied, no badges):
  mg        the mounted machine gun on both sides of every auto and police
            vehicle: receiver, perforated barrel jacket, slotted flash hider,
            carrying handle, belt of rounds feeding from an ammo can, spade
            grips and a butterfly trigger, on a cradle and pintle
  rifle     a carbine (the police officers' and the RIFLE pickup's): upper and
            lower receiver, curved magazine, slotted handguard, red-dot sight,
            stock on a buffer tube
  shotgun   a pump-action: barrel over its magazine tube, ribbed forend, a
            wooden stock
  grenade   a fragmentation grenade: segmented body, fuse, lever, ring pin
  launcher  a shoulder-fired tube with its sight, grip and a rocket's nose
  rocket    the round itself: nose, body band, four fins, nozzle
  pistol    a police service pistol, for a motorbike rider: slide, frame, raked grip

Axes (Blender, Z up): the muzzle points along -Y, which the glTF exporter
turns into +Z, the game's forward. Units are metres, real sizes; the game
scales a pickup up so it reads at a distance. Each weapon is an Empty with
its parts under it; the material names are colours the game bakes into
vertex colours (src/weapons/gunModels.js).
"""
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
OUT = argv[0] if argv else "guns.glb"

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- materials
# (linear RGB; the game reads each material's colour)
PALETTE = {
    "gunmetal": ((0.035, 0.037, 0.042), 0.45, 0.9),
    "steel": ((0.30, 0.31, 0.33), 0.3, 1.0),
    "black": ((0.012, 0.012, 0.014), 0.7, 0.0),
    "olive": ((0.075, 0.085, 0.035), 0.75, 0.0),
    "olivedark": ((0.04, 0.045, 0.02), 0.8, 0.0),
    "brass": ((0.55, 0.37, 0.09), 0.25, 1.0),
    "copper": ((0.45, 0.17, 0.07), 0.3, 1.0),
    "wood": ((0.20, 0.075, 0.025), 0.6, 0.0),
    "glass": ((0.25, 0.05, 0.03), 0.05, 0.0),
    "orange": ((0.70, 0.16, 0.02), 0.55, 0.0),
    "red": ((0.55, 0.02, 0.02), 0.5, 0.0),
    "yellow": ((0.80, 0.55, 0.02), 0.5, 0.0),
}
MATS = {}


def material(name):
    if name in MATS:
        return MATS[name]
    rgb, rough, metal = PALETTE[name]
    m = bpy.data.materials.new(name)
    try:
        if not m.node_tree:
            m.use_nodes = True
    except Exception:
        pass
    m.diffuse_color = (*rgb, 1.0)
    if m.node_tree:
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
            bsdf.inputs["Roughness"].default_value = rough
            bsdf.inputs["Metallic"].default_value = metal
    MATS[name] = m
    return m


# ---------------------------------------------------------------- helpers
CUTTERS = []


def _object(name, bm, mat, parent):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    me.materials.append(material(mat))
    if parent is not None:
        ob.parent = parent
    return ob


def _place(ob, loc, rot):
    ob.location = Vector(loc)
    ob.rotation_euler = rot


def bevel(ob, width, segments=2, angle=35):
    mod = ob.modifiers.new("bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle)
    mod.miter_outer = "MITER_ARC"
    return ob


def box(name, size, loc, parent, mat="gunmetal", rot=(0, 0, 0), bev=0.0, seg=2, taper=None):
    """A box size (x, y, z) at loc. taper: (x, z) scale of its -Y end (a tapering stock, a nose)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        k = (1.0, 1.0)
        if taper and v.co.y < 0:
            k = taper
        v.co = Vector((v.co.x * size[0] * k[0], v.co.y * size[1], v.co.z * size[2] * k[1]))
    ob = _object(name, bm, mat, parent)
    _place(ob, loc, rot)
    if bev:
        bevel(ob, bev, seg)
    return ob


def cyl(name, r, depth, loc, parent, mat="gunmetal", axis="Y", seg=16, r2=None, bev=0.0, caps=True):
    """A cylinder (or a cone, r2) of `depth` along an axis, centred at loc."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth)
    rot = {"Z": (0, 0, 0), "Y": (math.pi / 2, 0, 0), "X": (0, math.pi / 2, 0)}[axis]
    ob = _object(name, bm, mat, parent)
    _place(ob, loc, rot)
    if bev:
        bevel(ob, bev, 2, 30)
    return ob


def tube(name, r_out, r_in, depth, loc, parent, mat="gunmetal", axis="Y", seg=20):
    """A hollow tube (a barrel jacket, a launcher): outer and inner walls and the two end rings."""
    bm = bmesh.new()
    ring = lambda r, z: [bm.verts.new((math.cos(2 * math.pi * i / seg) * r, math.sin(2 * math.pi * i / seg) * r, z)) for i in range(seg)]
    ob_, ot = ring(r_out, -depth / 2), ring(r_out, depth / 2)
    ib, it = ring(r_in, -depth / 2), ring(r_in, depth / 2)
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new((ob_[i], ob_[j], ot[j], ot[i]))  # outside
        bm.faces.new((ib[j], ib[i], it[i], it[j]))  # inside, facing in
        bm.faces.new((ot[i], ot[j], it[j], it[i]))  # top end
        bm.faces.new((ob_[j], ob_[i], ib[i], ib[j]))  # bottom end
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    rot = {"Z": (0, 0, 0), "Y": (math.pi / 2, 0, 0), "X": (0, math.pi / 2, 0)}[axis]
    ob = _object(name, bm, mat, parent)
    _place(ob, loc, rot)
    return ob


def sphere(name, r, loc, parent, mat="gunmetal", scale=(1, 1, 1), seg=16, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    for v in bm.verts:
        v.co = Vector((v.co.x * scale[0], v.co.y * scale[1], v.co.z * scale[2]))
    ob = _object(name, bm, mat, parent)
    _place(ob, loc, (0, 0, 0))
    return ob


def torus(name, R, r, loc, parent, mat="steel", axis="Z", seg=20, sides=8, arc=1.0):
    """A ring (a pin's ring, a pump's grooves); arc < 1: only part of the way round."""
    bm = bmesh.new()
    n = seg if arc >= 1 else seg + 1
    grid = []
    for i in range(n):
        a = 2 * math.pi * arc * i / seg
        c = Vector((math.cos(a) * R, math.sin(a) * R, 0))
        out = Vector((math.cos(a), math.sin(a), 0))
        ring = []
        for j in range(sides):
            b = 2 * math.pi * j / sides
            ring.append(bm.verts.new(c + out * (math.cos(b) * r) + Vector((0, 0, math.sin(b) * r))))
        grid.append(ring)
    rows = range(seg) if arc >= 1 else range(seg)
    for i in rows:
        a = grid[i]
        b = grid[(i + 1) % n]
        for j in range(sides):
            bm.faces.new((a[j], b[j], b[(j + 1) % sides], a[(j + 1) % sides]))
    if arc < 1:
        bm.faces.new(list(reversed(grid[0])))
        bm.faces.new(grid[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    rot = {"Z": (0, 0, 0), "Y": (math.pi / 2, 0, 0), "X": (0, math.pi / 2, 0)}[axis]
    ob = _object(name, bm, mat, parent)
    _place(ob, loc, rot)
    return ob


GUARD = (-math.pi / 2, 0, math.pi / 2)  # a half ring hanging below, along the barrel
ARCH = (math.pi / 2, 0, math.pi / 2)  # … standing up over something, along it


def cut(target, cutter):
    """Boolean difference (applied at export); the cutter stays out of the export."""
    mod = target.modifiers.new("cut", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.object = cutter
    try:
        mod.solver = "EXACT"
    except Exception:
        pass
    cutter.display_type = "WIRE"
    cutter.hide_render = True
    cutter.parent = None
    CUTTERS.append(cutter)
    # a cutter's own place: world space, since it has no parent
    return target


def cutter_box(size, loc, rot=(0, 0, 0)):
    ob = box("cutter", size, loc, None, "black", rot)
    return ob


def cutter_cyl(r, depth, loc, axis="X", seg=10):
    return cyl("cutter", r, depth, loc, None, "black", axis, seg)


def weapon(name):
    root = bpy.data.objects.new(name, None)
    scene.collection.objects.link(root)
    return root


def shade(root):
    """Smooth by angle on every part: round barrels, crisp edges (the game's toon bands read both)."""
    for ob in root.children_recursive:
        if ob.type != "MESH":
            continue
        me = ob.data
        try:
            me.set_sharp_from_angle(angle=math.radians(38))
        except Exception:
            pass
        try:
            me.shade_smooth()
        except Exception:
            for p in me.polygons:
                p.use_smooth = True


# =================================================================== mg
def build_mg():
    g = weapon("mg")
    # the bore runs at z 0.165, from the receiver's front face (y -0.13) out to the muzzle at y -0.77
    Z = 0.165
    rec = box("receiver", (0.072, 0.30, 0.086), (0, 0.03, Z), g, "gunmetal", bev=0.006)
    # ejection port on the right (-x) side, a recess
    cut(rec, cutter_box((0.03, 0.07, 0.03), (-0.036, -0.02, Z + 0.005)))
    # top cover with stamped ribs, its hinge at the back, the rear sight on it
    box("cover", (0.066, 0.21, 0.022), (0, 0.0, Z + 0.054), g, "gunmetal", bev=0.004)
    for k in range(5):
        box(f"rib{k}", (0.068, 0.008, 0.007), (0, -0.07 + k * 0.032, Z + 0.067), g, "gunmetal")
    cyl("hinge", 0.008, 0.074, (0, 0.11, Z + 0.05), g, "steel", axis="X", seg=10)
    rs = box("rsight", (0.03, 0.016, 0.03), (0, 0.075, Z + 0.078), g, "black", bev=0.003, seg=1)
    cut(rs, cutter_box((0.012, 0.03, 0.014), (0, 0.075, Z + 0.088)))
    # trunnion block, where the barrel locks in
    box("trunnion", (0.08, 0.05, 0.075), (0, -0.145, Z), g, "steel", bev=0.005, seg=1)
    # rivets on both side plates
    for sx in (-1, 1):
        for k in range(3):
            for zz in (-0.025, 0.025):
                cyl(f"rivet{sx}{k}{zz}", 0.0042, 0.006, (sx * 0.037, 0.12 - k * 0.06, Z + zz), g, "steel", axis="X", seg=6, caps=True)
    # barrel, its perforated jacket, gas tube and block, front sight, flash hider
    cyl("barrel", 0.0115, 0.60, (0, -0.47, Z), g, "steel", seg=12)
    jacket = tube("jacket", 0.025, 0.020, 0.32, (0, -0.33, Z), g, "gunmetal", seg=16)
    for row in range(2):
        a = math.radians(-60 + row * 120)
        for k in range(6):
            y = -0.22 - k * 0.042
            c = cutter_cyl(0.0068, 0.08, (math.sin(a) * 0.03, y, Z + math.cos(a) * 0.03), axis="Z", seg=10)
            c.rotation_euler = (0, a, 0)
            cut(jacket, c)
    cyl("jacketcap", 0.026, 0.012, (0, -0.495, Z), g, "steel", seg=20, bev=0.002)
    cyl("gastube", 0.0065, 0.36, (0, -0.33, Z - 0.032), g, "steel", seg=10)
    box("gasblock", (0.03, 0.03, 0.05), (0, -0.53, Z - 0.012), g, "gunmetal", bev=0.003, seg=1)
    box("fsightbase", (0.022, 0.02, 0.03), (0, -0.66, Z + 0.022), g, "gunmetal", bev=0.003, seg=1)
    box("fsight", (0.006, 0.006, 0.03), (0, -0.66, Z + 0.048), g, "black")
    hider = cyl("hider", 0.016, 0.07, (0, -0.735, Z), g, "gunmetal", seg=16)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        cut(hider, cutter_box((0.006, 0.05, 0.04), (math.sin(a) * 0.016, -0.75, Z + math.cos(a) * 0.016), (0, a, 0)))
    # carrying handle over the trunnion
    for y in (-0.12, -0.2):
        box(f"hpost{y}", (0.012, 0.012, 0.05), (0, y, Z + 0.06), g, "gunmetal")
    box("hbar", (0.016, 0.11, 0.014), (0, -0.16, Z + 0.088), g, "black", bev=0.004, seg=1)
    # charging handle on the right side
    cyl("charge", 0.007, 0.03, (-0.05, 0.02, Z + 0.012), g, "steel", axis="X", seg=10)
    sphere("chargeknob", 0.011, (-0.068, 0.02, Z + 0.012), g, "black", seg=10, rings=6)
    # ammo can on the left (+x) side with its lid, latch and handle, and the belt up into the feed
    box("can", (0.085, 0.13, 0.105), (0.088, 0.02, Z - 0.05), g, "olive", bev=0.006)
    box("lid", (0.089, 0.134, 0.016), (0.088, 0.02, Z + 0.006), g, "olivedark", bev=0.003, seg=1)
    box("latch", (0.012, 0.03, 0.03), (0.13, 0.02, Z - 0.005), g, "steel", bev=0.002, seg=1)
    torus("canhandle", 0.025, 0.003, (0.088, 0.02, Z + 0.016), g, "black", seg=12, sides=6, arc=0.5).rotation_euler = ARCH
    for k in range(6):
        t = k / 5.0
        x = 0.088 - 0.05 * t
        z = Z + 0.02 + 0.028 * math.sin(t * math.pi * 0.9)
        tilt = -0.6 * t
        rnd = cyl(f"round{k}", 0.0058, 0.05, (x, 0.01 - k * 0.0002, z), g, "brass", axis="Y", seg=8)
        rnd.rotation_euler = (math.pi / 2, tilt, 0)
        tip = cyl(f"tip{k}", 0.0058, 0.016, (x, -0.023, z), g, "copper", axis="Y", seg=8, r2=0.0015)
        tip.rotation_euler = (math.pi / 2, tilt, 0)
        box(f"link{k}", (0.012, 0.028, 0.004), (x, 0.012, z - 0.006), g, "black")
    # spade grips and the butterfly trigger at the back
    box("backplate", (0.07, 0.022, 0.08), (0, 0.19, Z - 0.004), g, "gunmetal", bev=0.004, seg=1)
    for sx in (-1, 1):
        box(f"gripstem{sx}", (0.014, 0.05, 0.014), (sx * 0.038, 0.215, Z - 0.03), g, "gunmetal")
        cyl(f"grip{sx}", 0.0135, 0.085, (sx * 0.048, 0.24, Z - 0.045), g, "black", axis="Z", seg=12, bev=0.002)
    box("butterfly", (0.05, 0.008, 0.026), (0, 0.226, Z - 0.012), g, "steel", bev=0.002, seg=1)
    # cradle and pintle
    for sx in (-1, 1):
        box(f"cradle{sx}", (0.008, 0.16, 0.06), (sx * 0.042, 0.0, Z - 0.06), g, "gunmetal", bev=0.002)
    box("cradlebase", (0.092, 0.16, 0.012), (0, 0.0, Z - 0.092), g, "gunmetal", bev=0.003, seg=1)
    cyl("trunnionpin", 0.009, 0.1, (0, -0.06, Z - 0.05), g, "steel", axis="X", seg=10)
    cyl("pintle", 0.017, 0.075, (0, 0.0, 0.036), g, "steel", axis="Z", seg=14)
    cyl("collar", 0.024, 0.014, (0, 0.0, 0.07), g, "gunmetal", axis="Z", seg=16, bev=0.003)
    box("mountplate", (0.07, 0.11, 0.008), (0, 0.0, 0.004), g, "gunmetal", bev=0.002, seg=1)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cyl(f"bolt{sx}{sy}", 0.005, 0.006, (sx * 0.026, sy * 0.042, 0.01), g, "steel", axis="Z", seg=8)
    shade(g)
    return g


# ================================================================ rifle
def build_rifle():
    g = weapon("rifle")
    Z = 0.0  # the bore; the origin is at the top of the pistol grip, under the bore
    up = box("upper", (0.032, 0.25, 0.042), (0, 0.02, Z + 0.0), g, "black", bev=0.004)
    cut(up, cutter_box((0.012, 0.055, 0.018), (-0.016, 0.0, Z + 0.002)))
    box("dustcover", (0.003, 0.05, 0.016), (-0.017, 0.0, Z + 0.002), g, "gunmetal")
    box("rail", (0.022, 0.2, 0.01), (0, 0.0, Z + 0.026), g, "black")
    for k in range(10):
        box(f"railslot{k}", (0.024, 0.006, 0.004), (0, -0.09 + k * 0.02, Z + 0.031), g, "gunmetal")
    box("lower", (0.031, 0.16, 0.034), (0, 0.04, Z - 0.036), g, "black", bev=0.003)
    box("magwell", (0.033, 0.05, 0.05), (0, -0.03, Z - 0.06), g, "black", bev=0.003)
    # the curved magazine: three sections, each leaning a little further forward
    for k in range(3):
        a = math.radians(8 + k * 8)
        y = -0.032 - k * 0.016
        zz = Z - 0.1 - k * 0.055
        box(f"mag{k}", (0.026, 0.06, 0.062), (0, y, zz), g, "olivedark" if k else "gunmetal", rot=(-a, 0, 0), bev=0.003)
    box("magplate", (0.03, 0.066, 0.01), (0, -0.07, Z - 0.235), g, "black", rot=(math.radians(-26), 0, 0), bev=0.002)
    box("pgrip", (0.028, 0.042, 0.1), (0, 0.085, Z - 0.085), g, "black", rot=(math.radians(22), 0, 0), bev=0.006)
    torus("guard", 0.022, 0.003, (0, 0.045, Z - 0.06), g, "black", seg=12, sides=6, arc=0.5).rotation_euler = GUARD
    box("trigger", (0.004, 0.006, 0.02), (0, 0.04, Z - 0.062), g, "steel")
    box("charging", (0.05, 0.012, 0.008), (0, 0.145, Z + 0.024), g, "gunmetal", bev=0.002)
    # buffer tube and the stock on it
    cyl("buffer", 0.015, 0.2, (0, 0.24, Z - 0.006), g, "black", seg=14)
    box("stock", (0.04, 0.17, 0.07), (0, 0.27, Z - 0.026), g, "black", bev=0.008, taper=(0.9, 0.7))
    box("buttpad", (0.044, 0.016, 0.105), (0, 0.36, Z - 0.03), g, "gunmetal", bev=0.006)
    # handguard (octagonal, slotted), the barrel out of it, the muzzle brake
    hg = cyl("handguard", 0.026, 0.27, (0, -0.24, Z), g, "black", seg=8)
    for k in range(5):
        for sx in (-1, 1):
            cut(hg, cutter_box((0.02, 0.03, 0.01), (sx * 0.024, -0.15 - k * 0.045, Z), (0, sx * 0.3, 0)))
    cyl("hgcap", 0.027, 0.01, (0, -0.377, Z), g, "gunmetal", seg=8)
    cyl("barrel", 0.009, 0.2, (0, -0.46, Z), g, "steel", seg=12)
    brake = cyl("brake", 0.0125, 0.05, (0, -0.575, Z), g, "gunmetal", seg=12)
    for k in range(3):
        cut(brake, cutter_box((0.03, 0.007, 0.007), (0, -0.565 - k * 0.012, Z + 0.006)))
    # front sight post and the red-dot sight
    box("fsight", (0.014, 0.016, 0.04), (0, -0.39, Z + 0.035), g, "black", bev=0.003)
    box("fpost", (0.003, 0.003, 0.016), (0, -0.39, Z + 0.06), g, "steel")
    box("dotmount", (0.024, 0.05, 0.014), (0, 0.02, Z + 0.038), g, "black", bev=0.002)
    tube("dot", 0.019, 0.015, 0.085, (0, 0.02, Z + 0.06), g, "gunmetal", seg=16)
    cyl("dotlens", 0.0152, 0.004, (0, -0.02, Z + 0.06), g, "glass", seg=16)
    cyl("dotknob", 0.007, 0.012, (0.024, 0.025, Z + 0.06), g, "black", axis="X", seg=10)
    shade(g)
    return g


# ============================================================== shotgun
def build_shotgun():
    g = weapon("shotgun")
    Z = 0.0
    rc = box("receiver", (0.034, 0.18, 0.055), (0, 0.03, Z - 0.008), g, "gunmetal", bev=0.004)
    cut(rc, cutter_box((0.012, 0.06, 0.02), (-0.017, 0.02, Z + 0.0)))
    cyl("barrel", 0.0115, 0.5, (0, -0.31, Z + 0.008), g, "steel", seg=14)
    cyl("magtube", 0.0118, 0.42, (0, -0.27, Z - 0.022), g, "gunmetal", seg=14)
    cyl("magcap", 0.0135, 0.018, (0, -0.485, Z - 0.022), g, "steel", seg=14, bev=0.002)
    box("clamp", (0.028, 0.012, 0.05), (0, -0.47, Z - 0.008), g, "gunmetal", bev=0.002)
    # the pump: a ribbed forend round the magazine tube
    pump = cyl("pump", 0.021, 0.15, (0, -0.2, Z - 0.022), g, "black", seg=14)
    for k in range(7):
        torus(f"groove{k}", 0.0215, 0.0025, (0, -0.145 - k * 0.018, Z - 0.022), g, "gunmetal", axis="Y", seg=14, sides=4)
    sphere("bead", 0.004, (0, -0.555, Z + 0.021), g, "steel", seg=8, rings=6)
    box("rib", (0.008, 0.46, 0.004), (0, -0.33, Z + 0.021), g, "gunmetal")
    # trigger, guard, the wooden stock and its grip
    torus("guard", 0.022, 0.003, (0, 0.06, Z - 0.05), g, "gunmetal", seg=12, sides=6, arc=0.5).rotation_euler = GUARD
    box("trigger", (0.004, 0.006, 0.02), (0, 0.055, Z - 0.052), g, "steel")
    box("wrist", (0.034, 0.1, 0.05), (0, 0.17, Z - 0.032), g, "wood", rot=(math.radians(-12), 0, 0), bev=0.008)
    box("stock", (0.042, 0.24, 0.12), (0, 0.32, Z - 0.06), g, "wood", bev=0.012, taper=(0.82, 0.55))
    box("butt", (0.046, 0.018, 0.13), (0, 0.445, Z - 0.068), g, "black", bev=0.006)
    shade(g)
    return g


# ============================================================== grenade
def build_grenade():
    g = weapon("grenade")
    body = sphere("body", 0.034, (0, 0, 0.0), g, "olive", scale=(1, 1, 1.22), seg=20, rings=14)
    # grooves round the body, as on a real fragmentation grenade's casing
    for zz in (-0.018, 0.012):
        r = 0.034 * math.sqrt(max(0.0, 1 - (zz / (0.034 * 1.22)) ** 2))
        cut(body, torus("grooveCut", r + 0.0015, 0.0028, (0, 0, zz), None, "black", seg=20, sides=6))
    # fuse assembly, its lever down the side, the safety pin's ring
    cyl("fuse", 0.0125, 0.026, (0, 0, 0.049), g, "olivedark", axis="Z", seg=14, bev=0.002)
    cyl("fusecap", 0.009, 0.01, (0, 0, 0.065), g, "steel", axis="Z", seg=12)
    box("lever", (0.014, 0.004, 0.07), (0, 0.033, 0.03), g, "steel", rot=(math.radians(10), 0, 0), bev=0.0015)
    box("levertop", (0.014, 0.026, 0.004), (0, 0.02, 0.064), g, "steel")
    torus("ring", 0.013, 0.0022, (0.028, 0.0, 0.058), g, "steel", axis="X", seg=16, sides=6)
    cyl("pin", 0.0018, 0.03, (0.014, 0.0, 0.058), g, "steel", axis="X", seg=6)
    shade(g)
    return g


# ============================================================= launcher
def build_launcher():
    g = weapon("launcher")
    Z = 0.0
    tube("tube", 0.045, 0.039, 0.9, (0, 0.0, Z), g, "olive", seg=22)
    cyl("frontcap", 0.048, 0.04, (0, -0.44, Z), g, "olivedark", seg=22, bev=0.003)
    cyl("venturi", 0.058, 0.07, (0, 0.47, Z), g, "olivedark", seg=22, r2=0.047)
    for y in (-0.3, 0.0, 0.25):
        torus(f"band{y}", 0.046, 0.004, (0, y, Z), g, "black", axis="Y", seg=22, sides=6)
    # the rocket's nose showing at the front
    cyl("warhead", 0.034, 0.08, (0, -0.5, Z), g, "olivedark", seg=18)
    cyl("nose", 0.034, 0.09, (0, -0.585, Z), g, "olivedark", seg=18, r2=0.008)
    sphere("noseTip", 0.009, (0, -0.63, Z), g, "steel", seg=10, rings=6)
    # sight, grip and trigger housing, shoulder rest
    box("sightbase", (0.02, 0.05, 0.04), (0.0, -0.18, Z + 0.06), g, "black", bev=0.003)
    sg = box("sight", (0.04, 0.012, 0.05), (0.0, -0.18, Z + 0.095), g, "black", bev=0.003)
    cut(sg, cutter_box((0.016, 0.03, 0.02), (0, -0.18, Z + 0.1)))
    box("housing", (0.03, 0.09, 0.04), (0, 0.02, Z - 0.06), g, "black", bev=0.004)
    box("grip", (0.028, 0.04, 0.095), (0, 0.045, Z - 0.115), g, "black", rot=(math.radians(15), 0, 0), bev=0.006)
    torus("guard", 0.02, 0.003, (0, 0.0, Z - 0.09), g, "black", seg=12, sides=6, arc=0.5).rotation_euler = GUARD
    box("rest", (0.05, 0.12, 0.03), (0, 0.32, Z - 0.05), g, "black", bev=0.006)
    box("strap", (0.004, 0.5, 0.012), (0.046, 0.0, Z + 0.0), g, "olivedark")
    shade(g)
    return g


# =============================================================== rocket
def build_rocket():
    g = weapon("rocket")
    cyl("body", 0.034, 0.3, (0, 0.0, 0), g, "olive", seg=18)
    cyl("ogive", 0.034, 0.12, (0, -0.21, 0), g, "olivedark", seg=18, r2=0.006)
    sphere("tip", 0.0075, (0, -0.27, 0), g, "steel", seg=10, rings=6)
    torus("band", 0.0345, 0.0035, (0, -0.06, 0), g, "yellow", axis="Y", seg=18, sides=6)
    cyl("motor", 0.028, 0.08, (0, 0.19, 0), g, "gunmetal", seg=16)
    cyl("nozzle", 0.026, 0.04, (0, 0.245, 0), g, "black", seg=14, r2=0.02)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        fin = box(f"fin{k}", (0.004, 0.09, 0.05), (math.sin(a) * 0.05, 0.17, math.cos(a) * 0.05), g, "olivedark", rot=(0, a, 0), bev=0.0015, taper=(1, 0.5))
    shade(g)
    return g


# =============================================================== pistol
def build_pistol():
    """A police service pistol, held out one-handed by a motorbike rider: the slide
    (with its grip serrations, ejection port and sights) over the frame, the barrel's
    crown at the front, the grip raked back with the magazine's base under it, the
    trigger in its guard. The grip is at the origin (in the fist), the muzzle out along -Y."""
    g = weapon("pistol")
    Z = 0.052  # the bore's height above the middle of the grip
    slide = box("slide", (0.028, 0.19, 0.032), (0, -0.05, Z + 0.004), g, "gunmetal", bev=0.004)
    cut(slide, cutter_box((0.03, 0.045, 0.012), (-0.012, -0.03, Z + 0.016)))  # ejection port, right side
    for k in range(7):
        box(f"serration{k}", (0.0295, 0.0035, 0.024), (0, 0.022 - k * 0.0065, Z + 0.004), g, "black")
    box("frame", (0.026, 0.15, 0.02), (0, -0.04, Z - 0.022), g, "black", bev=0.003, seg=1)
    box("rail", (0.022, 0.05, 0.008), (0, -0.098, Z - 0.034), g, "black")
    cyl("crown", 0.0075, 0.012, (0, -0.146, Z + 0.004), g, "steel", seg=12)
    box("fsight", (0.004, 0.006, 0.008), (0, -0.138, Z + 0.024), g, "black")
    rs = box("rsight", (0.022, 0.008, 0.009), (0, 0.035, Z + 0.024), g, "black", bev=0.001, seg=1)
    cut(rs, cutter_box((0.006, 0.012, 0.008), (0, 0.035, Z + 0.029)))
    grip = box("grip", (0.03, 0.05, 0.105), (0, 0.012, -0.004), g, "black", rot=(math.radians(-16), 0, 0), bev=0.005)
    for k in range(5):
        box(f"stipple{k}", (0.031, 0.04, 0.006), (0, 0.012 + k * 0.0026, -0.04 + k * 0.016), g, "gunmetal", rot=(math.radians(-16), 0, 0))
    box("magbase", (0.032, 0.054, 0.01), (0, 0.027, -0.06), g, "gunmetal", rot=(math.radians(-16), 0, 0), bev=0.002, seg=1)
    torus("guard", 0.02, 0.0035, (0, -0.028, Z - 0.036), g, "black", seg=14, sides=6, arc=0.5).rotation_euler = GUARD
    box("trigger", (0.006, 0.006, 0.018), (0, -0.022, Z - 0.04), g, "steel", rot=(math.radians(12), 0, 0))
    box("hammer", (0.008, 0.01, 0.012), (0, 0.044, Z + 0.012), g, "black")
    shade(g)
    return g


roots = [build_mg(), build_rifle(), build_shotgun(), build_grenade(), build_launcher(), build_rocket(), build_pistol()]

# export: the weapons and their parts, not the boolean cutters
for ob in bpy.context.view_layer.objects:
    ob.select_set(False)
for r in roots:
    r.select_set(True)
    for ob in r.children_recursive:
        ob.select_set(True)
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_normals=True,
    export_texcoords=False,
    export_materials="EXPORT",
    export_cameras=False,
    export_lights=False,
    export_animations=False,
)
tris = 0
dg = bpy.context.evaluated_depsgraph_get()
for r in roots:
    n = 0
    for ob in r.children_recursive:
        if ob.type == "MESH":
            me = ob.evaluated_get(dg).to_mesh()
            me.calc_loop_triangles()
            n += len(me.loop_triangles)
            ob.evaluated_get(dg).to_mesh_clear()
    print(f"WEAPON {r.name}: {n} triangles")
    tris += n
print(f"EXPORTED {OUT}: {tris} triangles")
