"""
Builds the SkiScrapeX rider: an armature on the game's bind pose and every
garment style as a skinned mesh, bakes its maps, and exports
game/public/models/rider.glb. Then run `npm run pack:rider` in game/: it moves
the maps out to game/public/models/rider/*.jpg (loaded per outfit) and
meshopt-compresses the geometry.

Run inside Blender (the Blender MCP or the Text editor):
    ns = {"REPO": r"<repo>"}
    exec(open(r"<repo>/tools/blender/build_rider.py").read(), ns)
    ns["build_all"]()
or from a shell:
    blender --background --python tools/blender/build_rider.py -- <repo>

The joints come from tools/blender/rig_rest.json, which a game test keeps in
step with skierModel.ts. Game space is +X the rider's left, +Y up, +Z
forward; Blender space is Z up with the rider facing -Y, so game (x, y, z)
is Blender (x, -z, y). The glTF exporter converts back. All shape code below
works in game space.

Each garment is one mesh with one material. Its colours are picked in the
game from three slots (base, accent, trim) using a baked mask texture:
R = accent, G = trim, B = ambient occlusion. A tangent-space normal map,
baked from a displaced high-detail copy, carries folds, seams, zips,
stitching, quilting and knit. The gloves also carry shape keys (exported as
morph targets) that open each hand from its grip; no other garment has any.

Everything lives in its own scene ("RiderBuild"), rebuilt on each run.
"""
import bpy
import bmesh
import json
import math
import os
import sys
import numpy as np
from mathutils import Vector, Matrix, noise

if "REPO" not in globals():
    REPO = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else os.getcwd()

HERE = os.path.join(REPO, "tools", "blender")
OUT_DIR = os.path.join(REPO, "game", "public", "models")
SCENE = "RiderBuild"


def g2b(p):
    """Game space to Blender space."""
    return Vector((p[0], -p[2], p[1]))


def b2g(p):
    return Vector((p[0], p[2], -p[1]))


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def sstep(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


# ---- Joints ---------------------------------------------------------------------

JOINTS = json.load(open(os.path.join(HERE, "rig_rest.json")))
J = {j["name"]: Vector(j["head"]) for j in JOINTS}
PARENT = {j["name"]: j["parent"] for j in JOINTS}
SHIN_LENGTH = 0.42
HAND_LENGTH = 0.1
ARM_SPREAD = 0.6  # REST_ARM_SPREAD in skierModel.ts


def tail(name):
    """Bone tail in game space: the next joint down the chain, or a short stub."""
    s = name[-1]
    chain = {"hips": "spine", "spine": "chest", "chest": "head"}
    if name in chain:
        return J[chain[name]]
    if name.startswith("thigh"):
        return J["shin_" + s]
    if name.startswith("upperarm"):
        return J["forearm_" + s]
    if name.startswith("forearm"):
        return J["hand_" + s]
    if name.startswith("shin"):
        return J[name] + (J[name] - J["thigh_" + s]).normalized() * SHIN_LENGTH
    if name.startswith("hand"):
        return J[name] + (J[name] - J["forearm_" + s]).normalized() * HAND_LENGTH
    stub = {"head": (0, 0.25, 0), "hood": (0, -0.05, -0.08), "pack": (0, -0.2, 0), "pom": (0, 0.06, 0)}
    return J[name] + Vector(stub.get(name, (0, -0.08, 0)))


# Segments used for distance-based skin weights. The pelvis reaches the crotch.
SEG = {n: (J[n], tail(n)) for n in J}
SEG["hips"] = (Vector((0, 0.98, 0)), J["spine"])


def ankle(side):
    return tail("shin_" + side)


def wrist(side):
    return J["hand_" + side]


def seg_param(p, name):
    a, b = SEG[name]
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
    foot = a + ab * t
    return (p - foot).length, t, foot


def hand_matrix(side):
    """Rest-pose world transform of a hand bone, game space (rotated about Z by the A-pose)."""
    sgn = 1 if side == "L" else -1
    return Matrix.Translation(J["hand_" + side]) @ Matrix.Rotation(sgn * ARM_SPREAD, 4, "Z")


def head_matrix():
    return Matrix.Translation(J["head"])


# ---- Scene ----------------------------------------------------------------------

def fresh_scene():
    old = bpy.data.scenes.get(SCENE)
    if old:
        for obj in list(old.objects):
            bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.scenes.remove(old)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.armatures):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)
    scene = bpy.data.scenes.new(SCENE)
    if bpy.context.window:
        bpy.context.window.scene = scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 16
    scene.cycles.device = "CPU"
    return scene


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def select_only(*objs, active=None):
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or objs[0]


def build_armature():
    data = bpy.data.armatures.new("RiderRig")
    arm = link(bpy.data.objects.new("RiderRig", data))
    select_only(arm)
    bpy.ops.object.mode_set(mode="EDIT")
    for j in JOINTS:
        b = data.edit_bones.new(j["name"])
        b.head = g2b(J[j["name"]])
        b.tail = g2b(tail(j["name"]))
    for j in JOINTS:
        if j["parent"]:
            data.edit_bones[j["name"]].parent = data.edit_bones[j["parent"]]
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


# ---- Geometry builders (game space) ------------------------------------------------

class Parts:
    """Collects pieces of a garment as one bmesh, each tagged with the bones it may follow."""

    def __init__(self):
        self.bm = bmesh.new()
        self.tag = self.bm.verts.layers.int.new("piece")
        self.pieces = []

    def add_mesh(self, me, piece):
        """Append a Blender mesh (already in Blender space)."""
        index = len(self.pieces)
        self.pieces.append(piece)
        temp = bmesh.new()
        temp.from_mesh(me)
        layer = temp.verts.layers.int.new("piece")
        for v in temp.verts:
            v[layer] = index
        temp.to_mesh(me)
        temp.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        # from_mesh drops our layer handle; re-fetch it.
        self.tag = self.bm.verts.layers.int.get("piece")

    def add_bm(self, bm, piece, fn=None):
        """Append a bmesh built at the origin in game space, mapped through fn(game Vector)."""
        if fn:
            for v in bm.verts:
                v.co = g2b(fn(Vector(v.co)))
        else:
            for v in bm.verts:
                v.co = g2b(v.co)
        # Solidify and the axis swaps can leave faces pointing inward; AO and normals need them out.
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        me = bpy.data.meshes.new("piece")
        bm.to_mesh(me)
        bm.free()
        for poly in me.polygons:
            poly.use_smooth = True
        self.add_mesh(me, piece)

    def to_object(self, name):
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        obj = link(bpy.data.objects.new(name, me))
        obj["pieces"] = json.dumps(self.pieces)
        return obj


def skin_graph(nodes, edges, subdiv=2, branch=0.6):
    """
    Continuous tube mesh from (game position, (rx, rz)) nodes through Skin and
    Subdivision Surface; returns a Blender mesh in Blender space.
    rx is across the body, rz front to back.
    """
    me = bpy.data.meshes.new("skin")
    me.from_pydata([g2b(p) for p, _ in nodes], edges, [])
    obj = link(bpy.data.objects.new("skin", me))
    mod = obj.modifiers.new("Skin", "SKIN")
    mod.use_smooth_shade = True
    mod.branch_smoothing = branch
    layer = me.skin_vertices[0].data
    for i, (_, r) in enumerate(nodes):
        layer[i].radius = r
        layer[i].use_root = i == 0
    if subdiv:
        sub = obj.modifiers.new("Sub", "SUBSURF")
        sub.levels = subdiv
        sub.render_levels = subdiv
    deps = bpy.context.evaluated_depsgraph_get()
    out = bpy.data.meshes.new_from_object(obj.evaluated_get(deps))
    bpy.data.objects.remove(obj, do_unlink=True)
    bpy.data.meshes.remove(me)
    return out


class Graph:
    def __init__(self):
        self.nodes = []
        self.edges = []

    def add(self, p, r, parent=None):
        self.nodes.append((Vector(p), r))
        i = len(self.nodes) - 1
        if parent is not None:
            self.edges.append((parent, i))
        return i

    def chain(self, points, parent=None):
        ids = []
        for p, r in points:
            parent = self.add(p, r, parent)
            ids.append(parent)
        return ids

    def mesh(self, subdiv=2, branch=0.6):
        return skin_graph(self.nodes, self.edges, subdiv, branch)


def lerp(a, b, t):
    return a + (b - a) * t


def sphere(r, seg=16, rings=10):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    # Poles on game Y, like cylinder().
    for v in bm.verts:
        x, y, z = v.co
        v.co = Vector((x, z, -y))
    return bm


