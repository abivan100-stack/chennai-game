"""
Build the hero (Dharmendran) with MPFB2 (MakeHuman for Blender, CC0 assets) and export an FBX on
MPFB's Mixamo rig, ready for fit_to_hero_rig.py. Needs the MPFB extension + the MakeHuman system
asset pack installed in the user's Blender (so: no --factory-startup).

  blender -b --python scripts/blender/make_hero_mpfb.py -- OUT_DIR [--preview]

OUT_DIR gets hero.fbx + textures/<part>_color.png / _normal.png (+ preview_*.png with --preview).
Look (from the reference photo): young South Indian man, dark tousled hair, short stubble beard,
plain beige t-shirt, jeans, a wristwatch on the left wrist.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

from bl_ext.user_default.mpfb.services.humanservice import HumanService

argv = sys.argv[sys.argv.index("--") + 1 :]
out_dir = os.path.abspath(argv[0])
preview = "--preview" in argv
tex_dir = os.path.join(out_dir, "textures")
os.makedirs(tex_dir, exist_ok=True)

# Mid-20s man, lean-athletic build. The race mix only shapes the face / body; colour comes from SKIN_TINT.
PHENOTYPE = {
    "gender": 1.0, "age": 0.5, "muscle": 0.62, "weight": 0.48, "proportions": 0.6, "height": 0.55,
    "cupsize": 0.5, "firmness": 0.5,
    "race": {"asian": 0.2, "caucasian": 0.45, "african": 0.35},
}
SKIN_TINT = (0.76, 0.6, 0.48)  # multiplies the light skin texture (sRGB) to a warm medium brown
HAIR_TINT = (0.07, 0.055, 0.05)
TSHIRT_TINT = (0.80, 0.66, 0.50)  # beige / sand
BEARD_COLOUR = (0.05, 0.04, 0.035)
BEARD_STRENGTH = 0.62  # short, trimmed stubble: skin shows through
LIP_BELOW_NOSE, LIP_HALF_W, LIP_HALF_H = 0.0355, 0.027, 0.0175  # mouth centre below the nose tip; lip ellipse
DROP_PARTS = set()
# Face shaping toward the reference (MPFB targets, 0..1): broader nose, fuller lips, a stronger jaw.
FACE_TARGETS = {
    "nose-flaring-incr": 0.35, "nose-point-width-incr": 0.3, "nose-scale-horiz-incr": 0.2,
    "mouth-lowerlip-volume-incr": 0.35, "mouth-upperlip-volume-incr": 0.2, "mouth-scale-horiz-incr": 0.1,
    "chin-width-incr": 0.25, "chin-prominent-incr": 0.15, "head-square": 0.3,
    "l-cheek-bones-incr": 0.2, "r-cheek-bones-incr": 0.2, "eyebrows-trans-down": 0.25,
}
CLOTH_GAP = 0.006  # m: skin kept at least this far inside the clothes
HEAD_TEX = 2048  # the head gets its own texture: the face is ~300 x 700 px of the shared body skin
# The hero budget is ~20k triangles; the head keeps full detail, the rest is reduced here so the
# model pipeline never has to simplify the face.
DECIMATE = {"body": 0.7, "male_casualsuit06": 0.5, "shoes01": 0.35, }  # hair cards stay whole: reducing them leaves dark facets

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

info = HumanService._create_default_human_info_dict()
info.update({
    "name": "Dharmendran",
    "phenotype": PHENOTYPE,
    "rig": "mixamo",
    "eyes": "low-poly.mhclo",
    "eyebrows": "eyebrow001.mhclo",
    "eyelashes": "eyelashes01.mhclo",
    "hair": "short02.mhclo",
    "clothes": ["male_casualsuit06.mhclo", "shoes01.mhclo"],
    "skin_mhmat": "young_caucasian_male.mhmat",
    "skin_material_type": "MAKESKIN",
    "targets": [{"target": k, "value": v} for k, v in FACE_TARGETS.items()],
    "eyes_material_type": "MAKESKIN",
    "clothes_material_type": "MAKESKIN",
})
settings = HumanService.get_default_deserialization_settings()
settings["subdiv_levels"] = 0
body = HumanService.deserialize_from_dict(info, settings)
arm = body.parent
meshes = [o for o in bpy.data.objects if o.type == "MESH"]


def part_of(o):
    return o.name.split(".", 1)[1] if "." in o.name else "x"


byname = {part_of(o): o for o in meshes}
print("[hero] parts", sorted(byname))


def bone_head(name):
    return arm.matrix_world @ arm.data.bones["mixamorig:" + name].head_local


def group_center(obj, gname):
    gi = obj.vertex_groups[gname].index
    pts = [obj.matrix_world @ v.co for v in obj.data.vertices if any(g.group == gi and g.weight > 0.5 for g in v.groups)]
    return sum(pts, Vector()) / len(pts)


# ---- 1. Freeze the shape (targets) and apply the masks, so the FBX holds plain meshes.
for o in meshes:
    bpy.context.view_layer.objects.active = o
    if o.data.shape_keys:
        o.shape_key_add(name="__mix", from_mix=True)
        for k in list(o.data.shape_keys.key_blocks)[:-1]:
            o.shape_key_remove(k)
        o.shape_key_remove(o.data.shape_keys.key_blocks[0])
for o in meshes:
    bpy.context.view_layer.objects.active = o
    for m in [m for m in o.modifiers if m.type == "MASK"]:
        bpy.ops.object.modifier_apply(modifier=m.name)


# ---- 2. Textures (numpy over image.pixels; colour images hold sRGB values).
def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


def raster_mask(obj, weight_of_vertex, size, polys=None):
    """UV-space mask: each face's vertex weights interpolated over its UV triangles (only `polys`, if given)."""
    h, w = size
    mask = np.zeros((h, w), dtype=np.float32)
    uv = obj.data.uv_layers.active.data
    verts = obj.data.vertices
    cache = {}
    for poly in obj.data.polygons:
        if polys is not None and poly.index not in polys:
            continue
        ws = []
        for vi in poly.vertices:
            if vi not in cache:
                cache[vi] = weight_of_vertex(verts[vi])
            ws.append(cache[vi])
        if max(ws) <= 0:
            continue
        uvs = [uv[li].uv for li in poly.loop_indices]
        for t in range(1, len(uvs) - 1):
            P = np.array([[uvs[0].x * w, uvs[0].y * h], [uvs[t].x * w, uvs[t].y * h], [uvs[t + 1].x * w, uvs[t + 1].y * h]])
            W = (ws[0], ws[t], ws[t + 1])
            x0, y0 = np.floor(P.min(0)).astype(int)
            x1, y1 = np.ceil(P.max(0)).astype(int)
            x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w - 1), min(y1, h - 1)
            if x1 < x0 or y1 < y0:
                continue
            ys, xs = np.mgrid[y0 : y1 + 1, x0 : x1 + 1] + 0.5
            (ax, ay), (bx, by), (cx, cy) = P
            den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(den) < 1e-9:
                continue
            l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / den
            l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / den
            l3 = 1 - l1 - l2
            inside = (l1 >= -0.05) & (l2 >= -0.05) & (l3 >= -0.05)
            val = l1 * W[0] + l2 * W[1] + l3 * W[2]
            sub = mask[y0 : y1 + 1, x0 : x1 + 1]
            np.maximum(sub, np.where(inside, val, 0), out=sub)
    return mask


