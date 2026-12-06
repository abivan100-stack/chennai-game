import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { FOREST, FOREST_SPOTS, type Lot } from './layout';
import { createKit, frame } from './kit';
import { addTreeSpot } from './treeSpots';

/**
 * The scrub forest in the south-west corner (layout.FOREST_BLOCKS): two blocks of dense trees,
 * thorny undergrowth, fallen logs and boulders on dark earth, Perungudi Main Road running
 * between them with no street lamps. A dirt track leads off the road to a small clearing (where
 * the last ride ends, cutscene/lastRide.ts). An old forest department board at the edge.
 * Trees go through treeSpots (leaf cards near, low-poly far, one draw call with the rest); the
 * ground, bushes, logs and rocks are one kit (merged, chunked by map cell).
 */
const TREE_STEP = 7.5; // m between trees (jittered)
const TREE_SCALE: [number, number] = [0.85, 1.45];
const EDGE = 1.5; // keep trunks off the pavement
const CLEARING_R = 5.5;
const TRACK_W = 2.6;
const BUSH_PER_TREE = 1.6;

const C = (hex: number) => new THREE.Color(hex);
const EARTH = [0x3e3524, 0x463a26, 0x3a3a22, 0x4a3f2a];
const BUSH = [0x2e4a1f, 0x355522, 0x29421c, 0x3d5a26, 0x4a5a2a];
const DIRT = C(0x6b5536);

export function createForest(scene: THREE.Scene, world: RAPIER.World) {
  const kit = createKit(world, [['காப்புக் காடு', 'RESERVE FOREST · NO ENTRY', '#2e5d32', '#f5f1d6']]);
  let seed = 4242;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const spots = FOREST_SPOTS();
  const clearing = new THREE.Vector2(spots.clearing.x, spots.clearing.z);
  const track = new THREE.Vector2(spots.track.x, spots.track.z);
  /** Distance from (x, z) to the track (a straight line from the road into the clearing). */
  const toTrack = (x: number, z: number) => {
    const p = new THREE.Vector2(x, z);
    const ab = clearing.clone().sub(track);
    const t = THREE.MathUtils.clamp(p.clone().sub(track).dot(ab) / ab.lengthSq(), 0, 1);
    return p.distanceTo(track.clone().addScaledVector(ab, t));
  };
  const open = (x: number, z: number, pad = 0) => Math.hypot(x - clearing.x, z - clearing.y) < CLEARING_R + pad || toTrack(x, z) < TRACK_W / 2 + pad;
  const logs = new THREE.CylinderGeometry(0.22, 0.26, 1, 7).rotateZ(Math.PI / 2).translate(0, 0.22, 0);
  const bush = new THREE.IcosahedronGeometry(1, 0);
  const rock = new THREE.DodecahedronGeometry(1, 0);

  for (const b of FOREST()) {
    const lot: Lot = { x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, front: 'n' };
    const f = frame(lot);
    // Dark leaf-littered earth in patches (vertex colours vary).
    const PATCH = 6;
    for (let x = b.x0; x < b.x1; x += PATCH) {
      for (let z = b.z0; z < b.z1; z += PATCH) {
        const w = Math.min(PATCH, b.x1 - x);
        const d = Math.min(PATCH, b.z1 - z);
        const u = x + w / 2 - (b.x0 + b.x1) / 2;
        const v = z + d / 2 - b.z0;
        kit.box(f, w, 0.04, d, u, 0, v, C(EARTH[Math.floor(rnd() * EARTH.length)]), false);
      }
    }
    // Trees on a jittered grid, undergrowth between them, now and then a log or a rock.
    for (let x = b.x0 + EDGE + TREE_STEP / 2; x < b.x1 - EDGE; x += TREE_STEP) {
      for (let z = b.z0 + EDGE + TREE_STEP / 2; z < b.z1 - EDGE; z += TREE_STEP) {
        const tx = THREE.MathUtils.clamp(x + (rnd() - 0.5) * TREE_STEP * 0.8, b.x0 + EDGE, b.x1 - EDGE);
        const tz = THREE.MathUtils.clamp(z + (rnd() - 0.5) * TREE_STEP * 0.8, b.z0 + EDGE, b.z1 - EDGE);
        if (!open(tx, tz, 1.2)) {
          const s = TREE_SCALE[0] + rnd() * (TREE_SCALE[1] - TREE_SCALE[0]);
          addTreeSpot(tx, 0, tz, s);
          world.createCollider(RAPIER.ColliderDesc.cylinder(1.5 * s, 0.25 * s).setTranslation(tx, 1.5 * s, tz));
        }
        for (let k = 0; k < BUSH_PER_TREE; k++) {
          const bx = THREE.MathUtils.clamp(x + (rnd() - 0.5) * TREE_STEP, b.x0 + 0.8, b.x1 - 0.8);
          const bz = THREE.MathUtils.clamp(z + (rnd() - 0.5) * TREE_STEP, b.z0 + 0.8, b.z1 - 0.8);
          if (open(bx, bz, 0.3) || rnd() > 0.8) continue;
          const g = bush.clone().scale(0.9 + rnd() * 1.3, 0.5 + rnd() * 0.7, 0.9 + rnd() * 1.3);
          kit.geo.add(g, new THREE.Matrix4().makeRotationY(rnd() * 6.3).setPosition(bx, 0.15, bz), C(BUSH[Math.floor(rnd() * BUSH.length)]));
        }
        if (rnd() < 0.12) {
          const lx = x + (rnd() - 0.5) * 4;
          const lz = z + (rnd() - 0.5) * 4;
          if (!open(lx, lz, 1)) kit.geo.add(logs.clone().scale(2 + rnd() * 2.5, 1, 1), new THREE.Matrix4().makeRotationY(rnd() * 6.3).setPosition(lx, 0, lz), C(0x4b3621));
        }
        if (rnd() < 0.1) {
          const rx = x + (rnd() - 0.5) * 4;
          const rz = z + (rnd() - 0.5) * 4;
          if (!open(rx, rz, 1)) kit.geo.add(rock.clone().scale(0.5 + rnd() * 0.6, 0.35 + rnd() * 0.4, 0.5 + rnd() * 0.6), new THREE.Matrix4().makeRotationY(rnd() * 6.3).setPosition(rx, 0.1, rz), C(0x6e6a62));
        }
      }
    }
  }

  // The dirt track off Perungudi Main Road and the clearing at its end (bare trampled earth).
  const len = track.distanceTo(clearing);
  const mid = track.clone().add(clearing).multiplyScalar(0.5);
  kit.geo.box(TRACK_W, 0.05, len, mid.x, 0.03, mid.y, DIRT, Math.atan2(clearing.x - track.x, clearing.y - track.y));
  kit.geo.add(new THREE.CircleGeometry(CLEARING_R, 14).rotateX(-Math.PI / 2), new THREE.Matrix4().setPosition(clearing.x, 0.05, clearing.y), DIRT);

  // An old forest department board beside the track, facing the road.
  const board = frame({ x0: track.x + 2.4, x1: track.x + 6.4, z0: track.y + 0.5, z1: track.y + 1, front: 'n' });
  kit.box(board, 0.1, 1.6, 0.1, -1.5, 0, 0.2, C(0x5b5045));
  kit.box(board, 0.1, 1.6, 0.1, 1.5, 0, 0.2, C(0x5b5045));
  kit.board(board, 0, 0, 1.6, 0.15, 3.6, 0.9);

  return kit.build(scene);
}