def cylinder(r0, r1, h, seg=16, caps=True):
    """Along +Y (game up), centred."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, segments=seg, radius1=r1, radius2=r0, depth=h)
    # create_cone builds along Blender Z with radius1 at -Z; we treat bm coords as game coords,
    # so swap Z (axis) into Y.
    for v in bm.verts:
        x, y, z = v.co
        v.co = Vector((x, z, -y))
    return bm


def surface_grid(nu, nv, fn, thickness=0.0):
    """A surface from fn(u in -1..1, v in -1..1) -> game point, optionally solidified."""
    bm = bmesh.new()
    rows = [[bm.verts.new(fn(-1 + 2 * i / nu, -1 + 2 * j / nv)) for j in range(nv + 1)] for i in range(nu + 1)]
    for i in range(nu):
        for j in range(nv):
            bm.faces.new((rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    if thickness:
        bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=thickness)
    return bm


def lathe(profile, seg=16, sx=1.0, sz=1.0):
    """Surface of revolution about game Y from (radius, y) pairs, bottom to top."""
    bm = bmesh.new()
    rings = []
    for r, y in profile:
        ring = [bm.verts.new((r * sx * math.sin(2 * math.pi * k / seg), y, r * sz * math.cos(2 * math.pi * k / seg))) for k in range(seg)]
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def box(w, h, d, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * w, v.co.y * h, v.co.z * d))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES")
    return bm


def torus(R, r, seg=24, sides=8):
    bm = bmesh.new()
    verts = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        ring = []
        for k in range(sides):
            b = 2 * math.pi * k / sides
            ring.append(bm.verts.new(((R + r * math.cos(b)) * math.cos(a), r * math.sin(b), (R + r * math.cos(b)) * math.sin(a))))
        verts.append(ring)
    for i in range(seg):
        for k in range(sides):
            a, b = verts[i][k], verts[(i + 1) % seg][k]
            c, d = verts[(i + 1) % seg][(k + 1) % sides], verts[i][(k + 1) % sides]
            bm.faces.new((a, b, c, d))
    return bm


def shell(bm, keep):
    """Delete faces whose centre fails keep(game point)."""
    dead = [f for f in bm.faces if not keep(f.calc_center_median())]
    bmesh.ops.delete(bm, geom=dead, context="FACES")
    return bm


def subdivide(bm, cuts=1, smooth=1.0):
    bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=cuts, use_grid_fill=True, smooth=smooth)
    return bm


def radial(me, fn):
    """
    Push each vertex of a mesh (Blender space) out from the nearest bone axis
    by fn(game point, bone, t, outward unit vector) metres.
    """
    for v in me.vertices:
        p = b2g(v.co)
        best = None
        for name in ("hips", "spine", "chest", "thigh_L", "thigh_R", "shin_L", "shin_R", "upperarm_L", "upperarm_R", "forearm_L", "forearm_R"):
            d, t, foot = seg_param(p, name)
            if best is None or d < best[0]:
                best = (d, name, t, foot)
        d, name, t, foot = best
        out = (p - foot).normalized() if d > 1e-6 else Vector((0, 0, 1))
        p2 = p + out * fn(p, name, t, out)
        v.co = g2b(p2)


# ---- Garments -----------------------------------------------------------------------
#
# Each builder returns (Parts, shape) where Parts holds the low-poly pieces. A piece is
# {"bones": [...], "role": optional fixed bone weights}. Bones not listed are never used.

TORSO_BONES = ["hips", "spine", "chest", "upperarm_L", "upperarm_R", "forearm_L", "forearm_R"]
LEG_BONES = ["hips", "thigh_L", "thigh_R", "shin_L", "shin_R"]


def arm_points(side, cuff_back=0.02, sizes=(0.085, 0.075, 0.068, 0.064)):
    sh = J["upperarm_" + side]
    el = J["forearm_" + side]
    wr = wrist(side)
    d = (wr - el).normalized()
    inset = Vector((-0.02 if side == "L" else 0.02, 0, 0))
    return [
        (sh + inset, (sizes[0], sizes[0])),
        (lerp(sh, el, 0.5), (sizes[1] * 1.04, sizes[1])),
        (el, (sizes[1], sizes[1])),
        (lerp(el, wr, 0.55), (sizes[2], sizes[2])),
        (wr - d * cuff_back, (sizes[3], sizes[3])),
    ]


def jacket(spec):
    """
    A torso tube from the hem to the collar with sleeves branching at the shoulders.
    spec: hem, waist (rx, rz), chest (rx, rz), shoulder, sleeve sizes, collar, hood.
    """
    g = Graph()
    hem = spec["hem"]
    wx, wz = spec["waist"]
    cx, cz = spec["chest"]
    rows = [
        (hem, (wx * spec.get("hem_k", 1.0), wz * spec.get("hem_k", 1.0))),
        (hem + 0.05, (wx, wz)),
    ]
    for y in (0.94, 1.06, 1.18, 1.3, 1.42, 1.52):
        if y > hem + 0.09:
            t = sstep(1.18, 1.5, y)
            rows.append((y, (lerp(wx, cx, t), lerp(wz, cz, t))))
    rows += [
        (1.6, (cx * 0.98, cz * 0.98)),
        (1.68, (cx * 0.78, cz * 0.86)),
        (1.74, (spec["collar"][0], spec["collar"][0])),
        # Subdivision rounds the end of the tube down by a few centimetres; aim above the top.
        (spec["collar"][1] + 0.045, (spec["collar"][0] * 0.97, spec["collar"][0] * 0.97)),
    ]
    ids = g.chain([((0, y, -0.005), r) for y, r in rows])
    branch = ids[[r[0] for r in rows].index(1.6)]
    for side in ("L", "R"):
        g.chain(arm_points(side, sizes=spec["sleeve"]), branch)
    parts = Parts()
    me = g.mesh(subdiv=2)
    radial(me, torso_sculpt(spec))
    if spec.get("shape"):
        radial(me, spec["shape"])
    open_collar(me, spec["collar"][1])
    dip_hem(me, hem, spec.get("hem_dip", 0.035))
    parts.add_mesh(me, {"bones": TORSO_BONES + ["hem_F", "hem_B"], "hem": hem})
    if spec.get("hood"):
        add_hood(parts, *spec["hood"])
    if spec.get("cords"):
        for s in ("L", "R"):
            base = J["cord_" + s]
            # Kept out of the bake source, or the chest bakes the cords' shadow.
            piece = {"bones": ["cord_" + s], "rigid": "cord_" + s, "nobake": True}
            parts.add_bm(cylinder(0.006, 0.006, 0.17, seg=6), piece, lambda p, b=base: b + Vector((0, -0.085, 0.012)) + p)
            parts.add_bm(sphere(0.011, 8, 6), piece, lambda p, b=base: b + Vector((0, -0.172, 0.012)) + p)
    return parts


def gauss(x, mu, sigma):
    return math.exp(-(((x - mu) / sigma) ** 2))


def torso_sculpt(spec):
    """Chest, shoulder blades and a waist on the torso tube, so it stops reading as a can."""
    pinch = spec.get("pinch", 0.008)

    def fn(p, bone, t, out):
        if bone not in ("hips", "spine", "chest"):
            # Sleeves: a little extra at the deltoid and the elbow, slimmer at the wrist.
            if bone.startswith("upperarm"):
                return 0.008 * gauss(t, 0.15, 0.2)
            return -0.004 * sstep(0.5, 1.0, t)
        h = 0.0
        h += 0.014 * gauss(p.y, 1.47, 0.09) * max(0.0, out.z) ** 1.5      # chest
        h += 0.012 * gauss(p.y, 1.55, 0.08) * max(0.0, -out.z)             # shoulder blades
        h -= pinch * gauss(p.y, 1.2, 0.09) * abs(out.x)                    # waist
        h += 0.006 * gauss(p.y, 1.06, 0.06) * max(0.0, -out.z)             # seat drape
        # Sloping shoulders: pull the top of the torso in toward the neck at the sides.
        h -= 0.025 * sstep(1.62, 1.7, p.y) * sstep(1.79, 1.73, p.y) * abs(out.x) * sstep(0.05, 0.16, abs(p.x))
        return h
    return fn


def pants_sculpt(p, bone, t, out):
    """Seat, a fuller front thigh, a kneecap and a slimmer ankle."""
    h = 0.0
    if bone in ("hips", "spine"):
        h += 0.016 * gauss(p.y, 1.04, 0.07) * max(0.0, -out.z)
    elif bone.startswith("thigh"):
        h += 0.012 * gauss(t, 0.05, 0.2) * max(0.0, -out.z)    # seat carries onto the thigh
        h += 0.008 * gauss(t, 0.45, 0.25) * max(0.0, out.z)    # quads
        h += 0.008 * gauss(t, 0.97, 0.08) * max(0.0, out.z)    # kneecap
    elif bone.startswith("shin"):
        h += 0.006 * gauss(t, 0.35, 0.2) * max(0.0, -out.z)    # calf
    return h


def open_collar(me, top):
    """
    The Skin modifier caps the collar. Open it and turn the edge in, so the collar
    is a funnel with a lip the gaiter sits in, not a lid around the neck.
    """
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.normal_update()
    # The real top after subdivision, rather than the node height.
    top = max(b2g(v.co).y for v in bm.verts if abs(b2g(v.co).x) < 0.2)
    cap = [f for f in bm.faces if b2g(f.calc_center_median()).y > top - 0.02 and b2g(f.normal).y > 0.5 and abs(b2g(f.calc_center_median()).x) < 0.2]
    bmesh.ops.delete(bm, geom=cap, context="FACES")
    rim = [e for e in bm.edges if e.is_boundary and b2g(e.verts[0].co).y > top - 0.05]
    if rim:
        made = bmesh.ops.extrude_edge_only(bm, edges=rim)
        centre = Vector((0, 0, 0))
        new = [v for v in made["geom"] if isinstance(v, bmesh.types.BMVert)]
        for v in new:
            centre += v.co
        centre /= max(1, len(new))
        for v in new:
            g = b2g(v.co)
            c = b2g(centre)
            inward = Vector((c.x - g.x, 0, c.z - g.z))
            if inward.length > 1e-6:
                inward.normalize()
            v.co = g2b(g + inward * 0.012 + Vector((0, -0.05, 0)))
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()


def dip_hem(me, hem, dip):
    """Jackets hang lower at the back than the front."""
    for v in me.vertices:
        p = b2g(v.co)
        if p.y > hem + 0.12 or abs(p.x) > 0.3:
            continue
        k = sstep(hem + 0.12, hem, p.y)
        back = sstep(0.04, -0.1, p.z)
        front = sstep(-0.02, 0.12, p.z)
        p.y += k * (-dip * back + dip * 0.3 * front)
        v.co = g2b(p)


def add_hood(parts, size, depth, pitch):
    """
    A hood folded down: a thick flap that wraps the back of the neck and lies on
    the upper back, longest at the centre, with a rolled top edge. `size` scales
    its spread, `depth` how far it sits off the back, `pitch` is unused (kept for
    the style table).
    """
    k = size / 0.12
    neck = J["hood"] + Vector((0, 0.0, 0.1))  # the hood bone sits behind the neck; wrap round the neck axis

    def point(u, v):
        t = (v + 1) / 2                      # 0 at the rolled top edge, 1 at the bottom of the flap
        phi = math.pi + u * 1.35             # round the back of the neck
        top = 1.83
        bottom = 1.63 + 0.09 * u * u          # shorter at the sides
        y = top + (bottom - top) * t
        r = 0.122 + 0.05 * t * k + 0.018 * math.sin(math.pi * min(1.0, t * 1.6)) * depth - 0.03 * sstep(0.55, 1.0, t)
        return Vector((neck.x + r * 1.05 * math.sin(phi), y, neck.z + r * math.cos(phi) - 0.01))

    parts.add_bm(surface_grid(18, 6, point, thickness=-0.02), {"bones": ["hood", "chest"], "rigid": "hood"})


def bib_top(a):
    """Top edge of a bib (game Y) at angle a round the body, 0 at the front: high chest and back panels, scooped under the arms."""
    return 1.24 + 0.27 * sstep(1.2, 0.75, abs(a)) + 0.23 * sstep(2.0, 2.5, abs(a))


def cut_bib(me):
    """Open the torso tube of bib pants along bib_top: the Skin modifier closes it with a dome."""
    bm = bmesh.new()
    bm.from_mesh(me)

    def over(p):
        return p.y > 1.2 and p.y > bib_top(math.atan2(p.x, p.z))

    bmesh.ops.delete(bm, geom=[f for f in bm.faces if over(b2g(f.calc_center_median()))], context="FACES")
    for v in bm.verts:
        p = b2g(v.co)
        if v.is_boundary and p.y > 1.2:
            p.y = bib_top(math.atan2(p.x, p.z))
            v.co = g2b(p)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()


def add_bib_straps(parts, spec):
    """Shoulder straps from the corners of the chest panel over the shoulders to the back panel."""
    fz, bz = spec["strap"]
    for sx in (1, -1):
        def point(u, v, sx=sx):
            t = (v + 1) / 2
            arc = math.sin(math.pi * t)
            x = sx * (lerp(0.08, 0.06, t) - 0.01 * arc + u * 0.016)
            return Vector((x, lerp(1.47, 1.44, t) + 0.2 * arc ** 0.8, lerp(fz, -bz, sstep(0.0, 1.0, t))))
        parts.add_bm(surface_grid(1, 10, point, thickness=0.004), {"bones": ["spine", "chest"]})


def pants(spec):
    g = Graph()
    wx, wz = spec["waist"]
    rows = [((0, 1.2, 0), (wx * 0.95, wz * 0.95)), ((0, 1.1, 0), (wx, wz)), ((0, 1.0, 0), (wx * 0.92, wz * 0.95))]
    if spec.get("bib"):
        # The bib carries the tube on up to the chest, slim enough to sit inside every jacket
        # (the racer's pinched waist is the tightest fit), so it brings its own waist row too.
        rows = [((0, y, -0.004), r) for y, r in spec["bib"]] + rows[1:]
    top = g.chain(rows)
    crotch = top[-1]
    for side in ("L", "R"):
        th = J["thigh_" + side]
        kn = J["shin_" + side]
        an = ankle(side)
        d = (an - kn).normalized()
        t0, t1, k, c, h = spec["leg"]
        g.chain([
            (lerp(th, kn, 0.18) + Vector((0, -0.04, 0)), (t0, t0)),
            (lerp(th, kn, 0.6), (t1, t1)),
            (kn, (k, k * 1.04)),
            (lerp(kn, an, 0.5), (c, c)),
            (an - d * spec.get("hem_up", 0.05), (h, h)),
        ], crotch)
    parts = Parts()
    me = g.mesh(subdiv=2)
    radial(me, pants_sculpt)
    if spec.get("shape"):
        radial(me, spec["shape"])
    if spec.get("bib"):
        cut_bib(me)
        # The chest and back panels follow the back, like the jacket over them.
        parts.add_mesh(me, {"bones": LEG_BONES + ["spine", "chest"]})
        add_bib_straps(parts, spec)
    else:
        parts.add_mesh(me, {"bones": LEG_BONES})
    return parts


def finger_chain(root, d0, curl, bends, lengths, radius, sides=6, spread=0.007, taper=0.78, root_scale=1.0):
    """
    A finger: a tube along a centreline that leaves `root` heading d0 and bends toward
    `curl` by bends[j] radians at the knuckle and at each later joint. radius is
    (half width, half thickness). The vertex count and order depend only on the number
    of joints and sides, never on the pose, so the same call with other angles gives a
    shape key. The root is left open: it sits inside the palm (root_scale below 1
    shrinks the first ring so its edge stays buried and the tube swells out of the palm).
    """
    d0, curl = Vector(d0).normalized(), Vector(curl)
    curl = (curl - d0 * curl.dot(d0)).normalized()
    side = d0.cross(curl)
    joints = [spread] + [sum(lengths[:j]) for j in range(1, len(lengths))]
    total = sum(lengths)
    stops = [0.0, 2 * spread]
    for at in joints[1:]:
        stops += [at - spread, at + spread]
    stops.append(total - radius[1] * 0.5)

    def frame(s):
        # Walk the centreline in millimetre steps; each bend is spread over a short arc.
        pos, walked, angle = Vector(root), 0.0, 0.0
        while True:
            angle = sum(b * max(0.0, min(1.0, (walked - (at - spread)) / (2 * spread))) for b, at in zip(bends, joints))
            if walked >= s:
                break
            step = min(0.001, s - walked)
            pos += (d0 * math.cos(angle) + curl * math.sin(angle)) * step
            walked += step
        return pos, -d0 * math.sin(angle) + curl * math.cos(angle)

    bm = bmesh.new()
    rings = []
    for i, s in enumerate(stops):
        pos, normal = frame(s)
        k = taper if i == len(stops) - 1 else root_scale if i == 0 else lerp(1.0, 0.93, s / total)
        rings.append([bm.verts.new(pos + side * (radius[0] * k * math.cos(2 * math.pi * q / sides)) + normal * (radius[1] * k * math.sin(2 * math.pi * q / sides))) for q in range(sides)])
    tip = bm.verts.new(frame(total)[0])
    for lo, hi in zip(rings, rings[1:]):
        for q in range(sides):
            bm.faces.new((lo[q], lo[(q + 1) % sides], hi[(q + 1) % sides], hi[q]))
    for q in range(sides):
        bm.faces.new((rings[-1][q], rings[-1][(q + 1) % sides], tip))
    return bm


# How each hand shape holds the fingers. The grip is the base mesh (a fist round a pole
# grip); relax and open become shape keys. Per shape: palm radii as factors of the fist's
# and its centre, the knuckle row (y, z), finger bends at the three joints for the index
# and the little finger (the two between are interpolated), how far the fingers fan out,
# the thumb's root, heading and bends, and how much of the mitten pad's width and
# thickness is left (it flattens to the open palm's own section, so the open mitt is
# one flat mitten and not a palm with a sleeve on it). x values are for the left hand,
# thumb side negative.
HAND_SHAPES = {
    "grip": dict(pad=(1.0, 1.0), palm=(1.0, 1.0, 1.0), centre=(-0.035, 0.0), square=1.0, knuckle=(-0.073, 0.012), bends=((1.45, 1.6, 1.0), (1.45, 1.6, 1.0)), fan=0.0,
                 thumb=((-0.015, 0.009, 0.03), (-0.717, -0.697, 0.0), (0.0, 0.0))),
    "relax": dict(pad=(0.95, 0.86), palm=(1.02, 1.0, 0.66), centre=(-0.037, 0.002), square=0.9, knuckle=(-0.076, 0.004), bends=((0.3, 0.45, 0.3), (0.55, 0.7, 0.45)), fan=0.035,
                  thumb=((-0.02, -0.004, 0.018), (-0.5, -0.82, 0.28), (0.1, 0.3))),
    "open": dict(pad=(0.94, 0.78), palm=(1.06, 0.98, 0.5), centre=(-0.04, 0.0), square=0.75, knuckle=(-0.08, 0.0), bends=((-0.05, 0.03, 0.0), (-0.05, 0.03, 0.0)), fan=0.13,
                 thumb=((-0.026, -0.012, 0.006), (-0.86, -0.5, 0.08), (0.0, -0.12))),
}


def onepiece(spec):
    """
    A one-piece suit: the jacket's torso and sleeves and the pants' legs as one tube
    graph, rooted at the crotch. Worn with no pants. It follows the torso and leg bones
    by distance, like the pants do at the hips; no hem bones.
    """
    g = Graph()
    wx, wz = spec["waist"]
    cx, cz = spec["chest"]
    hx, hz = spec["hips"]
    rows = [(1.0, (hx * 0.94, hz * 0.97)), (1.1, (hx, hz))]
    for y in (1.19, 1.3, 1.42, 1.52):
        t = sstep(1.19, 1.5, y)
        rows.append((y, (lerp(wx, cx, t), lerp(wz, cz, t))))
    rows += [
        (1.6, (cx * 0.98, cz * 0.98)),
        (1.68, (cx * 0.78, cz * 0.86)),
        (1.74, (spec["collar"][0], spec["collar"][0])),
        (spec["collar"][1] + 0.045, (spec["collar"][0] * 0.97, spec["collar"][0] * 0.97)),
    ]
    ids = g.chain([((0, y, -0.003), r) for y, r in rows])
    for side in ("L", "R"):
        g.chain(arm_points(side, sizes=spec["sleeve"]), ids[[r[0] for r in rows].index(1.6)])
        th, kn, an = J["thigh_" + side], J["shin_" + side], ankle(side)
        d = (an - kn).normalized()
        t0, t1, k, c, h = spec["leg"]
        g.chain([
            (lerp(th, kn, 0.18) + Vector((0, -0.04, 0)), (t0, t0)),
            (lerp(th, kn, 0.6), (t1, t1)),
            (kn, (k, k * 1.04)),
            (lerp(kn, an, 0.5), (c, c)),
            (an - d * 0.05, (h, h)),
        ], ids[0])
    torso = torso_sculpt(spec)

    def sculpt(p, bone, t, out):
        if bone.startswith("thigh"):
            return pants_sculpt(p, bone, t, out)
        if bone.startswith("shin"):
            # The hems bell out over the boots.
            return pants_sculpt(p, bone, t, out) + 0.024 * sstep(0.55, 1.0, t)
        h = torso(p, bone, t, out)
        if bone in ("hips", "spine", "chest"):
            # The belt stands a little proud of the cinched waist; the seat fills out below it.
            h += 0.004 * sstep(SUIT_BELT[0] - 0.012, SUIT_BELT[0], p.y) * sstep(SUIT_BELT[1] + 0.012, SUIT_BELT[1], p.y)
            h += 0.012 * gauss(p.y, 1.04, 0.07) * max(0.0, -out.z)
        return h

    parts = Parts()
    me = g.mesh(subdiv=2)
    radial(me, sculpt)
    open_collar(me, spec["collar"][1])
    parts.add_mesh(me, {"bones": TORSO_BONES + LEG_BONES[1:]})
    return parts


SUIT_BELT = (1.172, 1.214)  # bottom and top of the one-piece's belt
SUIT_GUARD = 0.42           # top of its leg hem guards


def suit_yoke(x, y):
    """Height above the one-piece's chevron yoke seam, which dips to a point at the centre front and back."""
    return y - (1.47 + 0.5 * abs(x))


