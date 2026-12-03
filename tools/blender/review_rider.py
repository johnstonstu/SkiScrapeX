"""
Review renders of the rider built by build_rider.py: one outfit in a skiing
stance, shaded the way the game shades it (mask colours, baked normal map,
AO), from the front, three-quarter, side and back, saved as one strip.

    ns = {"REPO": r"<repo>"}
    exec(open(r"<repo>/tools/blender/build_rider.py").read(), ns)
    ns["build_all"]()
    exec(open(r"<repo>/tools/blender/review_rider.py").read(), ns)
    ns["review"]({"jacket": "shell", ...}, r"<out.png>")
    ns["review"](..., closeup="hand", shape_keys={"open_L": 1.0})
    ns["review_hands"]("mitt", r"<out.png>")

Run after build_all in the same namespace; it swaps the garments' materials
for preview ones, so export first.
"""
import bpy
import math
import os
import numpy as np
from mathutils import Matrix, Vector

STANCE = {
    # Game-space rotations (radians) about X (+ tips forward) and Z (+ toward the rider's left).
    "spine": (0.22, 0), "chest": (0.12, 0), "head": (-0.3, 0),
    "thigh_L": (-0.75, -0.06), "thigh_R": (-0.75, 0.06), "shin_L": (1.05, 0), "shin_R": (1.05, 0),
    "upperarm_L": (-0.75, -0.4), "upperarm_R": (-0.75, 0.4), "forearm_L": (-0.7, 0), "forearm_R": (-0.7, 0),
}

DEFAULT_COLOURS = {
    "jacket": ("#d42a2f", "#8f1c20", "#1b1f24"),
    "pants": ("#27313f", "#1c232d", "#1b1f24"),
    "gloves": ("#17191d", "#8f1c20", "#4b5058"),
    "gloves_pipe": ("#2b2f36", "#7a6450", "#1b1f24"),
    "head_face": ("#59606b", "#e2b08a", "#3b2a20"),
    "head_goggles": ("#15181c", "#15181c", "#8f1c20"),
    "head_helmet": ("#f2f5f8", "#f2f5f8", "#15181c"),
    "head_beanie": ("#f2f5f8", "#8f1c20", "#1b1f24"),
    "head_cap": ("#f2f5f8", "#8f1c20", "#8f1c20"),
    "head_goggles_helmet": ("#15181c", "#15181c", "#8f1c20"),
    "head_goggles_snug": ("#15181c", "#15181c", "#8f1c20"),
    "head_hair": ("#3b2a20", "#3b2a20", "#3b2a20"),
    "jacket_onepiece": ("#2f6fb5", "#f2c230", "#1b1f24"),
    "head_pom": ("#f2f5f8", "#8f1c20", "#1b1f24"),
    "head_bucket": ("#c9b48a", "#8f1c20", "#1b1f24"),
    "head_visor": ("#f2f5f8", "#8f1c20", "#15181c"),
    "pants_bib": ("#27313f", "#3b4a5e", "#c9ccd1"),
}


def srgb(hexcolour):
    h = hexcolour.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c) + (1.0,)


def preview_material(name, colours, roughness=0.8):
    mask = bpy.data.images.get(name + "_mask")
    normal = bpy.data.images.get(name + "_n")
    mat = bpy.data.materials.new(name + "_preview")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = mask
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(tex.outputs["Color"], sep.inputs["Color"])
    base, accent, trim = (nt.nodes.new("ShaderNodeRGB") for _ in range(3))
    for node, value in zip((base, accent, trim), colours):
        node.outputs[0].default_value = srgb(value)
    mix1 = nt.nodes.new("ShaderNodeMix")
    mix1.data_type = "RGBA"
    nt.links.new(sep.outputs["Red"], mix1.inputs["Factor"])
    nt.links.new(base.outputs[0], mix1.inputs["A"])
    nt.links.new(accent.outputs[0], mix1.inputs["B"])
    mix2 = nt.nodes.new("ShaderNodeMix")
    mix2.data_type = "RGBA"
    nt.links.new(sep.outputs["Green"], mix2.inputs["Factor"])
    nt.links.new(mix1.outputs["Result"], mix2.inputs["A"])
    nt.links.new(trim.outputs[0], mix2.inputs["B"])
    ao = nt.nodes.new("ShaderNodeMix")
    ao.data_type = "RGBA"
    ao.blend_type = "MULTIPLY"
    ao.inputs["Factor"].default_value = 1.0
    nt.links.new(mix2.outputs["Result"], ao.inputs["A"])
    nt.links.new(sep.outputs["Blue"], ao.inputs["B"])
    nt.links.new(ao.outputs["Result"], bsdf.inputs["Base Color"])
    if normal:
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = normal
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def lens_material():
    mat = bpy.data.materials.new("lens_preview")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = srgb("#ff7a1a")
    bsdf.inputs["Roughness"].default_value = 0.1
    bsdf.inputs["Metallic"].default_value = 0.6
    return mat


