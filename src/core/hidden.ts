import * as THREE from 'three';

const update = THREE.Object3D.prototype.updateMatrixWorld;

/**
 * Hidden = free: skip this object's whole subtree in the per-frame matrix update while it is
 * invisible. three's own `matrixWorldAutoUpdate = false` only skips the node itself and still
 * recomputes every child (each NPC skeleton is ~67 bones), so hundreds of hidden people cost as
 * much as visible ones. It catches up the frame it is shown again (its updateMatrix() marks it).
 */
export function skipWhenHidden(obj: THREE.Object3D) {
  obj.updateMatrixWorld = function (this: THREE.Object3D, force?: boolean) {
    if (this.visible) update.call(this, force);
  };
}