def gloves(kind, shape="grip"):
    """
    Both hands in one of HAND_SHAPES. Every shape is built by the same calls in the same
    order, so the vertices line up one to one and make_low can store the other shapes as
    shape keys on the grip.
    """
    parts = Parts()
    pose = HAND_SHAPES[shape]
    for side, sgn in (("L", 1), ("R", -1)):
        m = hand_matrix(side)
        piece = {"bones": ["hand_" + side], "rigid": "hand_" + side}
        place = lambda p, m=m: m @ p
        if kind == "pipe":
            cuff = cylinder(0.05, 0.046, 0.05, seg=14)
            for v in cuff.verts:
                v.co.y += 0.035
        else:
            cuff = cylinder(0.062 if kind == "mitt" else 0.058, 0.052, 0.085, seg=16)
            for v in cuff.verts:
                v.co.y += 0.035
        parts.add_bm(cuff, piece, place)
        # Palm and knuckles: a rounded fist around the pole grip, a flatter, squarer slab as the hand opens.
        palm = sphere(1.0, 16, 10)
        w, h, d = (0.048, 0.06, 0.05) if kind == "mitt" else (0.043, 0.055, 0.045) if kind == "glove" else (0.038, 0.05, 0.04)
        px, py, pz = pose["palm"]
        sq = pose["square"]
        for v in palm.verts:
            x, y = (math.copysign(abs(c) ** sq, c) for c in (v.co.x, v.co.y))
            v.co = Vector((x * w * px, y * h * py + pose["centre"][0], v.co.z * d * pz + pose["centre"][1]))
        parts.add_bm(palm, piece, place)
        ky, kz = pose["knuckle"]
        ky *= h / 0.055
        down, front = Vector((0, -1, 0)), Vector((0, 0, 1))
        # Fingers hang from the knuckles and curl forward and up into the palm: one mitten pad or four fingers.
        if kind == "mitt":
            bends = [lerp(a, b, 0.5) for a, b in zip(*pose["bends"])]
            pad = finger_chain((sgn * 0.006 * pose["pad"][0], ky + 0.012, kz), down, front, bends, (0.034, 0.044, 0.028),
                               (0.051 * pose["pad"][0], 0.0285 * pose["pad"][1]), sides=10, taper=0.66, root_scale=0.78)
            parts.add_bm(pad, piece, place)
        else:
            r = 0.012 if kind == "glove" else 0.0105
            gap = 0.019 if kind == "glove" else 0.017
            for k in range(4):
                across = -sgn * (1.5 - k) * gap           # the index finger is next to the thumb
                lean = -sgn * (1.5 - k) * pose["fan"]
                heading = Vector((math.sin(lean), -math.cos(lean), 0))
                bends = [lerp(a, b, k / 3) for a, b in zip(*pose["bends"])]
                length = (0.95, 1.0, 0.94, 0.8)[k]
                f = finger_chain((across * (1 + 0.6 * pose["fan"]), ky + 0.004 * abs(1.5 - k) ** 2 / 2.25, kz), heading, front, bends,
                                 (0.03 * length, 0.046 * length, 0.024 * length), (r, r))
                parts.add_bm(f, piece, place)
        root, heading, bends = pose["thumb"]
        tr = 0.019 if kind == "mitt" else 0.014
        mirror = lambda p: Vector((sgn * p[0], p[1], p[2]))
        # A wider palm carries the thumb further out.
        root = (root[0] * w / 0.043, root[1], root[2])
        thumb = finger_chain(mirror(root), mirror(heading), mirror((0.6, -0.4, 0.7)), bends, (0.032, 0.03) if kind == "mitt" else (0.031, 0.027), (tr, tr * 0.95), taper=0.8)
        parts.add_bm(thumb, piece, place)
    return parts


def add_hand_keys(obj, kind):
    """
    Shape keys relax_L, relax_R, open_L, open_R on a glove mesh: each moves one hand from
    the grip to that shape. Triangulating adds no vertices, so the other shapes' vertices
    (built by the same calls) still match the low mesh one to one.
    """
    pieces = json.loads(obj["pieces"])
    tag = obj.data.attributes.get("piece")
    hand = [pieces[tag.data[i].value]["rigid"][-1] for i in range(len(obj.data.vertices))]
    shapes = {}
    for shape in ("relax", "open"):
        parts = gloves(kind, shape)
        shapes[shape] = [v.co.copy() for v in parts.bm.verts]
        parts.bm.free()
        if len(shapes[shape]) != len(obj.data.vertices):
            raise RuntimeError(f"{obj.name}: the {shape} hand has {len(shapes[shape])} vertices, the grip {len(obj.data.vertices)}")
    obj.shape_key_add(name="Basis", from_mix=False)
    for shape in ("relax", "open"):
        for side in ("L", "R"):
            key = obj.shape_key_add(name=f"{shape}_{side}", from_mix=False)
            for i, co in enumerate(shapes[shape]):
                if hand[i] == side:
                    key.data[i].co = co
            key.value = 0.0
    # Everything after this (unwrap, bakes, weights) must see the grip.
    obj.active_shape_key_index = 0