def blur(a, r):
    """Separable box blur, twice (close to a gaussian)."""
    k = 2 * r + 1
    for _ in range(2):
        a = np.cumsum(np.pad(a, ((0, 0), (r + 1, r)), mode="edge"), axis=1)
        a = (a[:, k:] - a[:, :-k]) / k
        a = np.cumsum(np.pad(a, ((r + 1, r), (0, 0)), mode="edge"), axis=0)
        a = (a[k:, :] - a[:-k, :]) / k
    return a.astype(np.float32)


def tex_images(obj):
    out = []
    for slot in obj.material_slots:
        if slot.material and slot.material.node_tree:
            out += [n.image for n in slot.material.node_tree.nodes if n.type == "TEX_IMAGE" and n.image]
    return out


def image_with(obj, part):
    return next((i for i in tex_images(obj) if part in i.name.lower()), None)


def diffuse_image(obj):
    imgs = tex_images(obj)
    return next((i for i in imgs if "diffuse" in i.name.lower()), None) or next(
        (i for i in imgs if not any(k in i.name.lower() for k in ("normal", "_ao", "bump"))), None)


rng = np.random.default_rng(7)

# Skin: warm brown over the whole body texture.
skin_img = diffuse_image(body)
sk = pixels(skin_img)
sk[..., :3] *= np.array(SKIN_TINT, dtype=np.float32)
skin_img.pixels.foreach_set(sk.ravel())
H, W = sk.shape[:2]
neck = bone_head("Neck")
bmw = body.matrix_world
uvl = body.data.uv_layers.active.data