def pose_stance(arm, stance=STANCE):
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1, 0, 0, 0)
    for name, (rx, rz) in stance.items():
        pb = arm.pose.bones[name]
        # Game X is Blender X; game Z is Blender -Y.
        r = Matrix.Rotation(rx, 3, "X") @ Matrix.Rotation(-rz, 3, "Y")
        rest = pb.bone.matrix_local.to_3x3()
        pb.rotation_quaternion = (rest.inverted() @ r @ rest).to_quaternion()
    bpy.context.view_layer.update()


def setup_stage():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 520
    scene.render.resolution_y = 800
    scene.render.film_transparent = False
    world = scene.world or bpy.data.worlds.new("RiderWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.55, 0.62, 0.7, 1)
    bg.inputs["Strength"].default_value = 0.9
    for name in ("ReviewSun", "ReviewFill", "ReviewCam"):
        old = bpy.data.objects.get(name)
        if old:
            bpy.data.objects.remove(old, do_unlink=True)
    sun = bpy.data.objects.new("ReviewSun", bpy.data.lights.new("ReviewSun", "SUN"))
    sun.data.energy = 3.2
    sun.rotation_euler = (math.radians(50), 0, math.radians(35))
    fill = bpy.data.objects.new("ReviewFill", bpy.data.lights.new("ReviewFill", "SUN"))
    fill.data.energy = 0.8
    fill.rotation_euler = (math.radians(70), 0, math.radians(200))
    cam = bpy.data.objects.new("ReviewCam", bpy.data.cameras.new("ReviewCam"))
    cam.data.lens = 70
    for obj in (sun, fill, cam):
        scene.collection.objects.link(obj)
    scene.camera = cam
    return cam


def look_at(cam, eye, target):
    cam.location = eye
    cam.rotation_euler = (Vector(target) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()


def goggles_for(headwear):
    """The goggles the game shows with a headwear style: none under the visor helmet,
    the over-the-shell strap with the plain helmet, the plain pair otherwise."""
    return {"visor": None, "helmet": "head_goggles_helmet", "cap": "head_goggles_snug", "bucket": "head_goggles_snug"}.get(headwear, "head_goggles")


def hair_for(headwear):
    """The game shows head_hair under the hats that leave the head bare, never under a helmet."""
    return headwear in ("beanie", "pom", "bucket", "cap")


def dress(outfit, colours=None, shape_keys=None):
    """Show one outfit with preview materials. shape_keys: {"relax_L": 1.0, ...} on the gloves."""
    colours = {**DEFAULT_COLOURS, **(colours or {})}
    scene = bpy.context.scene
    arm = scene.objects["RiderRig"]
    shown = {f"jacket_{outfit['jacket']}", f"pants_{outfit['pants']}", f"gloves_{outfit['gloves']}",
             "head_face", f"head_{outfit['headwear']}"}
    goggles = outfit.get("goggles", goggles_for(outfit["headwear"]))
    if goggles and goggles in scene.objects:
        shown.add(goggles)
    elif goggles:
        shown.add("head_goggles")
    if outfit.get("hair", hair_for(outfit["headwear"])):
        shown.add("head_hair")
    rough = {"jacket_racer": 0.45, "jacket_puffer": 0.5, "jacket_shell": 0.65, "jacket_anorak": 0.72, "head_helmet": 0.3,
             "head_visor": 0.3, "head_goggles": 0.5, "head_goggles_helmet": 0.5, "head_goggles_snug": 0.5,
             "jacket_onepiece": 0.55, "head_hair": 0.6}
    for obj in scene.objects:
        if obj.type != "MESH" or obj.parent != arm:
            continue
        obj.hide_render = obj.name not in shown
        if obj.hide_render:
            continue
        key = obj.name if obj.name in colours else obj.name.split("_")[0]
        mats = [preview_material(obj.name, colours[key], rough.get(obj.name, 0.82))]
        if len(obj.data.materials) > 1:
            mats.append(lens_material())
        for i, m in enumerate(mats):
            obj.data.materials[i] = m
        if obj.data.shape_keys:
            for block in obj.data.shape_keys.key_blocks[1:]:
                block.value = (shape_keys or {}).get(block.name, 0.0)
    return arm


def shoot(cam, eye, target, folder):
    look_at(cam, eye, target)
    scene = bpy.context.scene
    tmp = os.path.join(folder, "_view.png")
    scene.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(tmp)
    frame = np.array(img.pixels[:], dtype=np.float32).reshape(img.size[1], img.size[0], 4)
    bpy.data.images.remove(img)
    os.remove(tmp)
    return frame


def save_strip(frames, path, columns=None):
    """Frames side by side, or `columns` to a row with the first row at the top."""
    columns = columns or len(frames)
    rows = [np.concatenate(frames[i:i + columns], axis=1) for i in range(0, len(frames), columns)]
    strip = np.concatenate(rows[::-1], axis=0)
    out = bpy.data.images.new("review_strip", strip.shape[1], strip.shape[0], alpha=True)
    out.pixels = strip.ravel()
    out.filepath_raw = path
    out.file_format = "PNG"
    out.save()
    bpy.data.images.remove(out)
    return path


def hand_views(arm, outfit, side="L", dist=0.75):
    """Camera (eye, target) pairs round one posed hand: from the front, the thumb side, the back and below."""
    glove = bpy.context.scene.objects[f"gloves_{outfit['gloves']}"]
    deps = bpy.context.evaluated_depsgraph_get()
    posed = glove.evaluated_get(deps).data
    sign = 1 if side == "L" else -1
    pts = [glove.matrix_world @ posed.vertices[v.index].co for v in glove.data.vertices if v.co.x * sign > 0]
    centre = sum(pts, Vector()) / len(pts)
    # The hand bone's own axes, so the views follow the arm: Y runs down the hand, and
    # game +Z (the way the fingers curl) is Blender -Y in the rest pose.
    m = (arm.matrix_world @ arm.pose.bones["hand_" + side].matrix).to_3x3() @ arm.data.bones["hand_" + side].matrix_local.to_3x3().inverted()
    lateral, front, up = (m @ Vector(a) for a in ((sign, 0, 0), (0, -1, 0), (0, 0, 1)))
    return [(centre + d.normalized() * dist, centre) for d in (front + 0.25 * up, -lateral + 0.4 * front + 0.2 * up, -front + 0.25 * up, front - 1.2 * up)]


def review(outfit, path, colours=None, closeup=False, shape_keys=None, stance=STANCE):
    """
    outfit: {"jacket": style, "pants": style or None (the one-piece), "gloves": style, "headwear": style},
    plus an optional "goggles": object name or None and "hair": bool (defaults: what the game pairs with the headwear).
    closeup: False for the whole rider, True for the head, "hand" for the left hand.
    shape_keys: glove shape key values, e.g. {"open_L": 1.0}.
    """
    arm = dress(outfit, colours, shape_keys)
    pose_stance(arm, stance)
    cam = setup_stage()
    folder = os.path.dirname(path)
    if closeup == "hand":
        return save_strip([shoot(cam, eye, target, folder) for eye, target in hand_views(arm, outfit)], path)
    target = (0, 0, 1.75) if closeup else (0, 0, 1.25)
    dist = 1.5 if closeup else 3.6
    frames = []
    for angle in (0, 35, 90, 180):
        a = math.radians(angle)
        eye = (dist * math.sin(a), -dist * math.cos(a), target[2] + (0.1 if closeup else 0.35))
        frames.append(shoot(cam, eye, target, folder))
    return save_strip(frames, path)


def review_hands(gloves, path, jacket="shell", colours=None):
    """One glove style in its three poses (rows: grip, relax, open) from the front, the thumb side and the back."""
    frames = []
    outfit = {"jacket": jacket, "pants": "baggy", "gloves": gloves, "headwear": "helmet"}
    for pose in (None, "relax", "open"):
        arm = dress(outfit, colours, {pose + "_L": 1.0, pose + "_R": 1.0} if pose else None)
        pose_stance(arm, {})
        cam = setup_stage()
        frames += [shoot(cam, eye, target, os.path.dirname(path)) for eye, target in hand_views(arm, outfit, dist=0.5)[:3]]
    return save_strip(frames, path, columns=3)