def head_part(kind):
    parts = Parts()
    hm = head_matrix()
    rigid = {"bones": ["head"], "rigid": "head"}
    place = lambda p: hm @ p
    if kind == "face":
        skull = sphere(0.105, 20, 14)
        for v in skull.verts:
            v.co = Vector((v.co.x * 0.92, v.co.y * 1.08 + 0.135, v.co.z))
        parts.add_bm(skull, rigid, place)
        # Neck gaiter pulled up over the nose to just under the goggles.
        # Wide where it tucks into the collar, slack folds round the neck, snug over the chin and nose.
        # Slim below the chin so high collars sit outside it.
        profile = [(0.084, -0.08), (0.082, -0.05), (0.08, -0.015), (0.084, 0.02), (0.084, 0.04), (0.095, 0.07), (0.1, 0.095), (0.094, 0.108), (0.05, 0.113), (0.001, 0.114)]
        gaiter = lathe(profile, 24, sx=0.97, sz=1.04)
        for v in gaiter.verts:
            # The chin pushes the front forward; the back of the neck stays slim.
            front = max(0.0, v.co.z) / 0.1
            v.co.z += 0.012 * front * sstep(0.0, 0.06, v.co.y) * sstep(0.11, 0.07, v.co.y)
        parts.add_bm(gaiter, {"bones": ["head", "chest"], "neck": True}, place)
        nose = sphere(0.022, 10, 8)
        for v in nose.verts:
            v.co = Vector((v.co.x * 0.75, v.co.y * 1.1 + 0.115, v.co.z * 0.9 + 0.1))
        parts.add_bm(nose, rigid, place)
    elif kind == "helmet":
        dome = sphere(0.134, 28, 16)
        # Brim level with the top of the goggles at the front, sweeping down over the ears.
        shell(dome, lambda c: c.y > lerp(0.032, -0.045, sstep(0.75, 1.4, math.atan2(abs(c.x), c.z))))
        for v in dome.verts:
            v.co = Vector((v.co.x, v.co.y * 1.0, v.co.z * 1.1))
        for v in dome.verts:
            v.co.y += 0.165
        # Shell thickness: solidify.
        bmesh.ops.solidify(dome, geom=list(dome.faces), thickness=-0.012)
        parts.add_bm(dome, rigid, place)
        for s in (1, -1):
            ear = sphere(1.0, 12, 8)
            for v in ear.verts:
                v.co = Vector((v.co.x * 0.012 + s * 0.127, v.co.y * 0.045 + 0.12, v.co.z * 0.043 - 0.012))
            parts.add_bm(ear, rigid, place)
    elif kind == "beanie":
        cap = sphere(0.124, 24, 14)
        shell(cap, lambda c: c.y > -0.02)
        for v in cap.verts:
            v.co = Vector((v.co.x * 1.02, v.co.y * 1.0 + 0.15, v.co.z * 1.07))
        bmesh.ops.solidify(cap, geom=list(cap.faces), thickness=-0.01)
        parts.add_bm(cap, rigid, place)
        cuff = cylinder(0.129, 0.131, 0.055, seg=24, caps=False)
        for v in cuff.verts:
            v.co = Vector((v.co.x, v.co.y + 0.155, v.co.z * 1.07))
        bmesh.ops.solidify(cuff, geom=list(cuff.faces), thickness=0.008)
        parts.add_bm(cuff, rigid, place)
        pom = sphere(0.045, 14, 10)
        pb = J["pom"] - J["head"]
        for v in pom.verts:
            v.co = Vector((v.co.x, v.co.y, v.co.z)) + pb + Vector((0, 0.005, 0))
        parts.add_bm(pom, {"bones": ["pom"], "rigid": "pom"}, place)
    elif kind == "cap":
        crown = sphere(0.122, 24, 14)
        shell(crown, lambda c: c.y > -0.01)
        for v in crown.verts:
            v.co = Vector((v.co.x, v.co.y * 0.95 + 0.17, v.co.z * 1.07))
        bmesh.ops.solidify(crown, geom=list(crown.faces), thickness=-0.008)
        parts.add_bm(crown, rigid, place)
        brim = cylinder(0.11, 0.11, 0.008, seg=20)
        for v in brim.verts:
            # Set above the goggle frame and tipped up a little, so it clears the goggles under it.
            v.co = Vector((v.co.x * 0.95, v.co.y + 0.2015 + v.co.z * 0.04, v.co.z * 0.75 + 0.15))
        shell(brim, lambda c: True)
        parts.add_bm(brim, rigid, place)
        button = sphere(0.012, 8, 6)
        for v in button.verts:
            v.co.y += 0.29
        parts.add_bm(button, rigid, place)
    elif kind == "hair":
        # Short hair for the hats that leave the head bare below them: a shell over the
        # skull from the temples round the back, from just over the top of the gaiter up
        # to where every hat has taken over. It stays inside the snug goggle strap and
        # every hat's crown, and its edges turn in to the skull so nothing gapes.
        front = 1.02  # radians from straight ahead where the hair starts, just behind the goggle frame's ends

        def hair_point(u, v):
            a = math.pi + u * (math.pi - front)
            edge = sstep(1.0, 0.86, abs(u))
            # The hairline: lowest at the nape, a little higher over the ears, with a sideburn at the front; ragged.
            low = 0.092 + 0.012 * sstep(0.25, 0.6, abs(u)) * sstep(1.0, 0.8, abs(u)) + 0.004 * math.sin(a * 11.0) * edge
            t = (v + 1) / 2
            lip = sstep(0.0, 0.2, t)                 # the bottom row tucks in under the hair
            y = lerp(low, 0.215, max(0.0, (t - 0.2) / 0.8)) + 0.004 * (1 - lip)
            k = math.sqrt(max(0.05, 1 - ((y - 0.135) / 0.113) ** 2))
            # Off the skull by a centimetre at the nape (clear of the gaiter), thinning toward the crown.
            thick = lerp(0.0105, 0.004, sstep(0.105, 0.2, y)) * edge * lip - 0.003 * (1 - edge * lip)
            return Vector(((0.097 * k + thick) * math.sin(a), y, (0.105 * k + thick) * math.cos(a)))

        parts.add_bm(surface_grid(26, 5, hair_point), rigid, place)
    elif kind == "pom":
        # A tall chunky bobble hat: a deep rolled cuff, a crown that stands well above
        # the head, and a big pom on the pom bone. The cuff has the same girth as the
        # beanie's so one goggle strap fits both. No inner skin: the head fills it.
        def worn_back(bm):
            # Pulled down over the ears and the nape, sitting higher over the goggles at the front.
            for v in bm.verts:
                a = math.atan2(abs(v.co.x), v.co.z)
                v.co.y += 0.04 * sstep(1.35, 0.55, a) * sstep(0.335, 0.2, v.co.y)

        crown = lathe([(0.1, 0.133), (0.122, 0.128), (0.126, 0.16), (0.1275, 0.2), (0.126, 0.238), (0.119, 0.272), (0.102, 0.302), (0.074, 0.324),
                       (0.038, 0.336), (0.001, 0.339)], 24, sz=1.07)
        worn_back(crown)
        parts.add_bm(crown, rigid, place)
        cuff = lathe([(0.125, 0.127), (0.134, 0.121), (0.137, 0.137), (0.137, 0.178), (0.1345, 0.197), (0.127, 0.202)], 24, sz=1.045)
        worn_back(cuff)
        parts.add_bm(cuff, rigid, place)
        pom = sphere(0.066, 16, 10)
        pb = J["pom"] - J["head"]
        for v in pom.verts:
            # Lumpy, so the silhouette reads as yarn and not a ball.
            v.co = v.co * (1 + 0.1 * noise.noise(v.co * 38.0)) + pb + Vector((0, 0.078, 0))
        parts.add_bm(pom, {"bones": ["pom"], "rigid": "pom"}, place)
    elif kind == "bucket":
        # A bucket hat: a tapered flat-topped crown and a soft brim that starts above the
        # goggles and droops toward its edge, so the goggles and their strap sit under it.
        crown = lathe([(0.129, 0.203), (0.1275, 0.24), (0.124, 0.27), (0.114, 0.288), (0.085, 0.297), (0.045, 0.3), (0.001, 0.301)], 24, sz=1.07)
        parts.add_bm(crown, rigid, place)
        inner, outer, drop = 0.126, 0.196, 0.03
        brim = lathe([(lerp(inner, outer, t), 0.207 - drop * t ** 1.8) for t in (0.0, 0.3, 0.55, 0.8, 1.0)], 24, sz=1.07)
        for v in brim.verts:
            a = math.atan2(v.co.x, v.co.z)
            t = max(0.0, (math.hypot(v.co.x, v.co.z / 1.07) - inner) / (outer - inner))
            # It hangs lower round the sides and back, where it shades the goggle strap.
            v.co.y -= 0.022 * t ** 1.8 * sstep(0.7, 1.6, abs(a))
            # Narrower and limper at the sides, where an arm thrown round the head would meet it.
            side = math.sin(a) ** 2
            pull = 1 - 0.3 * side * t * (outer - inner) / max(1e-6, math.hypot(v.co.x, v.co.z / 1.07))
            v.co.x *= pull
            v.co.z *= pull
            v.co.y -= 0.02 * t ** 1.8 * side
            # Soft cloth: the edge wanders up and down a little.
            v.co.y += t * t * (0.006 * math.sin(3 * a + 1.0) + 0.004 * math.sin(5 * a + 0.4))
        bmesh.ops.solidify(brim, geom=list(brim.faces), thickness=0.006)
        parts.add_bm(brim, rigid, place)
    elif kind == "visor":
        # A helmet with a built-in visor. The shell is cut high over the face, comes down
        # over the cheeks and ears, and the lens swings from a hinge at each temple.
        dome = sphere(0.134, 28, 16)

        def rim(a):
            side = lerp(0.045, -0.062, sstep(0.9, 1.25, a))
            return lerp(side, -0.04, sstep(2.2, 2.8, a))

        shell(dome, lambda c: c.y > rim(math.atan2(abs(c.x), c.z)))
        for v in dome.verts:
            v.co = Vector((v.co.x, v.co.y + 0.165, v.co.z * 1.1))
        bmesh.ops.solidify(dome, geom=list(dome.faces), thickness=-0.012)
        parts.add_bm(dome, rigid, place)
        span = 1.5

        def visor_point(u, v, grow=0.0, lift=0.0):
            # u runs round the face between the hinges, v from the bottom edge to the top.
            t = abs(u)
            top = 0.222 - 0.014 * t * t - 0.04 * t ** 6
            bottom = 0.097 + 0.056 * t ** 4
            y = lerp(bottom, top, (v + 1) / 2) + lift
            # Above the hinge line it follows the shell (0.146 outside) 3 mm out; below, it tucks in toward the chin.
            dy = y - 0.165
            r = (math.sqrt(max(1e-6, 0.149 ** 2 - dy * dy)) if dy > 0 else 0.149 - 0.02 * (dy / 0.068) ** 2) + grow
            a = u * span
            return Vector((r * math.sin(a), y, r * 1.1 * math.cos(a)))

        parts.add_bm(surface_grid(22, 5, visor_point), {"bones": ["head"], "rigid": "head", "material": "lens"}, place)
        # A frame along the top edge of the lens, and a seal from its bottom edge in to
        # the gaiter so nothing shows between the two.
        parts.add_bm(surface_grid(22, 1, lambda u, v: visor_point(u, 1.0, grow=0.003, lift=0.004 + 0.007 * v), thickness=0.003), rigid, place)

        def seal_point(u, v):
            edge = visor_point(u * 0.8, -1.0)
            a = u * 0.8 * span
            inner = Vector((0.097 * math.sin(a), edge.y + 0.006, 0.117 * math.cos(a)))
            return lerp(edge, inner, (v + 1) / 2)

        parts.add_bm(surface_grid(16, 1, seal_point, thickness=0.003), rigid, place)
        for sx in (1, -1):
            hinge = cylinder(0.021, 0.021, 0.009, seg=12)
            for v in hinge.verts:
                x, y, z = v.co
                v.co = Vector((sx * 0.1495 + y, 0.163 + x, z + 0.149 * 1.1 * math.cos(span)))
            parts.add_bm(hinge, rigid, place)
    elif kind in ("goggles", "goggles_helmet", "goggles_snug"):
        # A frame wrapped round the face: tall at the middle with a nose cut-out,
        # tapering to rounded ends at the temples; a lens standing proud of it on a
        # rim; strap round the back.
        reach = 1.22

        def goggle_point(a, v, grow=0.0, inset=1.0):
            a *= inset
            t = abs(a) / reach
            half = 0.037 * (1 - 0.3 * t * t) * math.sqrt(max(0.0, 1 - t ** 8)) * inset
            bottom = -half + 0.024 * math.exp(-((a / 0.2) ** 2))
            y = 0.157 + bottom + (half - bottom) * (v + 1) / 2
            r = 0.128 + grow
            return Vector((r * math.sin(a), y, r * 1.1 * math.cos(a) - 0.004))

        parts.add_bm(surface_grid(30, 4, lambda u, v: goggle_point(u * reach, v), thickness=-0.013), rigid, place)

        # A toric lens: it leaves the rim 11 mm off the frame and bulges further toward
        # the middle, across the face and (less) from top to bottom, like a real
        # double lens. The rim's depth also keeps it proud of a beanie's cuff.
        def lens_point(u, v):
            return goggle_point(u * reach, v * 0.82, grow=0.011 + 0.007 * (1 - u * u) + 0.005 * (1 - v * v), inset=0.92)

        parts.add_bm(surface_grid(26, 4, lens_point), {"bones": ["head"], "rigid": "head", "material": "lens"}, place)
        # The rim: a wall from the lens edge back to the frame, flaring out a little.
        edge = [(-1 + 2 * i / 26, 1.0) for i in range(26)] + [(1.0, 1 - 2 * j / 4) for j in range(4)]
        edge += [(1 - 2 * i / 26, -1.0) for i in range(26)] + [(-1.0, -1 + 2 * j / 4) for j in range(4)]
        rim = bmesh.new()
        loops = [[rim.verts.new(fn(u, v)) for u, v in edge] for fn in (
            lambda u, v: goggle_point(u * reach, v * 0.82, grow=0.0115, inset=0.92),
            lambda u, v: goggle_point(u * reach, v * 0.93, grow=0.0, inset=0.965))]
        for i in range(len(edge)):
            k = (i + 1) % len(edge)
            rim.faces.new((loops[0][i], loops[0][k], loops[1][k], loops[1][i]))
        parts.add_bm(rim, rigid, place)
        if kind == "goggles":
            # Round the head, just outside a beanie's cuff (0.137 by 0.143), which it would otherwise cut through.
            start, rx, rz, rise, height, half, ease = reach * 0.97, 0.139, 0.1455, 0.0, 0.158, 0.017, 0.12
        elif kind == "goggles_snug":
            # Hugging the head (over head_hair) just above the ears, for hats that leave the head bare there.
            # It runs below the cap's crown and inside it, and comes in from the frame over a longer stretch.
            start, rx, rz, rise, height, half, ease = reach * 0.97, 0.108, 0.116, 0.0, 0.148, 0.011, 0.5
        else:
            # Round the outside of the helmet shell (head_helmet: 0.146 by 0.161), climbing a little toward the back.
            # It leaves the frame where the shell's brim starts to cover the temples.
            start, rx, rz, rise, height, half, ease = 0.98, 0.1485, 0.1635, 0.012, 0.158, 0.017, 0.12

        def strap_point(u, v):
            a = math.pi + (math.pi - start) * u
            # Outriggers: the first few degrees step out from the frame to the strap's radius.
            out = sstep(0.0, ease, (1 - abs(u)) * (math.pi - start))
            back = sstep(0.5, -0.9, math.cos(a))
            return Vector((lerp(0.131, rx, out) * math.sin(a), height + rise * back + v * half, lerp(0.131 * 1.1, rz, out) * math.cos(a)))

        parts.add_bm(surface_grid(24, 1, strap_point, thickness=0.003), rigid, place)
        if kind == "goggles_helmet":
            # The clip on the back of the helmet that holds the strap.
            clip = box(0.034, 0.03, 0.009, bevel=0.002)
            for v in clip.verts:
                v.co += Vector((0, 0.158 + rise, -rz - 0.003))
            parts.add_bm(clip, rigid, place)
    return parts


