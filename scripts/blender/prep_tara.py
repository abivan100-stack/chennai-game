"""
Prepare "tara" (Sketchfab, a Daz Genesis 8 Female with hair / blouse / flared trousers) as Lakshmi, ready for
fit_to_hero_rig.py:

  blender -b --factory-startup --python scripts/blender/prep_tara.py -- IN.fbx TEXDIR OUT_DIR

- Genesis 8 bones renamed to Mixamo names (the fit script maps Mixamo-named rigs straight across; twist,
  face, toe and carpal bones fold into their mapped parents there).
- Only the body is skinned in the file: the hair, brows, lashes and clothes get the body's weights
  (nearest surface) and an Armature modifier.
- Unseen parts dropped (teeth, mouth, cornea, eye moisture); body skin hidden under the clothes deleted, so
  it can't poke through and costs no triangles.
- Materials merged per texture and given simple names the pipeline budgets by (head, torso, arms, legs, eyes,
  hair, scalp, brows, lashes, top, pants); textures written to OUT_DIR/textures/<name>_color.png, with the
  Daz transparency maps baked into the alpha of the hair / scalp / brows / lashes.

Writes OUT_DIR/lakshmi.fbx.
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1 :]
src, tex_in, out_dir = (os.path.abspath(a) for a in argv[:3])
tex_out = os.path.join(out_dir, "textures")
os.makedirs(tex_out, exist_ok=True)

DROP = {"Teeth", "Mouth", "Cornea", "EyeMoisture", "EyeMoisture.001", "Eyelashes"}  # lashes: their cards render as solid black almonds once simplified
# Daz material -> our part (one texture each)
PART = {
    "Face": "head", "Lips": "head", "Ears": "head", "EyeSocket": "head",
    "Torso": "torso", "Arms": "arms", "Fingernails": "arms", "Legs": "legs", "Toenails": "legs",
    "Pupils": "eyes", "Irises": "eyes", "Sclera": "sclera",  # (the eye map's sclera area is dark: plain white instead)
    "Hair Base": "hair", "Scalp": "scalp", "Eyelashes": "lashes", "defaultMat": "brows",
    "top_side": "top", "top_mid": "top", "sleeves": "top", "belt.001": "top", "top_back": "top", "skirt": "top", "cuffs": "top",
    "pants": "pants", "belt": "pants",
}
# part -> (colour image, alpha image or None, flat colour if no colour image)
TEX = {
    "head": ("G8FBaseFaceMapD_1001", None), "torso": ("G8FBaseTorsoMapD_1002", None),
    "arms": ("G8FBaseArmsMapD_1004", None), "legs": ("G8FBaseLegsMapD_1003", None),
    "eyes": ("TWAnakkuEyes01_1007", None), "sclera": (None, None), "hair": ("GwenniliHairDif5", "GwennilHairTrs"),
    "scalp": ("GwenniliScalpDif5", "GwenniliScalpTrs"), "lashes": (None, "G8FBaseEyelashes_1006"),
    "brows": (None, "Mitzi_Brows01"), "top": ("01FLOBlouse_BaseColor", None), "pants": ("01FLOFlarePants_BaseColor", None),
}
SKIN_TINT = (0.93, 0.83, 0.74)  # a warm South Indian tone over the fair stock skin
SKIN_PARTS = {"head", "torso", "arms", "legs"}
FLAT = {"lashes": (0.02, 0.015, 0.012), "brows": (0.06, 0.04, 0.03), "sclera": (0.86, 0.84, 0.8)}
BONES = {"hip": "Hips", "abdomenLower": "Spine", "abdomenUpper": "Spine1", "chestLower": "Spine2", "neckLower": "Neck", "head": "Head"}
for s, side in (("l", "Left"), ("r", "Right")):
    BONES.update({f"{s}Collar": f"{side}Shoulder", f"{s}ShldrBend": f"{side}Arm", f"{s}ForearmBend": f"{side}ForeArm", f"{s}Hand": f"{side}Hand",
                  f"{s}ThighBend": f"{side}UpLeg", f"{s}Shin": f"{side}Leg", f"{s}Foot": f"{side}Foot", f"{s}Toe": f"{side}ToeBase"})
    for d, m in (("Thumb", "Thumb"), ("Index", "Index"), ("Mid", "Middle"), ("Ring", "Ring"), ("Pinky", "Pinky")):
        for k in (1, 2, 3):
            BONES[f"{s}{d}{k}"] = f"{side}Hand{m}{k}"
HIDDEN_PARTS = {"torso", "arms", "legs"}  # body skin that may sit under the clothes
HIDE_REACH = 0.04  # m along the skin normal: clothes this close = the skin is covered

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=src, automatic_bone_orientation=False)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
body = next(o for o in meshes if o.name.startswith("Genesis8Female.") or o.name == "Genesis8Female.Shape")

# ---- Bones
for b in arm.data.bones:
    if b.name in BONES:
        b.name = BONES[b.name]
missing = sorted(set(BONES.values()) - {b.name for b in arm.data.bones})
print("[prep_tara] bones renamed; missing:", missing)
# (vertex groups follow bone renames automatically)


# ---- Materials: drop unseen faces, merge per part
def image(stem):
    if not stem:
        return None
    for ext in (".jpg", ".jpeg", ".png"):
        p = os.path.join(tex_in, stem + ext)
        if os.path.exists(p):
            return bpy.data.images.load(p)
    raise FileNotFoundError(stem)


def pixels(img):
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(img.size[1], img.size[0], 4)


part_mats = {}


def part_material(part):
    if part in part_mats:
        return part_mats[part]
    col, alpha = TEX[part]
    ci, ai = image(col), image(alpha)
    base = ci or ai
    w, h = base.size if base else (16, 16)
    if part in ("head",):
        w = h = min(w, 2048)
    else:
        w = h = min(w, 1024)
    out = np.ones((h, w, 4), dtype=np.float32)
    if ci:
        ci.scale(w, h)
        out[...] = pixels(ci)
        if part in SKIN_PARTS:
            out[..., :3] *= np.array(SKIN_TINT, dtype=np.float32)
    else:
        out[..., :3] = FLAT[part]
    if ai:
        ai.scale(w, h)
        out[..., 3] = pixels(ai)[..., :3].mean(-1)
    img = bpy.data.images.new(f"{part}_color", w, h, alpha=bool(ai))
    img.pixels.foreach_set(out.ravel())
    img.filepath_raw = os.path.join(tex_out, f"{part}_color.png")
    img.file_format = "PNG"
    img.save()
    m = bpy.data.materials.new(part)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tn = nt.nodes.new("ShaderNodeTexImage")
    tn.image = img
    nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
    if ai:
        nt.links.new(tn.outputs["Alpha"], bsdf.inputs["Alpha"])
    part_mats[part] = m
    print(f"[prep_tara] {part}: {w}px{' + alpha' if ai else ''}")
    return m


import bmesh

for m in bpy.data.materials:  # free the simple names for our merged materials
    m.name = "daz_" + m.name
SLEEVE_MATS = {"sleeves", "cuffs"}
sleeve_verts = {}  # mesh name -> vertex indices of the flared sleeves (weights fixed below)
for o in meshes:
    names = [m.name[4:] if m else "" for m in o.data.materials]
    sv = {v for p in o.data.polygons if names[p.material_index] in SLEEVE_MATS for v in p.vertices}
    if sv:
        sleeve_verts[o.name] = sv
    bm = bmesh.new()
    bm.from_mesh(o.data)
    gone = [f for f in bm.faces if names[f.material_index] in DROP or names[f.material_index] not in PART]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(o.data)
    bm.free()
    parts = sorted({PART[n] for n in names if n in PART})
    idx = {p: i for i, p in enumerate(parts)}
    remap = [idx.get(PART.get(n), 0) for n in names]
    old = [p.material_index for p in o.data.polygons]  # (materials.clear() resets the face indices)
    o.data.materials.clear()
    for p in parts:
        o.data.materials.append(part_material(p))
    for p, i in zip(o.data.polygons, old):
        p.material_index = remap[i]
    print(f"[prep_tara] {o.name}: dropped {len(gone)} faces, parts {parts}")
meshes = [o for o in meshes if len(o.data.polygons)]

# Daz maps each body part to its own UDIM tile (Face 1001, Torso 1002, Legs 1003, Arms 1004...): bring every
# face's UVs back into 0..1 of its own texture, or the atlas packing clamps them into garbage.
import math

for o in meshes:
    uv = o.data.uv_layers.active.data
    moved = 0
    for p in o.data.polygons:
        us = [uv[li].uv for li in p.loop_indices]
        tu = math.floor(sum(u.x for u in us) / len(us))
        tv = math.floor(sum(u.y for u in us) / len(us))
        if tu or tv:
            moved += 1
            for li in p.loop_indices:
                uv[li].uv = (uv[li].uv.x - tu, uv[li].uv.y - tv)
    print(f"[prep_tara] {o.name}: {moved} faces moved back from UDIM tiles")

# ---- Weights for the unskinned meshes (nearest body surface), all on the armature
for o in meshes:
    if o is body:
        continue
    bpy.context.view_layer.objects.active = o
    for g in list(o.vertex_groups):
        o.vertex_groups.remove(g)
    dt = o.modifiers.new("weights", "DATA_TRANSFER")
    dt.object = body
    dt.use_vert_data = True
    dt.data_types_verts = {"VGROUP_WEIGHTS"}
    dt.vert_mapping = "POLYINTERP_NEAREST"
    dt.layers_vgroup_select_src = "ALL"
    dt.layers_vgroup_select_dst = "NAME"
    bpy.ops.object.datalayout_transfer(modifier=dt.name)
    bpy.ops.object.modifier_move_to_index(modifier=dt.name, index=0)
    bpy.ops.object.modifier_apply(modifier=dt.name)
    for md in [md for md in o.modifiers if md.type == "ARMATURE"]:
        o.modifiers.remove(md)
    am = o.modifiers.new("Armature", "ARMATURE")
    am.object = arm
    mw = o.matrix_world.copy()
    o.parent = arm
    o.matrix_world = mw
    sv = sleeve_verts.get(o.name)
    if sv:
        # A wide flared sleeve takes chest / hip weights from the nearest body surface and stretches when the
        # arm moves: keep only the arm chain of its own side, renormalised.
        import re as _re
        side_re = {1: _re.compile(r"^(Left(Shoulder|Arm|ForeArm|Hand)|l(Shldr|Forearm|Carpal|Collar))"), -1: _re.compile(r"^(Right(Shoulder|Arm|ForeArm|Hand)|r(Shldr|Forearm|Carpal|Collar))")}
        names_g = {g.index: g.name for g in o.vertex_groups}
        fixed = 0
        for vi in sv:
            v = o.data.vertices[vi]
            side = 1 if (o.matrix_world @ v.co).x > 0 else -1
            keep = [(g.group, g.weight) for g in v.groups if side_re[side].match(names_g[g.group])]
            tot = sum(w for _, w in keep)
            if not keep or tot <= 0:
                continue
            for g in list(v.groups):
                o.vertex_groups[g.group].remove([vi])
            for gi, w in keep:
                o.vertex_groups[gi].add([vi], w / tot, "REPLACE")
            fixed += 1
        print(f"[prep_tara] {o.name}: {fixed} sleeve vertices tied to the arm only")
    print(f"[prep_tara] {o.name}: weights from the body, {len(o.vertex_groups)} groups")

# ---- Loose hair cards hanging in front of the face (simplified, they smear across the eyes)
_head = [body.matrix_world @ body.data.vertices[v].co for p in body.data.polygons
         if body.data.materials[p.material_index].name == "head" for v in p.vertices]
nose = min(_head, key=lambda q: q.y)  # the face looks down -y
hair = next(o for o in meshes if any(m.name == "hair" for m in o.data.materials))
bm = bmesh.new()
bm.from_mesh(hair.data)
hmw = hair.matrix_world
front = [f for f in bm.faces if (lambda c: abs(c.x - nose.x) < 0.1 and c.y < nose.y + 0.06 and c.z < nose.z + 0.075)(hmw @ f.calc_center_median())]
bmesh.ops.delete(bm, geom=front, context="FACES")
bm.to_mesh(hair.data)
bm.free()
print(f"[prep_tara] hair cards in front of the face removed: {len(front)} (nose at {tuple(round(c, 3) for c in nose)})")

# ---- Body skin under the clothes
cloth = [o for o in meshes if any(m.name in ("top", "pants") for m in o.data.materials)]
cv, cf = [], []
for c in cloth:
    off = len(cv)
    cv += [c.matrix_world @ v.co for v in c.data.vertices]
    cf += [[off + i for i in p.vertices] for p in c.data.polygons]
bvh = BVHTree.FromPolygons(cv, cf)
bmw = body.matrix_world
nmat = bmw.to_3x3().inverted().transposed()
hidden_idx = {i for i, m in enumerate(body.data.materials) if m.name in HIDDEN_PARTS}
bm = bmesh.new()
bm.from_mesh(body.data)
covered = []
for f in bm.faces:
    if f.material_index not in hidden_idx:
        continue
    c = bmw @ f.calc_center_median()
    n = (nmat @ f.normal).normalized()
    hit = bvh.ray_cast(c + n * 0.001, n, HIDE_REACH)[0]
    if hit is not None:
        covered.append(f)
bmesh.ops.delete(bm, geom=covered, context="FACES")
bm.to_mesh(body.data)
bm.free()
print(f"[prep_tara] body faces under the clothes removed: {len(covered)}")

for o in meshes:
    print(f"[prep_tara] {o.name}: {sum(len(p.vertices) - 2 for p in o.data.polygons)} tris")

bpy.ops.object.select_all(action="DESELECT")
for o in meshes + [arm]:
    o.select_set(True)
bpy.ops.export_scene.fbx(
    filepath=os.path.join(out_dir, "lakshmi.fbx"), use_selection=True, add_leaf_bones=False,
    bake_anim=False, path_mode="RELATIVE", use_armature_deform_only=True,
)
print("[prep_tara] wrote", os.path.join(out_dir, "lakshmi.fbx"))