_centre = [bmw @ v.co for v in body.data.vertices if (bmw @ v.co).z > neck.z - 0.03 and abs((bmw @ v.co).x) < 0.01]
nose = min(_centre, key=lambda p: p.y)  # MPFB's mouth helper sits at nose level, so the nose tip anchors the face
chin_z = min(p.z for p in _centre if p.y < nose.y + 0.06)

# Head: its own material + texture. MakeHuman's face / scalp is one UV island on the right of the
# body skin (the lips and inner mouth are a separate island lower down and stay on the body
# texture). The island is cropped out, upscaled to HEAD_TEX and sharpened, and its UVs remapped
# to fill it. Both sides of the neck seam sample the same source pixels, so the join doesn't show.
head_polys = set()
for poly in body.data.polygons:
    us = [uvl[li].uv for li in poly.loop_indices]
    if (bmw @ poly.center).z > neck.z - 0.04 and min(u.x for u in us) > 0.6 and min(u.y for u in us) > 0.14:
        head_polys.add(poly.index)
atlas = np.zeros((HEAD_TEX, HEAD_TEX, 4), dtype=np.float32)
atlas[..., 3] = 1.0
for polys, (du0, dv0, du1, dv1) in ((head_polys, (0.0, 0.0, 1.0, 1.0)),):
    if not polys:
        continue
    hu = [uvl[li].uv for i in polys for li in body.data.polygons[i].loop_indices]
    x0, x1 = max(int(min(u.x for u in hu) * W) - 4, 0), min(int(max(u.x for u in hu) * W) + 5, W)
    y0, y1 = max(int(min(u.y for u in hu) * H) - 4, 0), min(int(max(u.y for u in hu) * H) + 5, H)
    px0, py0, px1, py1 = int(du0 * HEAD_TEX), int(dv0 * HEAD_TEX), int(du1 * HEAD_TEX), int(dv1 * HEAD_TEX)
    piece = bpy.data.images.new("head_piece", x1 - x0, y1 - y0, alpha=False)
    piece.pixels.foreach_set(np.ascontiguousarray(sk[y0:y1, x0:x1]).ravel())
    piece.scale(px1 - px0, py1 - py0)
    atlas[py0:py1, px0:px1] = pixels(piece)
    bpy.data.images.remove(piece)
    for i in polys:
        for li in body.data.polygons[i].loop_indices:
            u = uvl[li].uv
            uvl[li].uv = (du0 + (u.x * W - x0) / (x1 - x0) * (du1 - du0), dv0 + (u.y * H - y0) / (y1 - y0) * (dv1 - dv0))
    print("[hero] head piece", len(polys), "polys from", (x1 - x0, y1 - y0), "px")
crop = bpy.data.images.new("head_crop", HEAD_TEX, HEAD_TEX, alpha=False)
hp_ = atlas
hp_[..., :3] = np.clip(hp_[..., :3] + 0.8 * (hp_[..., :3] - np.stack([blur(hp_[..., c], 3) for c in range(3)], -1)), 0, 1)  # unsharp
pores = blur(rng.random(hp_.shape[:2]).astype(np.float32), 1)
hp_[..., :3] *= (0.96 + 0.08 * pores)[..., None]
head_mat = bpy.data.materials.new("head_tmp")
body.data.materials.append(head_mat)
for i in head_polys:
    body.data.polygons[i].material_index = len(body.data.materials) - 1

# Beard: short and trimmed like the reference. A clean cheek line from the sideburn down to the
# mouth corner, a neckline just under the jaw, a thin moustache; nothing on the throat or upper cheeks.