# ---- Styles -------------------------------------------------------------------------

def puff(step, depth):
    """Quilted baffles: bulge between stitch lines every `step` metres along the bone."""
    def fn(p, bone, t, out):
        s = p.y if bone in ("hips", "spine", "chest") else (t * (SEG[bone][1] - SEG[bone][0]).length)
        phase = (s / step) % 1.0
        return depth * (math.sin(math.pi * phase) ** 0.6 - 0.6)
    return fn


def flare_hem(amount):
    def fn(p, bone, t, out):
        return amount * sstep(1.1, 0.85, p.y) if bone in ("hips", "spine") else 0.0
    return fn


def baggy_pants(p, bone, t, out):
    # Loose fabric pooling over the boot and bagging at the knee.
    if bone.startswith("shin"):
        return 0.018 * sstep(0.55, 1.0, t)
    if bone.startswith("thigh"):
        return 0.008 * math.sin(math.pi * t)
    return 0.0


ANORAK_FLAP = (1.39, 1.46)  # bottom and top of the pouch flap
ANORAK_SIDE_ZIP = 1.2        # top of the side zip
BIB_CUFF = 0.37              # top of the bib pants' scuff guards


def bib_vent(sx):
    """Ends of a bib pants thigh vent zip: down the outside of the thigh, a little to the front."""
    th, kn = J["thigh_L" if sx > 0 else "thigh_R"], J["shin_L" if sx > 0 else "shin_R"]
    return lerp(th, kn, 0.62) + Vector((0, 0, 0.02)), lerp(th, kn, 0.22) + Vector((0, 0, 0.035))


def anorak_shape(p, bone, t, out):
    """The anorak's kangaroo pouch, fuller toward its bottom with a flap along the top, and the storm flap at the neck."""
    if bone not in ("hips", "spine", "chest") or out.z < 0.2:
        return 0.0
    pouch = sstep(0.165, 0.135, abs(p.x)) * sstep(1.12, 1.15, p.y) * sstep(ANORAK_FLAP[1] + 0.01, ANORAK_FLAP[1] - 0.015, p.y)
    h = pouch * (0.012 + 0.007 * sstep(1.34, 1.16, p.y) + 0.004 * sstep(ANORAK_FLAP[0] - 0.015, ANORAK_FLAP[0] + 0.005, p.y))
    h += 0.005 * sstep(0.034, 0.02, abs(p.x - 0.008)) * sstep(1.5, 1.53, p.y)
    return h


def bib_pants(p, bone, t, out):
    # A straight roomy leg: a little fullness at the knee and over the boot, less than the baggy pants.
    if bone.startswith("shin"):
        return 0.008 * sstep(0.5, 1.0, t)
    if bone.startswith("thigh"):
        return 0.005 * math.sin(math.pi * t)
    return 0.0


GARMENTS = {
    # Jackets
    "jacket_shell": dict(kind="jacket", tex=1024, spec=dict(hem=1.0, waist=(0.205, 0.15), chest=(0.215, 0.158), collar=(0.118, 1.875), sleeve=(0.088, 0.077, 0.07, 0.066), hood=(0.115, 1.0, -0.4))),
    "jacket_parkrat": dict(kind="jacket", tex=1024, spec=dict(hem=0.8, hem_k=1.05, waist=(0.235, 0.172), chest=(0.235, 0.17), collar=(0.112, 1.79), sleeve=(0.098, 0.09, 0.085, 0.08), hood=(0.13, 1.15, -0.25), shape=flare_hem(0.02))),
    "jacket_racer": dict(kind="jacket", tex=1024, spec=dict(hem=1.06, waist=(0.182, 0.13), chest=(0.198, 0.142), collar=(0.118, 1.88), sleeve=(0.074, 0.064, 0.058, 0.055))),
    "jacket_hoodie": dict(kind="jacket", tex=1024, spec=dict(hem=0.98, hem_k=0.94, waist=(0.212, 0.155), chest=(0.218, 0.158), collar=(0.105, 1.78), sleeve=(0.09, 0.082, 0.075, 0.062), hood=(0.128, 1.1, -0.3), cords=True)),
    "jacket_puffer": dict(kind="jacket", tex=1024, spec=dict(hem=1.02, waist=(0.215, 0.16), chest=(0.225, 0.168), collar=(0.122, 1.865), sleeve=(0.094, 0.084, 0.078, 0.07), shape=puff(0.085, 0.012))),
    "jacket_anorak": dict(kind="jacket", tex=1024, spec=dict(hem=0.92, hem_k=0.98, hem_dip=0.035, pinch=0.0, waist=(0.228, 0.168), chest=(0.228, 0.166), collar=(0.122, 1.85), sleeve=(0.096, 0.088, 0.082, 0.07), hood=(0.125, 1.1, -0.3), shape=anorak_shape)),
    # A one-piece suit, worn with no pants. hem is where its front zip ends, at the crotch.
    "jacket_onepiece": dict(kind="jacket", tex=1024, spec=dict(onepiece=True, hem=1.0, pinch=0.014, hips=(0.176, 0.138), waist=(0.184, 0.134), chest=(0.204, 0.148), collar=(0.118, 1.865),
                                                               sleeve=(0.084, 0.074, 0.067, 0.063), leg=(0.108, 0.098, 0.09, 0.088, 0.096))),
    # Pants
    "pants_baggy": dict(kind="pants", tex=1024, spec=dict(waist=(0.19, 0.145), leg=(0.118, 0.108, 0.1, 0.098, 0.106), shape=baggy_pants)),
    "pants_slim": dict(kind="pants", tex=1024, spec=dict(waist=(0.175, 0.13), leg=(0.1, 0.09, 0.083, 0.08, 0.084))),
    "pants_race": dict(kind="pants", tex=1024, spec=dict(waist=(0.165, 0.122), leg=(0.093, 0.083, 0.076, 0.072, 0.074), hem_up=0.09)),
    "pants_bib": dict(kind="pants", tex=1024, spec=dict(waist=(0.164, 0.118), leg=(0.114, 0.104, 0.097, 0.095, 0.1), shape=bib_pants,
                                                        bib=[(1.6, (0.144, 0.104)), (1.5, (0.15, 0.108)), (1.4, (0.152, 0.109)), (1.3, (0.15, 0.107)), (1.2, (0.152, 0.108))], strap=(0.086, 0.09))),
    # Hands
    "gloves_mitt": dict(kind="gloves", tex=512, spec="mitt"),
    "gloves_glove": dict(kind="gloves", tex=512, spec="glove"),
    "gloves_pipe": dict(kind="gloves", tex=512, spec="pipe"),
    # Head
    "head_face": dict(kind="head", tex=512, spec="face"),
    "head_goggles": dict(kind="head", tex=512, spec="goggles"),
    "head_goggles_helmet": dict(kind="head", tex=512, spec="goggles_helmet"),
    "head_goggles_snug": dict(kind="head", tex=512, spec="goggles_snug"),
    "head_hair": dict(kind="head", tex=512, spec="hair"),
    "head_helmet": dict(kind="head", tex=512, spec="helmet"),
    "head_beanie": dict(kind="head", tex=512, spec="beanie"),
    "head_cap": dict(kind="head", tex=512, spec="cap"),
    "head_pom": dict(kind="head", tex=512, spec="pom"),
    "head_bucket": dict(kind="head", tex=512, spec="bucket"),
    "head_visor": dict(kind="head", tex=512, spec="visor"),
}


def make_low(name):
    g = GARMENTS[name]
    builder = {"jacket": jacket, "pants": pants, "gloves": gloves, "head": head_part}[g["kind"]]
    if g["kind"] == "jacket" and g["spec"].get("onepiece"):
        builder = onepiece
    parts = builder(g["spec"])
    obj = parts.to_object(name)
    obj["kind"] = g["kind"]
    # Triangulate now so the baked tangent space matches the exported tangents.
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
    bm.to_mesh(obj.data)
    bm.free()
    for p in obj.data.polygons:
        p.use_smooth = True
    if g["kind"] == "gloves":
        add_hand_keys(obj, g["spec"])
    return obj


# ---- Detail (normal map) -----------------------------------------------------------------

def fbm(p, scale, octaves=3):
    total, amp, freq = 0.0, 1.0, scale
    for _ in range(octaves):
        total += amp * noise.noise(p * freq)
        amp *= 0.5
        freq *= 2.0
    return total


def groove(d, width, depth):
    """A stitched seam: a groove `width` wide at distance d from the seam line."""
    return -depth * math.exp(-((d / width) ** 2))


