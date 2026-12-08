import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { createKit, frame, type Frame } from '../world/kit';

/**
 * Mylapore Police Station's insides, built off the map (east of the sea, past the far plane, so
 * nothing in town ever sees them): the interrogation room (cutscenes only) and the lock-up, which
 * you can walk about in: a cell (stained grey concrete, a mat, a water pot, tally marks, a high
 * vent, a bench; walls and bars are solid) facing a corridor that looks nothing like it (cream
 * walls over a green dado, red-oxide tiles, a tube light, the constable's desk and register, a
 * notice board, a clock, a visitors' bench). One kit.
 */
export const ROOM = new THREE.Vector3(1400, 0, 0);
export const LOCKUP = new THREE.Vector3(1410, 0, 0);
/** The bars run across the cell at this z (lock-up local); the cell is behind them (-z). */
export const BARS_Z = 0.5;
const CELL_W = 4.5;
const CELL_BACK = -4;
const CORRIDOR_W = 7.5;
const CORRIDOR_END = 4.6;
const H = 3;

/** Lock-up local -> world. */
export const L = (x: number, y: number, z: number) => LOCKUP.clone().add(new THREE.Vector3(x, y, z));
/** Interrogation room local -> world. */
export const R = (x: number, y: number, z: number) => ROOM.clone().add(new THREE.Vector3(x, y, z));
/** Where things are in the lock-up (local). */
export const SPOTS = {
  start: new THREE.Vector3(-0.4, 0, -1.6), // where he's left after the interrogation
  bench: new THREE.Vector3(-0.7, 0.45, -3.45), // his end of the bench (seat top)
  cellmate: new THREE.Vector3(1.1, 0.45, -3.45),
  bars: new THREE.Vector3(0.1, 0, 0.0), // standing at the bars
  plate: new THREE.Vector3(0.9, 0.03, 0.22), // the constable's tiffin, pushed under the bars
  desk: new THREE.Vector3(2.6, 0, 3.4),
};

const C = (h: number) => new THREE.Color(h);