def beard_weight(v):
    p = bmw @ v.co
    # Lips (measured on the centre-line profile): an ellipse around the mouth stays bare. MPFB's
    # lips vertex group can't be used, it spreads over the skin around the mouth.
    e = (p.x / LIP_HALF_W) ** 2 + ((p.z - (nose.z - LIP_BELOW_NOSE)) / LIP_HALF_H) ** 2
    if e < 1.0:
        return 0.0
    lip_fade = min(1.0, (e - 1.0) / 0.5)
    side = abs(p.x)
    front = (nose.y + 0.11) - p.y  # -y is forward: the face side of the jaw only
    if front < 0 or side > 0.07:
        return 0.0
    if side < 0.03:
        top = nose.z - 0.011  # moustache under the nostrils, down to the lip
    else:
        top = nose.z - 0.024 + 0.03 * min(1.0, (side - 0.03) / 0.04)  # cheek line up to the sideburn
    bottom = chin_z - 0.003 + 0.04 * (side / 0.07) ** 1.5  # follows the underside of the jaw
    if p.z > top or p.z < bottom:
        return 0.0
    w = min(1.0, (top - p.z) / 0.004) * min(1.0, (p.z - bottom) / 0.005) * min(1.0, front / 0.02) * lip_fade
    return max(0.0, w)


bm = blur(raster_mask(body, beard_weight, hp_.shape[:2], head_polys), 3)
def stubble(px, mask):
    hairs = blur((rng.random(mask.shape) < 0.55).astype(np.float32), 1)  # individual stubble dots
    dark = np.clip(mask * BEARD_STRENGTH * (0.3 + 0.75 * hairs), 0, 0.9)[..., None]
    px[..., :3] = px[..., :3] * (1 - dark) + np.array(BEARD_COLOUR, dtype=np.float32) * dark


stubble(hp_, bm)
# Scalp under the hair cards: dark like the hair, so gaps between cards don't show a bald band.
scalp_gi = body.vertex_groups["scalp"].index
HAIRLINE = nose.z + 0.07  # under the fringe: skin seen through the hair cards reads as dark scalp


def scalp_weight(v):
    z = (bmw @ v.co).z
    w = max((g.weight for g in v.groups if g.group == scalp_gi), default=0.0)
    return max(w, min(1.0, max(0.0, (z - HAIRLINE) / 0.012)))


scalp = blur(raster_mask(body, scalp_weight, hp_.shape[:2], head_polys), 14)  # soft hairline, not the stock jagged one
sdark = np.clip(scalp * 1.4, 0, 0.92)[..., None]
hp_[..., :3] = hp_[..., :3] * (1 - sdark) + np.array(HAIR_TINT, dtype=np.float32) * 1.4 * sdark
crop.pixels.foreach_set(hp_.ravel())
head_img = crop
print("[hero] head polys", len(head_polys), "nose", tuple(round(c, 3) for c in nose), "chin", round(chin_z, 3))

# Hair: near-black, keeping its strand variation.
himg = diffuse_image(byname["short02"])
hp = pixels(himg)
lum = hp[..., :3].mean(-1, keepdims=True)
hp[..., :3] = np.array(HAIR_TINT, dtype=np.float32) * (0.6 + 0.9 * lum)
himg.pixels.foreach_set(hp.ravel())

# Eyes: the stock brown iris reads red-brown; make it a deep, darker brown.
eimg = diffuse_image(byname["low-poly"])
ep = pixels(eimg)
er, eg, eb = ep[..., 0], ep[..., 1], ep[..., 2]
iris = (er - eb) > 0.12
elum = ep[..., :3].mean(-1)
ep[..., :3] = np.where(iris[..., None], np.array([0.30, 0.18, 0.11], dtype=np.float32) * (0.45 + 1.1 * elum[..., None]), ep[..., :3])
eimg.pixels.foreach_set(ep.ravel())

# T-shirt: the tee panels fill the top ~40% of this texture (the jeans the rest); they
# become plain beige shaded by the AO map, which also drops the printed logo.
suit = byname["male_casualsuit06"]
simg = diffuse_image(suit)
ao_img = image_with(suit, "_ao")
sp = pixels(simg)
ao = pixels(ao_img)[..., 0] if ao_img else np.ones(sp.shape[:2], np.float32)
rows = np.arange(sp.shape[0])[:, None] >= sp.shape[0] * 0.56  # rows run bottom-up; the waistband reaches 0.54
m = np.broadcast_to(rows, sp.shape[:2])
knit = 0.95 + 0.05 * blur(rng.random(ao.shape).astype(np.float32), 1)
shade = (0.4 + 0.6 * ao) * knit
sp[..., :3] = np.where(m[..., None], np.array(TSHIRT_TINT, dtype=np.float32) * shade[..., None], sp[..., :3])
simg.pixels.foreach_set(sp.ravel())
print("[hero] beard px", int((bm > 0.1).sum()), "tee px", int(m.sum()))