def fabric_detail(name, p, n, piece):
    """Height offset (metres) for the displaced bake source."""
    kind = GARMENTS[name]["kind"]
    suit = name == "jacket_onepiece"  # a jacket above the crotch, pants below it
    h = 0.0
    if kind in ("jacket", "pants"):
        # Soft draping folds and fine creases.
        h += 0.0032 * fbm(p, 8.0, 2) + 0.0007 * noise.noise(p * 70.0)
        # Concertina rings at elbows and knees, deepest on the inside of the bend.
        for joint, reach, freq, inside in (("forearm_L", 0.1, 75, 1), ("forearm_R", 0.1, 75, 1), ("shin_L", 0.11, 62, -1), ("shin_R", 0.11, 62, -1)):
            d = (p - J[joint]).length
            if d < reach * 1.7:
                m = math.exp(-((d / reach) ** 2))
                bend = 0.6 + 0.6 * max(0.0, inside * n.z)
                h += 0.005 * m * bend * math.sin(d * freq + 3 * noise.noise(p * 12.0))
        # Fabric hangs: long vertical folds that wander with noise.
        if kind == "jacket" and p.y < 1.4:
            a = math.atan2(p.x, p.z)
            hang = sstep(1.4, 1.1, p.y) * (sstep(1.0, 1.08, p.y) if suit else 1.0)
            h += 0.0022 * hang * math.sin(a * 9 + 2.5 * noise.noise(p * 6.0))
        if kind == "jacket":
            # Compression creases where the jacket bunches over the hips.
            h += 0.003 * gauss(p.y, 1.18, 0.05) * math.sin(p.y * 140 + 3 * noise.noise(p * 10.0)) * min(1.0, abs(n.x) * 1.5 + 0.3)
        if kind == "pants" or suit:
            # Bunched fabric over the boots.
            for s in ("L", "R"):
                d = (p - ankle(s)).length
                if d < 0.25:
                    h += 0.004 * sstep(0.25, 0.08, d) * math.sin(p.y * 90 + 4 * noise.noise(p * 15.0))
            # Inseam and outseam, knee panels and a waistband.
            if name != "pants_bib" and not suit:
                h += groove(abs(p.y - 1.15), 0.002, 0.0012)
            if name in ("pants_baggy", "pants_slim", "pants_bib"):
                w, hh = (0.07, 0.12) if name == "pants_baggy" else (0.06, 0.1) if name == "pants_slim" else (0.072, 0.13)
                for s in ("L", "R"):
                    k = J["shin_" + s]
                    if p.z > k.z + 0.03:
                        d = math.sqrt(((p.x - k.x) / w) ** 2 + ((p.y - k.y - 0.02) / hh) ** 2)
                        h += groove(abs(d - 1.0) * w, 0.0018, 0.0016) + 0.0012 * sstep(1.0, 0.9, d)
            # Long folds down the legs, deeper on baggy pants.
            for s in ("L", "R"):
                if p.y < 1.0 and (p.x > 0) == (s == "L"):
                    d, t, foot = seg_param(p, "thigh_" + s) if p.y > J["shin_" + s].y else seg_param(p, "shin_" + s)
                    a = math.atan2(p.x - foot.x, p.z - foot.z)
                    h += (0.0025 if name == "pants_baggy" else 0.0018 if name == "pants_bib" else 0.0012) * math.sin(a * 6 + 2 * noise.noise(p * 5.0))
            for s, sx in (("L", 1), ("R", -1)):
                if p.y < 1.0:
                    d, t, foot = seg_param(p, "thigh_" + s) if p.y > J["shin_" + s].y else seg_param(p, "shin_" + s)
                    side_dir = (p - foot)
                    side_dir.y = 0
                    if side_dir.length > 1e-6:
                        side_dir.normalize()
                        h += groove(abs(side_dir.z), 0.05, 0.0012)
            if name == "pants_baggy":
                # Cargo pockets on the outside of the thighs.
                for s, sx in (("L", 1), ("R", -1)):
                    c = lerp(J["thigh_" + s], J["shin_" + s], 0.45)
                    if sx * p.x > abs(c.x):
                        dy = abs(p.y - c.y) - 0.07
                        dz = abs(p.z - c.z) - 0.06
                        edge = max(dy, dz)
                        if edge < 0.01:
                            h += 0.003 * sstep(0.0, -0.01, edge) + groove(edge, 0.0015, 0.0015)
                        flap = abs(p.y - (c.y + 0.07))
                        if abs(p.z - c.z) < 0.065:
                            h += groove(flap - 0.025, 0.0015, 0.0012)
            if name == "pants_bib":
                # Scuff guards round the cuffs, zipped thigh vents, and on the bib a zipped chest pocket and the strap buckles.
                h += groove(abs(p.y - BIB_CUFF), 0.002, 0.0016) + 0.0012 * sstep(BIB_CUFF, BIB_CUFF - 0.01, p.y)
                for sx in (1, -1):
                    lo, hi = bib_vent(sx)
                    if sx * p.x > 0 and lo.y - 0.01 < p.y < hi.y + 0.01:
                        d = abs(p.z - lerp(lo.z, hi.z, (p.y - lo.y) / (hi.y - lo.y)))
                        h += 0.0014 * math.exp(-((d / 0.004) ** 2)) * (0.75 + 0.25 * math.sin(p.y * 900)) + groove(d - 0.011, 0.002, 0.001)
                if p.z > 0.05 and p.y > 1.3:
                    edge = max(abs(p.x) - 0.075, abs(p.y - 1.39) - 0.05)
                    h += 0.0018 * sstep(0.0, -0.008, edge) + groove(edge, 0.002, 0.0016)
                    h += 0.0014 * math.exp(-((abs(p.y - 1.425) / 0.004) ** 2)) * (abs(p.x) < 0.065)
            if name == "pants_race":
                for s in ("L", "R"):
                    d, t, foot = seg_param(p, "shin_" + s)
                    if p.z > foot.z + 0.03 and t < 0.8:
                        h += 0.004
        if kind == "jacket":
            # Zip down the front.
            if p.z > 0 and p.y > GARMENTS[name]["spec"]["hem"] + 0.02 and name not in ("jacket_hoodie", "jacket_parkrat", "jacket_anorak"):
                d = abs(p.x)
                h += 0.0016 * math.exp(-((d / 0.004) ** 2)) * (0.75 + 0.25 * math.sin(p.y * 900))
                h += groove(d - 0.012, 0.002, 0.0012)
            if name == "jacket_parkrat" and p.z > 0 and p.y > 1.45:
                # Half zip at the neck.
                d = abs(p.x)
                h += 0.0016 * math.exp(-((d / 0.004) ** 2))
            # Armhole and side seams.
            for s, sx in (("L", 1), ("R", -1)):
                d = (p - (J["upperarm_" + s] + Vector((-sx * 0.02, 0, 0)))).length
                h += groove(abs(d - 0.1), 0.002, 0.0014)
            if abs(p.y - 1.6) < 0.01 and abs(p.x) < 0.2:
                h += groove(abs(p.y - 1.6), 0.002, 0.0012)
            hem = GARMENTS[name]["spec"]["hem"]
            if not suit:
                h += groove(abs(p.y - (hem + 0.04)), 0.002, 0.0012)
            else:
                # Belt with a buckle and keepers, the chevron yoke seam, and the hem guards' top edge.
                if abs(p.x) < 0.24 and SUIT_BELT[0] - 0.01 < p.y < SUIT_BELT[1] + 0.01:
                    on = sstep(SUIT_BELT[0] - 0.003, SUIT_BELT[0], p.y) * sstep(SUIT_BELT[1] + 0.003, SUIT_BELT[1], p.y)
                    h += 0.002 * on + groove(min(abs(p.y - SUIT_BELT[0]), abs(p.y - SUIT_BELT[1])), 0.0015, 0.0014)
                    if p.z > 0 and abs(p.x) < 0.034:
                        h += 0.0022 * on * sstep(0.034, 0.03, abs(p.x)) - 0.0012 * on * sstep(0.02, 0.016, abs(p.x))
                    for kx in (-0.13, 0.13):
                        h += 0.0015 * on * sstep(0.01, 0.007, abs(p.x - kx))
                if abs(p.x) < 0.22 and p.y > 1.4:
                    h += groove(abs(suit_yoke(p.x, p.y)), 0.002, 0.0016)
                h += groove(abs(p.y - SUIT_GUARD), 0.002, 0.0016) + 0.0012 * sstep(SUIT_GUARD, SUIT_GUARD - 0.01, p.y)
            if name == "jacket_puffer":
                # Box stitching between the baffles.
                phase = (p.y / 0.085) % 1.0
                h += groove(min(phase, 1 - phase) * 0.085, 0.0018, 0.003)
                h += 0.0008 * noise.noise(p * 40.0)
            if name == "jacket_hoodie":
                # Rib cuffs and hem, and a kangaroo pocket.
                if p.y < hem + 0.07:
                    h += 0.0012 * math.sin(math.atan2(p.x, p.z) * 90)
                for s in ("L", "R"):
                    d = (p - wrist(s)).length
                    if d < 0.07:
                        a = math.atan2(p.x - wrist(s).x, p.z - wrist(s).z)
                        h += 0.0012 * math.sin(a * 40)
                if p.z > 0.05 and 1.04 < p.y < 1.26 and abs(p.x) < 0.15:
                    edge = max(abs(p.x) - 0.15 + (1.26 - p.y) * 0.0, abs(p.y - 1.15) - 0.11)
                    h += 0.003 + groove(edge, 0.002, 0.002)
            if name == "jacket_anorak":
                # Crisp ripstop: a faint grid in the weave.
                h += 0.0003 * math.sin(p.x * 420) * math.sin(p.y * 420)
                if p.z > 0.05:
                    # The pouch: a stitched outline, a flap along its top with snaps, hand openings down the sides.
                    edge = max(abs(p.x) - 0.15, abs(p.y - (1.135 + ANORAK_FLAP[1]) / 2) - (ANORAK_FLAP[1] - 1.135) / 2)
                    h += groove(edge, 0.0022, 0.002)
                    if abs(p.x) < 0.152:
                        h += groove(p.y - ANORAK_FLAP[0], 0.002, 0.002) + 0.0016 * sstep(ANORAK_FLAP[0], ANORAK_FLAP[0] + 0.006, p.y) * sstep(ANORAK_FLAP[1], ANORAK_FLAP[1] - 0.006, p.y)
                    if 1.17 < p.y < ANORAK_FLAP[0] - 0.02:
                        h += groove(abs(p.x) - 0.128, 0.004, 0.0022)
                    for sx in (1, -1):
                        h += 0.0018 * sstep(0.011, 0.007, math.hypot(p.x - sx * 0.11, p.y - sum(ANORAK_FLAP) / 2))
                    # Storm flap over the half zip, stitched down its edges, with the zip showing below it.
                    d = abs(p.x - 0.008)
                    if p.y > 1.52:
                        h += 0.0018 * sstep(0.024, 0.02, d) + groove(d - 0.017, 0.0015, 0.0012)
                    elif p.y > 1.475:
                        h += 0.0016 * math.exp(-((abs(p.x) / 0.004) ** 2)) * (0.75 + 0.25 * math.sin(p.y * 900))
                # Side zip up from the hem on the rider's left.
                if p.x > 0.12 and abs(p.z) < 0.03 and hem + 0.02 < p.y < ANORAK_SIDE_ZIP:
                    h += 0.0016 * math.exp(-((p.z / 0.004) ** 2)) * (0.75 + 0.25 * math.sin(p.y * 900)) + groove(abs(p.z) - 0.012, 0.002, 0.0012)
            if name == "jacket_racer":
                # Panel seams curving down the flanks.
                for sx in (1, -1):
                    line = 0.13 + 0.05 * math.sin((p.y - 1.0) * 4)
                    h += groove(abs(sx * p.x - line), 0.002, 0.0014) if sx * p.x > 0 else 0
            if name in ("jacket_shell", "jacket_parkrat") and p.z > 0.08:
                # Hand pocket zips and a chest pocket.
                for sx in (1, -1):
                    c = Vector((sx * 0.11, hem + 0.14 if name == "jacket_shell" else 1.12, 0))
                    du = abs((p.x - c.x) * 0.5 - sx * (p.y - c.y)) / 1.1
                    if abs(p.y - c.y) < 0.07:
                        h += groove(du, 0.0025, 0.0016)
                if name == "jacket_shell" and 1.4 < p.y < 1.48 and -0.16 < p.x < -0.05:
                    h += groove(abs(p.y - 1.46), 0.0018, 0.0015)
    elif kind == "gloves":
        h += 0.0008 * fbm(p, 60.0, 2)
        if GARMENTS[name]["spec"] != "pipe":
            for s in ("L", "R"):
                d = (p - J["hand_" + s]).length
                h += groove(abs(d - 0.05), 0.0015, 0.0012)
    elif kind == "head":
        part = GARMENTS[name]["spec"]
        if part == "beanie":
            a = math.atan2(p.x - J["head"].x, p.z)
            h += 0.0012 * math.sin(a * 40) * (1 if p.y < J["head"].y + 0.19 else 0.5)
        elif part == "hair":
            # Strands combed down and back, in clumps.
            a = math.atan2(p.x, p.z)
            h += 0.0014 * math.sin(a * 70 + 2.5 * noise.noise(p * 14.0)) + 0.0012 * fbm(p, 30.0, 2)
        elif part == "pom":
            if piece.get("rigid") == "pom":
                # Fluff: deep soft lumps and a finer fuzz over them.
                h += 0.004 * fbm(p, 55.0, 2) + 0.0015 * noise.noise(p * 190.0)
            else:
                # Chunky rib: half as many ribs as the beanie and twice as deep, with the stitches showing along them.
                a = math.atan2(p.x - J["head"].x, p.z)
                h += 0.0026 * math.sin(a * 22) * (1 + 0.25 * math.sin((p.y - J["head"].y) * 260 + a * 22))
        elif part == "bucket":
            r = math.hypot(p.x, p.z / 1.07)
            hy = p.y - J["head"].y
            if r > 0.13 and hy < 0.215:
                # Rows of stitching round the brim.
                h += groove(abs(((r - 0.13) / 0.011) % 1.0 - 0.5) * 0.011, 0.0012, 0.0009)
            else:
                # Crown panels, a top seam and a band at the base.
                a = math.atan2(p.x, p.z)
                h += groove(abs(math.sin(2 * a)) * 0.06, 0.0015, 0.001) if hy < 0.285 else 0
                h += groove(abs(hy - 0.286), 0.0015, 0.001) + 0.0012 * sstep(0.232, 0.229, hy)
            h += 0.0005 * noise.noise(p * 90.0)
        elif part == "face":
            if p.y < J["head"].y + 0.11:
                # Knit and a few slack rings where the gaiter bunches at the neck.
                h += 0.0005 * math.sin(math.atan2(p.x, p.z) * 70) + 0.0012 * fbm(p, 25.0, 2)
                h += 0.0025 * sstep(0.04, -0.02, p.y - J["head"].y) * math.sin((p.y - J["head"].y) * 160 + 2 * noise.noise(p * 20.0))
        elif part in ("helmet", "visor"):
            for x in (-0.045, 0.0, 0.045):
                if p.y > J["head"].y + 0.25 and abs(p.x - x) < 0.01:
                    h -= 0.004 * (1 if -0.06 < p.z < 0.06 else 0)
        elif part == "cap":
            a = math.atan2(p.x, p.z)
            for k in range(6):
                h += groove(abs(math.sin(a - k * math.pi / 3)) * 0.12, 0.0015, 0.001) if p.y > J["head"].y + 0.19 else 0
    return h


