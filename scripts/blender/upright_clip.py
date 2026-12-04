"""
Straighten a slouched standing clip (Mixamo idle: hands in front of the hips, one arm swung out, the
other tucked into the hip) into a relaxed stance: upper arms hanging straight down beside the body,
forearms with a slight forward bend, hands beside the thighs. Run headless on a clip GLB that
mixamo_to_glb.py wrote (skeleton + one action); build-models.mjs calls it for clips with `upright`.

  blender -b --factory-startup --python scripts/blender/upright_clip.py -- IN.glb OUT.glb

Every frame each arm bone's direction (joint -> child joint) is turned most of the way (HOLD) onto a
target direction about its own joint and re-keyed; the rest of the clip's motion (breathing, small
sway) stays.
"""
import sys

import bpy
from mathutils import Matrix, Vector

HOLD = 0.85  # how far each arm bone is turned onto its target (1 = fully, no idle motion left)
# Target directions as (outward, forward) offsets from straight down:
UPPER_ARM = (0.2, -0.04)  # hangs down, just clear of the torso
FOREARM = (0.06, 0.1)  # slight bend at the elbow: hands beside the thighs, a little forward

src, dst = sys.argv[sys.argv.index("--") + 1 :][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
act = arm.animation_data.action
sc = bpy.context.scene
f0, f1 = (int(round(x)) for x in act.frame_range)


def head(name):
    return arm.matrix_world @ arm.pose.bones[name].head


# Forward = heel-to-toe in the first frame, flattened; outward per side = away from the hips.
sc.frame_set(f0)
fwd = head("LeftToeBase") - head("LeftFoot")
fwd.z = 0
fwd.normalize()
down = Vector((0, 0, -1))
side = fwd.cross(Vector((0, 0, 1))).normalized()
out_dir = {}
for s in ("Left", "Right"):
    o = side if (head(f"{s}Arm") - head("Hips")).dot(side) > 0 else -side
    out_dir[s] = o

CHAINS = []
for s in ("Left", "Right"):
    CHAINS.append((f"{s}Arm", f"{s}ForeArm", (down + out_dir[s] * UPPER_ARM[0] + fwd * UPPER_ARM[1]).normalized()))
    CHAINS.append((f"{s}ForeArm", f"{s}Hand", (down + out_dir[s] * FOREARM[0] + fwd * FOREARM[1]).normalized()))
for pb in arm.pose.bones:
    pb.rotation_mode = "QUATERNION"

for f in range(f0, f1 + 1):
    sc.frame_set(f)
    for bone, child, target in CHAINS:
        pb = arm.pose.bones[bone]
        h = head(bone)
        d = (head(child) - h).normalized()
        q = d.rotation_difference(d.slerp(target, HOLD))
        world = arm.matrix_world @ pb.matrix
        world = Matrix.Translation(h) @ q.to_matrix().to_4x4() @ Matrix.Translation(-h) @ world
        pb.matrix = arm.matrix_world.inverted() @ world
        bpy.context.view_layer.update()
    for bone, _, _ in CHAINS:
        arm.pose.bones[bone].keyframe_insert("rotation_quaternion", frame=f)

bpy.ops.export_scene.gltf(
    filepath=dst,
    export_format="GLB",
    export_animations=True,
    export_animation_mode="ACTIVE_ACTIONS",
    export_force_sampling=True,
    export_frame_range=False,
)
print(f"[upright_clip] wrote {dst} ({f1 - f0 + 1} frames)")
