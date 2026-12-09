"""
Build advocate Lakshmi with MPFB2 (MakeHuman for Blender, CC0 assets) and export an FBX on MPFB's Mixamo
rig, ready for fit_to_hero_rig.py (same route as make_hero_mpfb.py, which this follows). Needs the MPFB
extension + the MakeHuman system asset pack in the user's Blender (so: no --factory-startup).

  blender -b --python scripts/blender/make_lakshmi_mpfb.py -- OUT_DIR [--preview]

OUT_DIR gets lakshmi.fbx + textures/<part>_color.png / _normal.png (+ preview_*.png with --preview).
Look (matched to the reference the user picked): young South Indian woman, ~27, slim, sharp features (slim
straight nose, high cheekbones, defined jaw / chin, almond eyes, strong brows), black hair in a neat braid, small
bindi, a white long-sleeve fitted top (the elegant suit's shirt, its skirt cut away) over off-white straight
trousers (the casual suit's trousers, its T-shirt cut away), dark flat shoes.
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

# Slim young woman. The race mix only shapes the face / body; colour comes from SKIN_TINT.
PHENOTYPE = {
    "gender": 0.0, "age": 0.5, "muscle": 0.35, "weight": 0.38, "proportions": 0.65, "height": 0.4,
    "cupsize": 0.5, "firmness": 0.55,
    "race": {"asian": 0.2, "caucasian": 0.45, "african": 0.35},
}
SKIN_TINT = (0.84, 0.70, 0.60)  # multiplies the light skin texture (sRGB): warm light-medium brown
HAIR_TINT = (0.045, 0.035, 0.035)
TOP_COLOUR = (0.93, 0.92, 0.89)  # white top
TROUSER_COLOUR = (0.86, 0.85, 0.82)  # off-white trousers, a shade darker so the hem reads
SHOE_COLOUR = (0.09, 0.07, 0.06)
BROW_COLOUR = (0.045, 0.035, 0.03)
BINDI_COLOUR = (0.55, 0.04, 0.05)
BINDI_ABOVE_NOSE, BINDI_RADIUS = 0.052, 0.0026  # m above the nose tip (between the brows); disc radius
HEAD_TEX = 2048  # the head gets its own texture
# Sharp features (MPFB targets, 0..1; negative names are the -decr twins): slim straight nose, high cheekbones,
# defined jaw and chin, almond eyes, lifted brows, a bowed upper lip, an oval face.
FACE_TARGETS = {
    "nose-width1-decr": 0.5, "nose-width2-decr": 0.45, "nose-width3-decr": 0.3, "nose-flaring-decr": 0.4,
    "nose-point-width-decr": 0.3, "nose-greek-incr": 0.3, "nose-scale-vert-incr": 0.1,
    "l-cheek-bones-incr": 0.55, "r-cheek-bones-incr": 0.55, "l-cheek-volume-decr": 0.25, "r-cheek-volume-decr": 0.25,
    "chin-prominent-incr": 0.25, "chin-width-decr": 0.45, "chin-bones-incr": 0.35, "chin-triangle": 0.2,
    "head-oval": 0.75, "head-fat-decr": 0.45, "head-scale-horiz-decr": 0.12,
    "l-eye-scale-incr": 0.12, "r-eye-scale-incr": 0.12,
    "mouth-upperlip-volume-incr": 0.25,
    "l-eye-corner2-up": 0.35, "r-eye-corner2-up": 0.35, "l-eye-height1-decr": 0.15, "r-eye-height1-decr": 0.15,
    "eyebrows-angle-up": 0.3, "mouth-cupidsbow-incr": 0.35, "mouth-lowerlip-volume-incr": 0.3,
    "mouth-scale-horiz-decr": 0.15,
}
CLOTH_GAP = 0.006  # m: skin kept at least this far inside the clothes
# Triangle budget per part (the pipeline simplifies further only if a part is over): the head keeps its detail.
BUDGET = {"body": 5200,  # visible skin only (hands, neck, arms); at 3200 the hands collapsed
          "female_elegantsuit01": 2600, "female_casualsuit01": 2200, "shoes04": 600}
TOP = "female_elegantsuit01"
TROUSERS = "female_casualsuit01"
HAIR = "braid01"

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

info = HumanService._create_default_human_info_dict()
info.update({
    "name": "Lakshmi",
    "phenotype": PHENOTYPE,
    "rig": "mixamo",
    "eyes": "low-poly.mhclo",
    "eyebrows": "eyebrow001.mhclo",
    "eyelashes": "eyelashes01.mhclo",
    "hair": "braid01.mhclo",
    "clothes": ["female_elegantsuit01.mhclo", "female_casualsuit01.mhclo", "shoes04.mhclo"],
    "skin_mhmat": "young_caucasian_female.mhmat",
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
print("[lakshmi] parts", sorted(byname))


def bone_head(name):
    return arm.matrix_world @ arm.data.bones["mixamorig:" + name].head_local


# ---- 1. Freeze the shape (targets) and apply the masks, so the FBX holds plain meshes.
for o in meshes:
    bpy.context.view_layer.objects.active = o
    if o.data.shape_keys:
        o.shape_key_add(name="__mix", from_mix=True)
        for k in list(o.data.shape_keys.key_blocks)[:-1]:
            o.shape_key_remove(k)
        o.shape_key_remove(o.data.shape_keys.key_blocks[0])
# The suits' delete groups hide the skin they cover, but we cut parts of the suits away (the casual suit's T-shirt,
# the open collar of the shirt): keep the skin there, or the holes show the inside of the clothes.
_hz = bone_head("Hips").z
_nz = bone_head("Neck").z


def _unhide(group, keep):
    g = body.vertex_groups.get(group)
    if g:
        g.remove([v.index for v in body.data.vertices if keep(body.matrix_world @ v.co)])


_unhide("Delete." + TROUSERS, lambda p: p.z > _hz + 0.04)
_unhide("Delete." + TOP, lambda p: p.z > _nz - 0.2)
for o in meshes:
    bpy.context.view_layer.objects.active = o
    for m in [m for m in o.modifiers if m.type == "MASK"]:
        bpy.ops.object.modifier_apply(modifier=m.name)

# ---- 2. Textures (numpy over image.pixels; colour images hold sRGB values).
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



rng = np.random.default_rng(11)

# Skin: warm brown over the whole body texture.
skin_img = diffuse_image(body)
sk = pixels(skin_img)
sk[..., :3] *= np.array(SKIN_TINT, dtype=np.float32)
H, W = sk.shape[:2]
neck = bone_head("Neck")
bmw = body.matrix_world
uvl = body.data.uv_layers.active.data

_centre = [bmw @ v.co for v in body.data.vertices if (bmw @ v.co).z > neck.z - 0.03 and abs((bmw @ v.co).x) < 0.01]
nose = min(_centre, key=lambda p: p.y)  # the nose tip anchors the face
print("[lakshmi] nose", tuple(round(c, 3) for c in nose))

hips = bone_head("Hips")
skin_img.pixels.foreach_set(sk.ravel())

# Head: its own material + texture (see make_hero_mpfb.py: the face / scalp is one UV island, cropped, upscaled, sharpened).
head_polys = set()
for poly in body.data.polygons:
    us = [uvl[li].uv for li in poly.loop_indices]
    if (bmw @ poly.center).z > neck.z - 0.04 and min(u.x for u in us) > 0.6:  # (lips / chin have v < 0.14)
        head_polys.add(poly.index)
atlas = np.zeros((HEAD_TEX, HEAD_TEX, 4), dtype=np.float32)
atlas[..., 3] = 1.0
hu = [uvl[li].uv for i in head_polys for li in body.data.polygons[i].loop_indices]
x0, x1 = max(int(min(u.x for u in hu) * W) - 4, 0), min(int(max(u.x for u in hu) * W) + 5, W)
y0, y1 = max(int(min(u.y for u in hu) * H) - 4, 0), min(int(max(u.y for u in hu) * H) + 5, H)
piece = bpy.data.images.new("head_piece", x1 - x0, y1 - y0, alpha=False)
piece.pixels.foreach_set(np.ascontiguousarray(sk[y0:y1, x0:x1]).ravel())
piece.scale(HEAD_TEX, HEAD_TEX)
atlas[...] = pixels(piece)
bpy.data.images.remove(piece)
for i in head_polys:
    for li in body.data.polygons[i].loop_indices:
        u = uvl[li].uv
        uvl[li].uv = ((u.x * W - x0) / (x1 - x0), (u.y * H - y0) / (y1 - y0))
print("[lakshmi] head piece", len(head_polys), "polys from", (x1 - x0, y1 - y0), "px")
crop = bpy.data.images.new("head_crop", HEAD_TEX, HEAD_TEX, alpha=False)
hp_ = atlas
hp_[..., :3] = np.clip(hp_[..., :3] + 0.8 * (hp_[..., :3] - np.stack([blur(hp_[..., c], 3) for c in range(3)], -1)), 0, 1)  # unsharp
pores = blur(rng.random(hp_.shape[:2]).astype(np.float32), 1)
hp_[..., :3] *= (0.97 + 0.06 * pores)[..., None]
head_mat = bpy.data.materials.new("head_tmp")
body.data.materials.append(head_mat)
for i in head_polys:
    body.data.polygons[i].material_index = len(body.data.materials) - 1

# Bindi: a small kumkum disc between the brows.
bindi_at = Vector((0.0, nose.y, nose.z + BINDI_ABOVE_NOSE))


# Painted as a true circle: fit the local surface -> texture map (x, z -> pixel) from the head's UVs around the
# spot, then paint pixels by their distance on the face (vertex-weight masks came out triangular).
_pts, _uvs = [], []
for i in head_polys:
    poly = body.data.polygons[i]
    for vi, li in zip(poly.vertices, poly.loop_indices):
        q = bmw @ body.data.vertices[vi].co
        if (q - bindi_at).length < 0.02 and q.y < nose.y + 0.04:
            _pts.append((q.x, q.z, 1.0))
            _uvs.append((uvl[li].uv.x * HEAD_TEX, uvl[li].uv.y * HEAD_TEX))
A, *_ = np.linalg.lstsq(np.array(_pts), np.array(_uvs), rcond=None)  # [x z 1] @ A = [px py]
M = A[:2].T  # 2x2: d(px, py) / d(x, z)
c_px = np.array([bindi_at.x, bindi_at.z, 1.0]) @ A
reach = int(np.abs(M).sum(1).max() * BINDI_RADIUS * 2) + 3
ys, xs = np.mgrid[-reach:reach + 1, -reach:reach + 1]
d_xz = np.linalg.solve(M, np.stack([xs.ravel() + 0.5, ys.ravel() + 0.5]))  # pixel offset -> metres on the face
dist = np.hypot(d_xz[0], d_xz[1]).reshape(xs.shape)
alpha = np.clip((BINDI_RADIUS - dist) / (BINDI_RADIUS * 0.25) + 0.5, 0, 1) * 0.95
bd = np.zeros(hp_.shape[:2], np.float32)
cx, cy = int(c_px[0]), int(c_px[1])
bd[cy - reach:cy + reach + 1, cx - reach:cx + reach + 1] = alpha
bd = bd[..., None]
hp_[..., :3] = hp_[..., :3] * (1 - bd) + np.array(BINDI_COLOUR, dtype=np.float32) * bd
print("[lakshmi] bindi px", int((bd > 0.3).sum()))

# Scalp under the hair cards: dark like the hair; the hairline stays soft and high (hair is pulled back).
scalp_gi = body.vertex_groups["scalp"].index
HAIRLINE = nose.z + 0.085


def scalp_weight(v):
    z = (bmw @ v.co).z
    w = max((g.weight for g in v.groups if g.group == scalp_gi), default=0.0)
    return max(w, min(1.0, max(0.0, (z - HAIRLINE) / 0.012)))


scalp = blur(raster_mask(body, scalp_weight, hp_.shape[:2], head_polys), 6)
sdark = np.clip(scalp * 1.4, 0, 0.92)[..., None]
hp_[..., :3] = hp_[..., :3] * (1 - sdark) + np.array(HAIR_TINT, dtype=np.float32) * 1.4 * sdark
crop.pixels.foreach_set(hp_.ravel())
head_img = crop

# Hair: black, keeping its strand variation.
himg = diffuse_image(byname[HAIR])
hp = pixels(himg)
lum = hp[..., :3].mean(-1, keepdims=True)
hp[..., :3] = np.array(HAIR_TINT, dtype=np.float32) * (0.6 + 1.1 * lum)
himg.pixels.foreach_set(hp.ravel())

# Brows: dark and defined.
bimg = diffuse_image(byname["eyebrow001"])
bp = pixels(bimg)
bp[..., :3] = np.array(BROW_COLOUR, dtype=np.float32) * (0.7 + 0.6 * bp[..., :3].mean(-1, keepdims=True))
bimg.pixels.foreach_set(bp.ravel())

# Eyes: a deep dark brown iris.
eimg = diffuse_image(byname["low-poly"])
ep = pixels(eimg)
er, eg, eb = ep[..., 0], ep[..., 1], ep[..., 2]
iris = (er - eb) > 0.12
elum = ep[..., :3].mean(-1)
ep[..., :3] = np.where(iris[..., None], np.array([0.26, 0.15, 0.09], dtype=np.float32) * (0.45 + 1.1 * elum[..., None]), ep[..., :3])
eimg.pixels.foreach_set(ep.ravel())

# Clothes: the elegant suit keeps only its shirt (the skirt below the hips is cut away), the casual suit only its
# trousers (the T-shirt above the waist is cut away; the shirt's hem covers the waistband). Both become plain
# cloth in one colour, shaded by their AO maps.
import bmesh


def cut(obj, keep):
    """Delete the faces whose centre fails keep(world point)."""
    mw = obj.matrix_world
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    gone = [f for f in bm.faces if not keep(mw @ f.calc_center_median())]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(obj.data)
    bm.free()
    return len(gone)


SHIRT_BOTTOM = hips.z - 0.03  # just below the hip joint, over the trousers' waistband
TROUSER_TOP = hips.z + 0.06
print("[lakshmi] cut skirt", cut(byname[TOP], lambda p: p.z > SHIRT_BOTTOM))
print("[lakshmi] cut tee", cut(byname[TROUSERS], lambda p: p.z < TROUSER_TOP))
# Pulled-back hair: the braid's side fringe hangs over one eye; cut every card in front of the forehead.
# The shoes come with socks up the shin, which poke through the slim trousers: keep only the shoe.
print("[lakshmi] cut socks", cut(byname["shoes04"], lambda p: p.z < bone_head("LeftFoot").z + 0.035))
print("[lakshmi] cut fringe", cut(byname[HAIR], lambda p: not (abs(p.x) < 0.075 and p.y < nose.y + 0.05 and p.z < nose.z + 0.11)))  # only in front of the eyes: the sides stay


def plain_cloth(obj, colour):
    img = diffuse_image(obj)
    ao_img = image_with(obj, "_ao")
    px = pixels(img)
    ao = pixels(ao_img)[..., 0] if ao_img else np.ones(px.shape[:2], np.float32)
    weave = 0.94 + 0.06 * blur(rng.random(ao.shape).astype(np.float32), 1)
    px[..., :3] = np.array(colour, dtype=np.float32) * ((0.55 + 0.45 * ao) * weave)[..., None]
    img.pixels.foreach_set(px.ravel())


plain_cloth(byname[TOP], TOP_COLOUR)
plain_cloth(byname[TROUSERS], TROUSER_COLOUR)
suit = byname[TOP]

# Shoes: near-black leather.
shimg = diffuse_image(byname["shoes04"])
shp = pixels(shimg)
shp[..., :3] = np.array(SHOE_COLOUR, dtype=np.float32) * (0.5 + 1.2 * shp[..., :3].mean(-1, keepdims=True))
shimg.pixels.foreach_set(shp.ravel())

# ---- 3. Plain materials for export: Principled + <part>_color.png (+ <part>_normal.png).
MATNAME = {"low-poly": "eyes", HAIR: "hair", TOP: "top", TROUSERS: "trousers", "eyebrow001": "brows", "eyelashes01": "lashes"}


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
    name = MATNAME.get(part, part)
    src, nrm = diffuse_image(o), image_with(o, "normal")
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.85
    if src:
        tn = nt.nodes.new("ShaderNodeTexImage")
        cutout = part in (HAIR, "eyebrow001", "eyelashes01")  # hair cards: alpha-tested
        tn.image = save_copy(src, f"{name}_color", alpha=cutout)
        nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
        if cutout:
            nt.links.new(tn.outputs["Alpha"], bsdf.inputs["Alpha"])
    if nrm and part in (TOP, TROUSERS):
        nn = nt.nodes.new("ShaderNodeTexImage")
        nn.image = save_copy(nrm, f"{name}_normal", non_color=True)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(nn.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    o.data.materials.clear()
    o.data.materials.append(mat)


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


# Reduce to the budget (the head is protected by a vertex group; hair cards are never reduced: they facet).
keep = body.vertex_groups.new(name="keep_head")
keep.add(sorted({vi for i in head_polys for vi in body.data.polygons[i].vertices}), 1.0, "REPLACE")
head_tris = sum(len(body.data.polygons[i].vertices) - 2 for i in head_polys)
for o in meshes:
    key = "body" if o is body else part_of(o)
    target = BUDGET.get(key)
    if not target:
        continue
    cur = tris(o) - (head_tris if o is body else 0)
    if cur <= target:
        continue
    bpy.context.view_layer.objects.active = o
    d = o.modifiers.new("Decimate", "DECIMATE")
    d.ratio = target / cur
    if o is body:
        d.vertex_group = "keep_head"
        d.invert_vertex_group = True
        d.vertex_group_factor = 1.0
    bpy.ops.object.modifier_move_to_index(modifier="Decimate", index=0)
    bpy.ops.object.modifier_apply(modifier="Decimate")

# Skin under the clothes: pushed at least CLOTH_GAP inside the coat, so shoulders / arms don't poke through.
from mathutils.bvhtree import BVHTree
_cv, _cf = [], []
for c in (byname[TOP], byname[TROUSERS]):
    off = len(_cv)
    _cv += [c.matrix_world @ v.co for v in c.data.vertices]
    _cf += [[off + i for i in p.vertices] for p in c.data.polygons]
suit_bvh = BVHTree.FromPolygons(_cv, _cf)
kgi = body.vertex_groups["keep_head"].index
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
print("[lakshmi] skin verts pushed under the coat", pushed)

# Only bone weights travel: MPFB's helper / joint vertex groups would confuse the fit script.
for o in meshes:
    for g in [g for g in o.vertex_groups if not g.name.startswith("mixamorig:")]:
        o.vertex_groups.remove(g)

for o in meshes:
    print("[lakshmi]", o.name, "tris", tris(o))
print("[lakshmi] total tris", sum(tris(o) for o in meshes))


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
             "face34": (35.0, hz + 0.07, 0.6, 85), "back": (180.0, 0.5 * (hz + 0.2), 3.4, 50)}
    for name, (yaw, z, dist, lens) in shots.items():
        a = math.radians(yaw)
        cam.location = (math.sin(a) * dist, -math.cos(a) * dist, z)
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
    filepath=os.path.join(out_dir, "lakshmi.fbx"), use_selection=True, add_leaf_bones=False,
    bake_anim=False, path_mode="RELATIVE", use_armature_deform_only=True,
)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, "lakshmi_mpfb.blend"))
print("[lakshmi] wrote", os.path.join(out_dir, "lakshmi.fbx"))