# ---- Masks (R accent, G trim) in game space, vectorised over texels -----------------------

def knee_panels(P, w, h):
    """Articulated knee panels: tall rounded patches on the front of each knee."""
    out = np.zeros(len(P))
    for s in ("L", "R"):
        k = J["shin_" + s]
        d = np.sqrt(((P[:, 0] - k.x) / w) ** 2 + ((P[:, 1] - k.y - 0.02) / h) ** 2)
        out = np.maximum(out, smoothstep(1.03, 0.97, d) * (P[:, 2] > k.z + 0.03))
    return out


def masks(name, P):
    """P: (N, 3) game-space positions. Returns accent, trim in 0..1."""
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    zero = np.zeros(len(P))
    accent, trim = zero.copy(), zero.copy()
    kind = GARMENTS[name]["kind"]
    e = 0.002  # edge softness

    def near(point, r):
        d = np.linalg.norm(P - np.array(point), axis=1)
        return smoothstep(r + e, r - e, d)

    sleeve = smoothstep(0.235, 0.245, np.abs(x))
    torso = 1 - sleeve
    if kind == "jacket":
        spec = GARMENTS[name]["spec"]
        hem = spec["hem"]
        cuffs = np.maximum(near(wrist("L"), 0.055), near(wrist("R"), 0.055))
        collar = smoothstep(1.73 - e, 1.73 + e, y) * torso
        hemband = smoothstep(hem + 0.035 + e, hem + 0.035 - e, y)
        if name == "jacket_shell":
            yoke = smoothstep(1.6 - e, 1.6 + e, y) * torso
            shoulders = np.maximum(near(J["upperarm_L"], 0.1), near(J["upperarm_R"], 0.1)) * sleeve
            accent = np.maximum.reduce([yoke, shoulders, collar, hemband, cuffs])
            trim = smoothstep(0.006, 0.004, np.abs(x)) * (z > 0) * (y > hem + 0.035) * (y < 1.8)
        elif name == "jacket_parkrat":
            # Tall-tee: contrast hood, cuffs and a small chest patch.
            hood = near(J["hood"] + Vector((0, 0.0, -0.03)), 0.15) * (z < -0.04) * (y > 1.71) * smoothstep(0.17, 0.15, np.abs(x))
            patch = (z > 0.05) * smoothstep(0.035 + e, 0.035 - e, np.abs(x + 0.09)) * smoothstep(0.022 + e, 0.022 - e, np.abs(y - 1.5))
            accent = np.maximum.reduce([hood, cuffs, collar, patch])
            trim = smoothstep(0.005, 0.003, np.abs(x)) * (z > 0) * (y > 1.5) * (y < 1.8)
        elif name == "jacket_racer":
            side_panel = smoothstep(0.0, 0.004, np.abs(x) - (0.13 + 0.05 * np.sin((y - 1.0) * 4))) * torso
            sleeve_stripe = sleeve * smoothstep(0.03 + e, 0.03 - e, np.abs(z - 0.0 + 0.0 * x)) * (y > 1.25)
            accent = np.maximum.reduce([side_panel, sleeve_stripe, collar, cuffs])
            trim = smoothstep(0.006, 0.004, np.abs(x)) * (z > 0) * (y > hem) * (y < 1.85)
        elif name == "jacket_hoodie":
            # Rib hem and cuffs in the accent colour, cord tips in trim.
            accent = np.maximum(smoothstep(hem + 0.07 + e, hem + 0.07 - e, y), cuffs)
            trim = np.maximum(near(J["cord_L"] + Vector((0, -0.172, 0.012)), 0.014), near(J["cord_R"] + Vector((0, -0.172, 0.012)), 0.014))
        elif name == "jacket_anorak":
            # Contrast hood, pouch flap and storm flap; zips, snaps and the zip pull in trim.
            # The body, sleeves and pouch stay in the base colour for prints.
            hood = near(J["hood"] + Vector((0, 0.0, -0.03)), 0.15) * (z < -0.04) * (y > 1.71) * smoothstep(0.17, 0.15, np.abs(x))
            front = (z > 0.05) * torso
            flap = front * smoothstep(0.152 + e, 0.152 - e, np.abs(x)) * smoothstep(ANORAK_FLAP[0] - e, ANORAK_FLAP[0] + e, y) * smoothstep(ANORAK_FLAP[1] + e, ANORAK_FLAP[1] - e, y)
            storm = front * smoothstep(0.02 + e, 0.02 - e, np.abs(x - 0.008)) * (y > 1.52)
            accent = np.maximum.reduce([hood, flap, storm])
            snaps = front * np.maximum.reduce([smoothstep(0.008 + e, 0.008 - e, np.hypot(x - sx * 0.11, y - sum(ANORAK_FLAP) / 2)) for sx in (1, -1)])
            neck_zip = front * smoothstep(0.005, 0.003, np.abs(x)) * (y > 1.475) * (y < 1.52)
            pull = front * smoothstep(0.007 + e, 0.007 - e, np.abs(x)) * smoothstep(0.012 + e, 0.012 - e, np.abs(y - 1.487))
            side_zip = (x > 0.12) * torso * smoothstep(0.006, 0.004, np.abs(z)) * (y > hem + 0.035) * (y < ANORAK_SIDE_ZIP)
            trim = np.maximum.reduce([snaps, neck_zip, pull, side_zip])
        elif name == "jacket_onepiece":
            # Chevron yoke, shoulders, collar, cuffs and the leg hem guards; zip and belt in trim.
            # The chest below the yoke, the back, the sleeves and the legs stay in the base colour for prints.
            yoke = smoothstep(-e, e, y - (1.47 + 0.5 * np.abs(x))) * torso
            shoulders = np.maximum(near(J["upperarm_L"], 0.1), near(J["upperarm_R"], 0.1)) * sleeve
            guards = smoothstep(SUIT_GUARD + e, SUIT_GUARD - e, y)
            accent = np.maximum.reduce([yoke, shoulders, collar, cuffs, guards])
            belt = smoothstep(SUIT_BELT[0] - e, SUIT_BELT[0] + e, y) * smoothstep(SUIT_BELT[1] + e, SUIT_BELT[1] - e, y) * torso
            trim = np.maximum(belt, smoothstep(0.006, 0.004, np.abs(x)) * (z > 0) * (y > 1.03) * (y < 1.84))
        elif name == "jacket_puffer":
            accent = np.maximum.reduce([collar, cuffs, hemband])
            trim = smoothstep(0.006, 0.004, np.abs(x)) * (z > 0) * (y > hem) * (y < 1.82)
    elif kind == "pants":
        if name == "pants_baggy":
            for side in ("L", "R"):
                th, kn = J["thigh_" + side], J["shin_" + side]
                c = lerp(th, kn, 0.45)
                sx = 1 if side == "L" else -1
                pocket = (sx * x > abs(c.x)) * smoothstep(0.075, 0.07, np.abs(y - c.y)) * smoothstep(0.065, 0.06, np.abs(z - c.z))
                accent = np.maximum(accent, pocket)
            accent = np.maximum(accent, 0.55 * knee_panels(P, 0.07, 0.12))
        elif name == "pants_slim":
            accent = 0.5 * knee_panels(P, 0.06, 0.1)
            accent = np.maximum(accent, smoothstep(0.24, 0.2, y) * 1.0)  # cuff guards
        elif name == "pants_race":
            # Contrast outer stripe and padded shins.
            for side in ("L", "R"):
                sx = 1 if side == "L" else -1
                accent = np.maximum(accent, (sx * x > 0) * smoothstep(0.02, 0.015, np.abs(z)) * (y < 1.1))
            trim = np.maximum(near(lerp(J["shin_L"], ankle("L"), 0.4) + Vector((0, 0, 0.07)), 0.09), near(lerp(J["shin_R"], ankle("R"), 0.4) + Vector((0, 0, 0.07)), 0.09))
        elif name == "pants_bib":
            # Knee panels and scuff guards round the cuffs; vent zips, the chest pocket zip and the strap buckles in trim.
            accent = np.maximum(0.7 * knee_panels(P, 0.072, 0.13), smoothstep(BIB_CUFF + e, BIB_CUFF - e, y))
            for sx in (1, -1):
                lo, hi = bib_vent(sx)
                on = (sx * x > 0) * (y > lo.y) * (y < hi.y)
                trim = np.maximum(trim, on * smoothstep(0.006, 0.004, np.abs(z - (lo.z + (hi.z - lo.z) * (y - lo.y) / (hi.y - lo.y)))))
                trim = np.maximum(trim, (z > 0.03) * smoothstep(0.022 + e, 0.022 - e, np.abs(x - sx * 0.078)) * smoothstep(0.016 + e, 0.016 - e, np.abs(y - 1.475)))
            trim = np.maximum(trim, (z > 0.05) * smoothstep(0.005, 0.003, np.abs(y - 1.425)) * (np.abs(x) < 0.065))
        if name != "pants_bib":
            trim = np.maximum(trim, smoothstep(1.17, 1.19, y))  # belt line
    elif kind == "gloves":
        # Cuff accent and a palm patch facing back toward the body.
        for side in ("L", "R"):
            hm = hand_matrix(side)
            local = (np.array(hm.inverted().to_3x3()) @ (P - np.array(J["hand_" + side])).T).T
            near_hand = np.linalg.norm(P - np.array(J["hand_" + side]), axis=1) < 0.15
            cuff = (local[:, 1] > 0.0) * near_hand
            palm = (local[:, 2] < -0.01) * (local[:, 1] < 0.0) * near_hand
            if GARMENTS[name]["spec"] == "pipe":
                accent = np.maximum(accent, palm * 1.0)
            else:
                accent = np.maximum(accent, cuff * 1.0)
                trim = np.maximum(trim, palm * 1.0)
    elif kind == "head":
        part = GARMENTS[name]["spec"]
        hy = J["head"].y
        if part == "face":
            # Skin above the gaiter at the front, hair round the back; gaiter colour below.
            above = smoothstep(hy + 0.111, hy + 0.115, y)
            front = smoothstep(0.02, 0.05, z)
            accent = np.maximum(above * front, near(J["head"] + Vector((0, 0.115, 0.1)), 0.028))
            trim = above * (1 - front)
        elif part == "helmet":
            trim = np.maximum(smoothstep(0.03, 0.02, np.abs(y - (hy + 0.125))) * (np.abs(x) > 0.11), smoothstep(hy + 0.125, hy + 0.12, y))
            trim = np.maximum(trim, ((y > hy + 0.28) * (np.abs(z) < 0.06) * (np.minimum.reduce([np.abs(x + 0.045), np.abs(x), np.abs(x - 0.045)]) < 0.008)) * 1.0)
        elif part == "beanie":
            band = smoothstep(0.012, 0.008, np.abs(y - (hy + 0.165)))
            accent = np.maximum(band, near(J["pom"], 0.06))
        elif part == "cap":
            accent = np.maximum((z > 0.1) * (y < hy + 0.2), (z > 0.143) * (y < hy + 0.235)) * 1.0  # the front of the crown's edge and the brim
            trim = near(J["head"] + Vector((0, 0.29, 0)), 0.02)
        elif part == "pom":
            # Cuff and pom in the accent colour, like the beanie's band and pom.
            lift = 0.04 * smoothstep(1.35, 0.55, np.arctan2(np.abs(x), z))
            cuff = (y - hy - lift < 0.21) * smoothstep(0.129, 0.131, np.hypot(x, z / 1.07))  # the crown stays inside 0.1275
            accent = np.maximum(cuff, near(J["pom"] + Vector((0, 0.078, 0)), 0.085) * (y > hy + 0.325))
        elif part == "bucket":
            # A band round the base of the crown; eyelets on each side in trim.
            crown = np.hypot(x, z / 1.07) < 0.132
            accent = crown * smoothstep(0.23 + e, 0.23 - e, y - hy) * 1.0
            trim = np.maximum.reduce([smoothstep(0.007 + e, 0.007 - e, np.hypot(z - dz, y - hy - 0.262)) for dz in (-0.018, 0.018)]) * (np.abs(x) > 0.1) * crown
        elif part == "visor":
            # Lower rim and vents in trim like the plain helmet; the visor's frame and hinges in the accent colour.
            rim = smoothstep(hy + 0.125, hy + 0.12, y)
            trim = np.maximum(rim, ((y > hy + 0.28) * (np.abs(z) < 0.06) * (np.minimum.reduce([np.abs(x + 0.045), np.abs(x), np.abs(x - 0.045)]) < 0.008)) * 1.0)
            hinges = (np.abs(x) > 0.1445) * (np.hypot(y - hy - 0.163, z - 0.0116) < 0.0225)
            frame = (np.sqrt(x * x + (y - hy - 0.165) ** 2 + (z / 1.1) ** 2) > 0.1505) * (y > hy + 0.165) * (np.abs(x) < 0.1445)
            accent = np.maximum(hinges, frame) * 1.0
        elif part in ("goggles", "goggles_helmet", "goggles_snug"):
            trim = smoothstep(0.02, -0.01, z)  # the strap round the back takes the trim (accent) colour
    return np.clip(accent, 0, 1), np.clip(trim, 0, 1)