export function buildStationRooms(scene: THREE.Scene, world: RAPIER.World) {
  const kit = createKit(world, []);

  // ---- Interrogation room (5.5 x 5.5): table, two chairs, a bulb, a barred window high up.
  {
    const f = box(R(0, 0, -2.75), 5.5, 5.5); // centred on ROOM
    const walls = C(0x8fa093);
    shell(kit, f, 5.5, 5.5, walls, walls, walls, C(0x6d6a62), false);
    const mid = 5.5 / 2;
    const STEEL = C(0x7d8388);
    kit.box(f, 1.5, 0.05, 0.85, 0, 0.74, mid, STEEL, false);
    for (const [u, v] of [[-0.68, -0.36], [0.68, -0.36], [-0.68, 0.36], [0.68, 0.36]]) kit.box(f, 0.05, 0.74, 0.05, u, 0, mid + v, STEEL, false);
    for (const v of [mid - 0.85, mid + 0.85]) {
      kit.box(f, 0.45, 0.04, 0.45, 0, 0.45, v, C(0x3b3f42), false);
      kit.box(f, 0.45, 0.45, 0.04, 0, 0.45, v + (v < mid ? -0.22 : 0.22), C(0x3b3f42), false);
      for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) kit.box(f, 0.04, 0.45, 0.04, a, 0, v + b, C(0x3b3f42), false);
    }
    kit.box(f, 5.5, 1.0, 0.02, 0, 0, 0.09, C(0x5d6b60), false); // darker dado, back wall
    kit.box(f, 1.2, 0.7, 0.05, 0, 2.0, 0.1, C(0xcfd7dc), false); // window glow
    for (let i = -2; i <= 2; i++) kit.box(f, 0.04, 0.7, 0.06, i * 0.25, 2.0, 0.12, C(0x2b2b2b), false);
    kit.box(f, 0.02, 0.8, 0.02, 0, 2.2, mid, C(0x222222), false); // flex
    kit.shape(f, new THREE.SphereGeometry(0.09, 10, 8), 0, 2.15, mid, C(0xfff1c8), 0, kit.bulbs);
    kit.box(f, 0.9, 2.1, 0.06, 2.0, 0, 5.45, C(0x4e5a52), false); // door
  }

  // ---- The lock-up: the cell behind the bars, the corridor in front.
  {
    const cellF = box(L(0, 0, CELL_BACK), CELL_W, BARS_Z - CELL_BACK);
    const corF = box(L(0, 0, BARS_Z), CORRIDOR_W, CORRIDOR_END - BARS_Z);
    const cellD = BARS_Z - CELL_BACK;
    const corD = CORRIDOR_END - BARS_Z;
    // The cell: grimy concrete, no paint left to speak of.
    const STAIN = C(0x4a4d47);
    shell(kit, cellF, CELL_W, cellD, STAIN, C(0x52554e), null, C(0x58554c), true);
    for (const [u, y, v, w, h] of [[-1.2, 0.3, 0.06, 1.4, 0.9], [1.0, 1.4, 0.06, 0.9, 0.7], [0.2, 0.0, 0.06, 2.4, 0.35]] as const) kit.box(cellF, w, h, 0.02, u, y, v, C(0x3b3d38), false); // damp patches
    for (let i = 0; i < 9; i++) kit.box(cellF, 0.02, 0.22, 0.02, -2.0 + i * 0.06 + (i === 4 || i === 8 ? 0.04 : 0), 1.5, 0.07, C(0x2a2a27), false); // tally marks
    kit.box(cellF, 0.6, 0.32, 0.05, 0.9, 2.45, 0.08, C(0x9aa6a8), false); // high vent
    for (let i = -2; i <= 2; i++) kit.box(cellF, 0.03, 0.32, 0.06, 0.9 + i * 0.12, 2.45, 0.1, C(0x2b2520), false);
    kit.box(cellF, 3.2, 0.45, 0.55, 0, 0, 0.6, C(0x7c7a72), true); // the bench
    kit.box(cellF, 1.2, 0.02, 0.7, -1.2, 0, 2.2, C(0x8b7448), false); // jute mat
    kit.shape(cellF, new THREE.CylinderGeometry(0.13, 0.16, 0.32, 10), 1.75, 0, 2.6, C(0xb8bec2)); // steel water pot
    kit.shape(cellF, new THREE.CylinderGeometry(0.05, 0.04, 0.1, 8), 1.75, 0, 2.95, C(0xc2c8cc)); // tumbler
    // The bars, rusting.
    const RUST = C(0x3a2f28);
    for (let u = -CELL_W / 2 + 0.08; u <= CELL_W / 2 - 0.05; u += 0.14) kit.box(cellF, 0.035, H - 0.2, 0.035, u, 0, cellD, RUST, false);
    kit.box(cellF, CELL_W, 0.08, 0.08, 0, H - 0.2, cellD, RUST, false);
    kit.box(cellF, CELL_W, 0.08, 0.08, 0, 1.1, cellD, RUST, false);
    kit.solid(cellF, CELL_W, H, 0.12, 0, 0, cellD); // you can't walk through them
    // The corridor: painted, tiled, lit; the station's side.
    shell(kit, corF, CORRIDOR_W, corD, C(0xe3d9bd), C(0xe3d9bd), C(0xe3d9bd), C(0x8c3b2a), false, true);
    kit.box(corF, CORRIDOR_W, 1.1, 0.02, 0, 0, corD - 0.02, C(0x2f5d45), false); // green dado
    // The corridor wall either side of the cell front (the bars fill the middle).
    const side = (CORRIDOR_W - CELL_W) / 2;
    for (const s of [-1, 1]) {
      kit.box(corF, side, H, 0.15, s * (CELL_W / 2 + side / 2), 0, 0, C(0xe3d9bd), false);
      kit.box(corF, side, 1.1, 0.02, s * (CELL_W / 2 + side / 2), 0, 0.09, C(0x2f5d45), false);
    }
    for (const s of [-1, 1]) kit.box(corF, 0.02, 1.1, corD, s * (CORRIDOR_W / 2 - 0.02), 0, corD / 2, C(0x2f5d45), false);
    for (let x = -3; x <= 3; x++) for (let z = 0; z < 4; z++) if ((x + z) % 2 === 0) kit.box(corF, 1.0, 0.012, 1.0, x, 0.005, 0.5 + z, C(0x7a3022), false); // tiles
    kit.box(corF, 1.2, 0.06, 0.1, 0, 2.5, corD - 0.06, C(0xf4f4f4), false); // tube light fitting
    kit.shape(corF, new THREE.BoxGeometry(1.1, 0.05, 0.05), 0, 2.48, corD - 0.1, C(0xf4fbff), 0, kit.bulbs);
    kit.box(corF, 1.4, 0.76, 0.7, 2.6, 0, 2.9, C(0x6b4a2e), false); // desk
    kit.box(corF, 0.42, 0.04, 0.3, 2.4, 0.76, 2.85, C(0xefe6cf), false); // register
    kit.box(corF, 0.45, 0.45, 0.45, 2.6, 0, 3.6, C(0x5a3d26), false); // chair
    kit.box(corF, 1.1, 0.75, 0.03, -2.4, 1.3, corD - 0.03, C(0x8a6a44), false); // notice board
    for (const [u, y] of [[-2.7, 1.75], [-2.3, 1.55], [-2.05, 1.8], [-2.6, 1.4]] as const) kit.box(corF, 0.22, 0.28, 0.01, u, y, corD - 0.05, C(0xf2efe6), false);
    kit.shape(corF, new THREE.CylinderGeometry(0.17, 0.17, 0.04, 16).rotateX(Math.PI / 2), 0.9, 2.15, corD - 0.04, C(0xf6f3ea)); // clock
    kit.box(corF, 2.0, 0.42, 0.42, -2.5, 0, 1.5, C(0x6b4a2e), false); // visitors' bench
  }

  const setNight = kit.build(scene, true);
  setNight(1); // bulbs always on
}

/** A frame for a room of w x d whose back (north) wall is at `at`.z and centred on `at`.x. */
function box(at: THREE.Vector3, w: number, d: number): Frame {
  return frame({ x0: at.x - w / 2, x1: at.x + w / 2, z0: at.z, z1: at.z + d, front: 'n' });
}

/**
 * Floor, ceiling and walls of a room in frame f (v = 0 is the back wall). frontWall null = open
 * (the bars or the corridor are there). solid = walls you can't walk through (the cell).
 */
function shell(kit: ReturnType<typeof createKit>, f: Frame, w: number, d: number, back: THREE.Color, sides: THREE.Color, front: THREE.Color | null, floor: THREE.Color, solid: boolean, noBack = false) {
  const T = 0.15;
  kit.box(f, w + 2 * T, 0.1, d, 0, -0.1, d / 2, floor, solid);
  kit.box(f, w + 2 * T, 0.15, d, 0, H, d / 2, C(0x5f645f), solid); // ceiling
  if (!noBack) kit.box(f, w, H, T, 0, 0, 0, back, solid);
  if (front) kit.box(f, w, H, T, 0, 0, d, front, solid);
  kit.box(f, T, H, d, -w / 2 - T / 2, 0, d / 2, sides, solid);
  kit.box(f, T, H, d, w / 2 + T / 2, 0, d / 2, sides, solid);
}