# ---- 3. Wristwatch on the left wrist (black strap, steel case, teal dial), skinned to the forearm.
wrist = bone_head("LeftHand")
elbow = bone_head("LeftForeArm")
axis = (wrist - elbow).normalized()
centre = wrist - axis * 0.04
back = Vector((0, 0, 1)) - axis * axis.z  # back of the wrist: up, in the A-pose (palms down)
back.normalize()
parts = []


def disc(name, radius, depth, colour, verts=16):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth)
    o = bpy.context.active_object
    o.name = name
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = colour
    o.data.materials.append(mat)
    parts.append(o)
    return o


strap = disc("watch_strap", 0.031, 0.02, (0.03, 0.03, 0.03, 1))
case = disc("watch_case", 0.018, 0.008, (0.55, 0.57, 0.6, 1), 20)
dial = disc("watch_dial", 0.0155, 0.004, (0.22, 0.4, 0.43, 1), 20)
strap.rotation_mode = case.rotation_mode = dial.rotation_mode = "QUATERNION"
strap.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(axis)
strap.location = centre
case.rotation_quaternion = dial.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(back)
case.location = centre + back * 0.025
dial.location = centre + back * 0.0295
bpy.ops.object.select_all(action="DESELECT")
for o in parts:
    o.select_set(True)
bpy.context.view_layer.objects.active = strap
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.join()
watch = bpy.context.active_object
watch.name = "Dharmendran.watch"
watch.vertex_groups.new(name="mixamorig:LeftForeArm").add([v.index for v in watch.data.vertices], 1.0, "REPLACE")
watch.parent = arm
watch.modifiers.new("Armature", "ARMATURE").object = arm
meshes.append(watch)

# ---- 4. Plain materials for export: Principled + <part>_color.png (+ <part>_normal.png).
for o in [o for o in meshes if part_of(o) in DROP_PARTS]:
    meshes.remove(o)
    bpy.data.objects.remove(o)


def save_copy(img, name, non_color=False, alpha=False):
    """A fresh image with img's current (edited) pixels, written to textures/name.png."""
    w, h = img.size
    c = bpy.data.images.new(name, w, h, alpha=alpha)  # no alpha channel = an opaque material in the glTF
    if non_color:
        c.colorspace_settings.name = "Non-Color"
    px = pixels(img)
    if not alpha:
        px[..., 3] = 1.0
    c.pixels.foreach_set(px.ravel())
    c.filepath_raw = os.path.join(tex_dir, name + ".png")
    c.file_format = "PNG"
    c.save()
    return c