# ---- Pipeline steps ----------------------------------------------------------------------

def uv_unwrap(obj):
    select_only(obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.01, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin=0.01, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def set_hands_open(obj, value):
    """Hold a glove's hands open (1) or in the grip (0) through its shape keys; no-op for other garments."""
    if obj.data.shape_keys:
        for block in obj.data.shape_keys.key_blocks[1:]:
            block.value = value if block.name.startswith("open") else 0.0


def bake_copy(obj, suffix):
    """
    A copy of the low mesh to bake from, without shape keys (bmesh would carry them along
    and rewrite them on to_mesh). A glove is copied with its hands open: in the grip the
    insides of the fingers lie against the palm, so normals and occlusion baked there
    come out as blotches the moment the hand opens.
    """
    copy = obj.copy()
    copy.data = obj.data.copy()
    copy.name = obj.name + suffix
    link(copy)
    keys = obj.data.shape_keys
    if keys:
        basis = keys.key_blocks[0].data
        opened = [basis[i].co + sum((b.data[i].co - basis[i].co for b in keys.key_blocks[1:] if b.name.startswith("open")), Vector())
                  for i in range(len(basis))]
        copy.shape_key_clear()
        for v, co in zip(copy.data.vertices, opened):
            v.co = co
    return copy


def make_high(obj):
    """A denser copy of the low mesh with the fabric detail pushed out along the normals."""
    hi = bake_copy(obj, "_hi")
    bm = bmesh.new()
    bm.from_mesh(hi.data)
    levels = 2 if len(bm.verts) < 6000 else 1
    for _ in range(levels):
        # Smooth cuts follow the curved surface, so the bake does not pick up facets.
        bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=1, use_grid_fill=True, smooth=1.0)
        bm.normal_update()
    bm.normal_update()
    tag = bm.verts.layers.int.get("piece")
    pieces = json.loads(obj["pieces"])
    for v in bm.verts:
        p = b2g(v.co)
        n = b2g(v.normal)
        piece = pieces[v[tag]] if tag else {}
        v.co = v.co + v.normal * fabric_detail(obj.name, p, n, piece)
    if tag:
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if pieces[v[tag]].get("nobake")], context="VERTS")
    bm.to_mesh(hi.data)
    bm.free()
    return hi


def without_nobake(obj):
    """A copy of the low mesh minus the pieces flagged nobake."""
    copy = bake_copy(obj, "_occ")
    bm = bmesh.new()
    bm.from_mesh(copy.data)
    tag = bm.verts.layers.int.get("piece")
    pieces = json.loads(obj["pieces"])
    if tag:
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if pieces[v[tag]].get("nobake")], context="VERTS")
    bm.to_mesh(copy.data)
    bm.free()
    copy.hide_render = False
    return copy


def bake_image(name, size, float_buffer=False):
    img = bpy.data.images.get(name)
    if img:
        bpy.data.images.remove(img)
    img = bpy.data.images.new(name, size, size, alpha=False, float_buffer=float_buffer)
    if not float_buffer:
        img.colorspace_settings.name = "Non-Color"
    return img


def bake_material(obj, image, emit=None):
    """Temporary material whose active image node receives the bake."""
    mat = bpy.data.materials.new(obj.name + "_bake")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    if emit == "position":
        geo = nt.nodes.new("ShaderNodeNewGeometry")
        em = nt.nodes.new("ShaderNodeEmission")
        nt.links.new(geo.outputs["Position"], em.inputs["Color"])
        nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    else:
        bsdf = nt.nodes.new("ShaderNodeBsdfDiffuse")
        nt.links.new(bsdf.outputs[0], out.inputs["Surface"])
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    nt.nodes.active = tex
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    return mat


def bake(obj, name, size):
    """Bakes normal, AO and position; builds the mask image. Returns (normal, mask) images."""
    scene = bpy.context.scene
    for o in scene.objects:
        o.hide_render = o is not obj
    # Normal from the displaced copy. Gloves bake both this and the occlusion with open hands (see bake_copy).
    set_hands_open(obj, 1.0)
    hi = make_high(obj)
    hi.hide_render = False
    normal = bake_image(name + "_n", size)
    bake_material(obj, normal)
    bake_material(hi, bake_image(name + "_tmp", 8))
    select_only(hi, obj, active=obj)
    scene.render.bake.margin = 8
    bpy.ops.object.bake(type="NORMAL", use_selected_to_active=True, cage_extrusion=0.006, max_ray_distance=0.012, normal_space="TANGENT", margin=8)
    mesh = hi.data
    bpy.data.objects.remove(hi, do_unlink=True)
    bpy.data.meshes.remove(mesh)
    # Ambient occlusion from an undetailed copy without the nobake pieces, so the
    # drawstrings cast no shadow on the chest. (Baking it from the displaced copy
    # starts rays inside the folds and blots the map.)
    occluder = without_nobake(obj)
    ao = bake_image(name + "_ao", size)
    bake_material(obj, ao)
    bake_material(occluder, bake_image(name + "_tmp", 8))
    select_only(occluder, obj, active=obj)
    scene.cycles.samples = 96
    scene.world = scene.world or bpy.data.worlds.new("RiderWorld")
    scene.world.light_settings.distance = 0.2
    bpy.ops.object.bake(type="AO", use_selected_to_active=True, cage_extrusion=0.002, max_ray_distance=0.004, margin=8)
    mesh = occluder.data
    bpy.data.objects.remove(occluder, do_unlink=True)
    bpy.data.meshes.remove(mesh)
    # Position, to evaluate the colour masks per texel (on the grip: the masks are written for it).
    set_hands_open(obj, 0.0)
    pos = bake_image(name + "_pos", size, float_buffer=True)
    bake_material(obj, pos, emit="position")
    scene.cycles.samples = 1
    bpy.ops.object.bake(type="EMIT", margin=8)
    P = np.array(pos.pixels[:], dtype=np.float32).reshape(-1, 4)[:, :3]
    P = np.stack([P[:, 0], P[:, 2], -P[:, 1]], axis=1)  # to game space
    accent, trim = masks(name, P)
    A = np.array(ao.pixels[:], dtype=np.float32).reshape(-1, 4)[:, 0]
    A = 0.35 + 0.65 * A  # keep creases dark but not black
    mask = bake_image(name + "_mask", size)
    px = np.ones((size * size, 4), dtype=np.float32)
    px[:, 0], px[:, 1], px[:, 2] = accent, trim, A
    mask.pixels = px.ravel()
    for img in (pos, ao):
        bpy.data.images.remove(img)
    for o in scene.objects:
        o.hide_render = False
    return normal, mask


def export_material(obj, name, normal, mask):
    """Base colour carries the mask (read as data in the game), plus the baked normal map."""
    for m in list(obj.data.materials):
        obj.data.materials.clear()
        if m.users == 0:
            bpy.data.materials.remove(m)
    mats = {}
    for slot in ("cloth", "lens"):
        mat = bpy.data.materials.new(f"{name}|{slot}")
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        if slot == "cloth":
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = mask
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
            ntex = nt.nodes.new("ShaderNodeTexImage")
            ntex.image = normal
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        mats[slot] = mat
    obj.data.materials.append(mats["cloth"])
    pieces = json.loads(obj["pieces"])
    if any(p.get("material") == "lens" for p in pieces):
        obj.data.materials.append(mats["lens"])
        tag = obj.data.attributes.get("piece")
        for poly in obj.data.polygons:
            piece = pieces[tag.data[poly.vertices[0]].value]
            poly.material_index = 1 if piece.get("material") == "lens" else 0


def skin_weights(obj, arm):
    """Distance-based weights to the bones each piece may follow, at most four per vertex."""
    pieces = json.loads(obj["pieces"])
    tag = obj.data.attributes.get("piece")
    groups = {b.name: obj.vertex_groups.new(name=b.name) for b in arm.data.bones}
    for v in obj.data.vertices:
        piece = pieces[tag.data[v.index].value]
        p = b2g(v.co)
        if piece.get("rigid"):
            groups[piece["rigid"]].add([v.index], 1.0, "REPLACE")
            continue
        w = {}
        for bone in piece["bones"]:
            if bone in ("hem_F", "hem_B"):
                continue
            d, t, foot = seg_param(p, bone)
            w[bone] = 1.0 / max(d, 0.03) ** 6
        if piece.get("neck"):
            w = {"head": sstep(J["head"].y - 0.04, J["head"].y + 0.04, p.y) + 1e-4, "chest": 1 - sstep(J["head"].y - 0.04, J["head"].y + 0.04, p.y) + 1e-4}
        total = sum(w.values())
        w = {k: val / total for k, val in w.items()}
        # Jacket hem follows the hem bones; a long hem also follows the thighs.
        if "hem" in piece:
            hem = piece["hem"]
            f = sstep(hem + 0.16, hem, p.y) * 0.85
            if f > 0:
                front = sstep(-0.06, 0.06, p.z)
                w = {k: val * (1 - f) for k, val in w.items()}
                w["hem_F"] = f * front
                w["hem_B"] = f * (1 - front)
            if p.y < 1.0:
                k = sstep(1.0, 0.82, p.y) * 0.5
                side = "thigh_L" if p.x > 0 else "thigh_R"
                w = {b: val * (1 - k) for b, val in w.items()}
                w[side] = w.get(side, 0) + k
        top = sorted(w.items(), key=lambda kv: -kv[1])[:4]
        total = sum(val for _, val in top) or 1.0
        for bone, val in top:
            if val / total > 1e-3:
                groups[bone].add([v.index], val / total, "REPLACE")
    obj.parent = arm
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm


def build_garment(name, arm):
    obj = make_low(name)
    uv_unwrap(obj)
    normal, mask = bake(obj, name, GARMENTS[name]["tex"])
    export_material(obj, name, normal, mask)
    skin_weights(obj, arm)
    return {"name": name, "verts": len(obj.data.vertices), "tris": sum(len(p.vertices) - 2 for p in obj.data.polygons)}


def export(path=None):
    path = path or os.path.join(OUT_DIR, "rider.glb")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    objs = [o for o in bpy.context.scene.objects if o.type in ("MESH", "ARMATURE")]
    select_only(*objs, active=bpy.context.scene.objects["RiderRig"])
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, use_active_scene=True, export_skins=True, export_tangents=True,
        export_image_format="JPEG", export_jpeg_quality=88, export_animations=False,
        # Morph targets: only the gloves have shape keys (the hand shapes).
        export_morph=True, export_morph_normal=True, export_morph_tangent=False,
        export_yup=True, export_def_bones=False, export_influence_nb=4, export_vertex_color="NONE",
        export_attributes=False, export_extras=False,
    )
    return path


def build_all(names=None):
    fresh_scene()
    arm = build_armature()
    report = [build_garment(n, arm) for n in (names or GARMENTS)]
    return {"garments": report, "file": export()}


if __name__ == "__main__" and bpy.app.background:
    print(build_all())