for o in meshes:
    part = part_of(o)
    if part == "watch":
        for slot in o.material_slots:
            slot.material.use_nodes = True
            bsdf = slot.material.node_tree.nodes.get("Principled BSDF")
            bsdf.inputs["Base Color"].default_value = slot.material.diffuse_color
            bsdf.inputs["Roughness"].default_value = 0.5
        continue
    if o is body:
        skin = bpy.data.materials.new("body")
        skin.use_nodes = True
        tn = skin.node_tree.nodes.new("ShaderNodeTexImage")
        tn.image = save_copy(skin_img, "body_color")
        skin.node_tree.links.new(tn.outputs["Color"], skin.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
        head = bpy.data.materials.new("head")
        head.use_nodes = True
        tn = head.node_tree.nodes.new("ShaderNodeTexImage")
        tn.image = save_copy(head_img, "head_color")
        head.node_tree.links.new(tn.outputs["Color"], head.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
        o.data.materials[0] = skin
        o.data.materials[len(o.data.materials) - 1] = head
        continue
    src, nrm = diffuse_image(o), image_with(o, "normal")
    mat = bpy.data.materials.new(part)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.85
    if src:
        tn = nt.nodes.new("ShaderNodeTexImage")
        cutout = part in ("short02", "eyebrow001", "eyelashes01")  # hair cards: alpha-tested
        tn.image = save_copy(src, f"{part}_color", alpha=cutout)
        nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
        if cutout:
            nt.links.new(tn.outputs["Alpha"], bsdf.inputs["Alpha"])
    if nrm:
        nn = nt.nodes.new("ShaderNodeTexImage")
        nn.image = save_copy(nrm, f"{part}_normal", non_color=True)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(nn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    o.data.materials.clear()
    o.data.materials.append(mat)

# Reduce everything but the head (protected by a vertex group) to fit the hero budget.
keep = body.vertex_groups.new(name="keep_head")
keep.add(sorted({vi for i in head_polys for vi in body.data.polygons[i].vertices}), 1.0, "REPLACE")
for o in meshes:
    ratio = DECIMATE.get(part_of(o) if o is not body else "body")
    if not ratio:
        continue
    bpy.context.view_layer.objects.active = o
    d = o.modifiers.new("Decimate", "DECIMATE")
    d.ratio = ratio
    if o is body:
        d.vertex_group = "keep_head"
        d.invert_vertex_group = True
        d.vertex_group_factor = 1.0
    bpy.ops.object.modifier_move_to_index(modifier="Decimate", index=0)
    bpy.ops.object.modifier_apply(modifier="Decimate")

# Skin under the clothes: pushed at least CLOTH_GAP inside the shirt / jeans, so the shoulders and
# back don't poke through when the arms move (MPFB only hides fully covered skin).
from mathutils.bvhtree import BVHTree
suit_mw = suit.matrix_world
suit_bvh = BVHTree.FromPolygons([suit_mw @ v.co for v in suit.data.vertices], [list(p.vertices) for p in suit.data.polygons])
kgi = body.vertex_groups["keep_head"].index  # polygon indices changed in the decimate
head_verts = {v.index for v in body.data.vertices if any(g.group == kgi and g.weight > 0.5 for g in v.groups)}
bmw_inv = bmw.inverted()
pushed = 0
for v in body.data.vertices:
    if v.index in head_verts:
        continue
    pw = bmw @ v.co
    hit, n, _, dist = suit_bvh.find_nearest(pw, 0.03)
    if hit is None:
        continue
    depth = (pw - hit).dot(n)  # > 0: outside the cloth
    if depth > -CLOTH_GAP:
        v.co = bmw_inv @ (hit - n * CLOTH_GAP)
        pushed += 1
print("[hero] skin verts pushed under the clothes", pushed)

# Only bone weights travel: MPFB's helper / joint vertex groups would confuse the fit script.
for o in meshes:
    for g in [g for g in o.vertex_groups if not g.name.startswith("mixamorig:")]:
        o.vertex_groups.remove(g)

for o in meshes:
    print("[hero]", o.name, "tris", sum(len(p.vertices) - 2 for p in o.data.polygons))
print("[hero] total tris", sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes))


def render_previews():
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = 640, 900
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.85, 0.85, 0.85, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    sc.world = world
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.5
    sun.rotation_euler = (0.9, 0.2, 0.6)
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    hz = bone_head("Head").z
    shots = {"full": (0.0, 0.5 * (hz + 0.2), 3.4, 50), "face": (0.0, hz + 0.07, 0.6, 85),
             "face34": (35.0, hz + 0.07, 0.6, 85), "wrist": (-70.0, wrist.z + 0.05, 1.0, 85)}
    for name, (yaw, z, dist, lens) in shots.items():
        a = math.radians(yaw)
        cx = wrist.x if name == "wrist" else 0.0
        cam.location = (cx + math.sin(a) * dist, -math.cos(a) * dist, z)
        cam.data.lens = lens
        cam.rotation_euler = (math.radians(90), 0, a)
        sc.render.filepath = os.path.join(out_dir, f"preview_{name}.png")
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(sun)
    bpy.data.objects.remove(cam)


if preview:
    render_previews()

bpy.ops.object.select_all(action="DESELECT")
for o in meshes + [arm]:
    o.select_set(True)
bpy.ops.export_scene.fbx(
    filepath=os.path.join(out_dir, "hero.fbx"), use_selection=True, add_leaf_bones=False,
    bake_anim=False, path_mode="RELATIVE", use_armature_deform_only=True,
)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, "hero_mpfb.blend"))
print("[hero] wrote", os.path.join(out_dir, "hero.fbx"))
