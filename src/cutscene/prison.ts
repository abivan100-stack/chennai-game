import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { createKit, frame } from '../world/kit';

/**
 * Puzhal Central Prison, built off the map at PRISON (past the station rooms and the court): a
 * walled yard of packed earth (7 m walls, barbed wire, a watchtower), Barrack 6 along the north
 * side with a hall of sleeping mats you can walk into, the mess shed on the east side, a big neem
 * in the middle, the iron gate on the south wall. Everything you can walk into is solid. One kit.
 */
export const PRISON = new THREE.Vector3(1800, 0, 0);
/** Prison local -> world (x east, z south; the gate is at +z). */
export const P = (x: number, y: number, z: number) => PRISON.clone().add(new THREE.Vector3(x, y, z));
const YARD_W = 36;
const YARD_D = 30;
const WALL_H = 7;
const BARRACK = { z0: -15, z1: -7, w: 24, h: 4.6 };
const DOOR_W = 2.2;

/** Where things are (prison local). */
export const PRISON_SPOTS = {
  gate: new THREE.Vector3(0, 0, 13.2), // just inside the gate, facing north
  tree: new THREE.Vector3(-7, 0, 1),
  friendSeat: new THREE.Vector3(-7.9, 0.45, 2.3), // on the platform round the neem
  mess: new THREE.Vector3(14.2, 0, -1), // at the counter
  mat: new THREE.Vector3(-4.5, 0, -11.5), // your mat in the barrack
  barrackDoor: new THREE.Vector3(0, 0, -6.4),
  bullyMark: new THREE.Vector3(-2.5, 0, 3.5), // where Kaala stops you on the way in
  tower: new THREE.Vector3(-16, 0, 13),
};

const C = (h: number) => new THREE.Color(h);

export function buildPrison(scene: THREE.Scene, world: RAPIER.World) {
  const kit = createKit(world, [
    ['சிறை அறை 6', 'BARRACK 6', '#1f3b2a', '#f2e8c9'],
    ['புழல் மத்திய சிறை', 'PUZHAL CENTRAL PRISON', '#2a2a2a', '#f0d27a'],
    ['உணவுக் கூடம்', 'MESS', '#5a1f14', '#f6e6c8'],
  ]);
  const { box, shape } = kit;
  // Frame with v running south from the north wall (front 'n' at z0 = -YARD_D / 2).
  const f = frame({ x0: PRISON.x - YARD_W / 2, x1: PRISON.x + YARD_W / 2, z0: PRISON.z - YARD_D / 2, z1: PRISON.z + YARD_D / 2, front: 'n' });
  const v = (z: number) => z + YARD_D / 2;
  const EARTH = C(0x8c7558);
  const WALL = C(0xb9ad94);
  const STAIN = C(0x8a806c);
  // Ground: earth, and a wide margin so nothing falls off past the walls.
  box(f, YARD_W + 30, 0.4, YARD_D + 30, 0, -0.4, v(0), EARTH);
  for (const [x, z, w, d] of [[-6, 6, 9, 6], [9, 3, 7, 10], [-12, -3, 6, 5]] as const) box(f, w, 0.01, d, x, 0.003, v(z), C(0x7d684e), false); // worn patches
  // The walls: tall, stained at the foot, barbed wire on top.
  const wall = (x: number, z: number, w: number, d: number) => {
    box(f, w, WALL_H, d, x, 0, v(z), WALL);
    box(f, w + 0.02, 1.2, d + 0.02, x, 0, v(z), STAIN, false);
  };
  wall(0, -YARD_D / 2 - 0.3, YARD_W + 0.6, 0.6);
  wall(-YARD_W / 2 - 0.3, 0, 0.6, YARD_D);
  wall(YARD_W / 2 + 0.3, 0, 0.6, YARD_D);
  const gateW = 4.4;
  wall(-(YARD_W + gateW) / 4 - 0.15, YARD_D / 2 + 0.3, (YARD_W - gateW) / 2 + 0.3, 0.6);
  wall((YARD_W + gateW) / 4 + 0.15, YARD_D / 2 + 0.3, (YARD_W - gateW) / 2 + 0.3, 0.6);
  const WIRE = C(0x3d3d3d);
  const posts = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 3);
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      const z = z0 + ((z1 - z0) * i) / n;
      box(f, 0.06, 0.9, 0.06, x, WALL_H, v(z), WIRE, false);
      if (i < n) shape(f, new THREE.TorusGeometry(0.28, 0.015, 4, 10).rotateY(Math.atan2(x1 - x0, z1 - z0)), (x + (x1 - x0) / n / 2), WALL_H + 0.55, v(z + (z1 - z0) / n / 2), WIRE);
    }
    for (const y of [WALL_H + 0.3, WALL_H + 0.8]) {
      const len = Math.hypot(x1 - x0, z1 - z0);
      box(f, Math.abs(x1 - x0) > 0.1 ? len : 0.02, 0.02, Math.abs(z1 - z0) > 0.1 ? len : 0.02, (x0 + x1) / 2, y, v((z0 + z1) / 2), WIRE, false);
    }
  };
  posts(-YARD_W / 2, -YARD_D / 2, YARD_W / 2, -YARD_D / 2);
  posts(-YARD_W / 2, -YARD_D / 2, -YARD_W / 2, YARD_D / 2);
  posts(YARD_W / 2, -YARD_D / 2, YARD_W / 2, YARD_D / 2);
  posts(-YARD_W / 2, YARD_D / 2, -gateW / 2, YARD_D / 2);
  posts(gateW / 2, YARD_D / 2, YARD_W / 2, YARD_D / 2);
  // The iron gate, shut.
  const IRON = C(0x2e3236);
  box(f, gateW, 5.5, 0.15, 0, 0, v(YARD_D / 2 + 0.3), C(0x3a4046));
  for (let x = -gateW / 2 + 0.2; x < gateW / 2; x += 0.25) box(f, 0.05, 5.5, 0.08, x, 0, v(YARD_D / 2 + 0.18), IRON, false);
  box(f, gateW + 1.2, 1.0, 0.5, 0, 5.6, v(YARD_D / 2 + 0.3), WALL, false);
  kit.board(frame({ x0: PRISON.x - 4, x1: PRISON.x + 4, z0: PRISON.z + YARD_D / 2 + 0.03, z1: PRISON.z + YARD_D / 2 + 1, front: 'n' }), 1, 0, 5.75, 0, 4.4, 0.7); // read from inside

  // Watchtower in the south-west corner.
  const t = PRISON_SPOTS.tower;
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(f, 0.2, 7.5, 0.2, t.x + a * 1.1, 0, v(t.z + b * 1.1), C(0x6b6b66), false);
  box(f, 2.8, 0.15, 2.8, t.x, 7.5, v(t.z), C(0x7a7a72), false);
  box(f, 2.8, 1.0, 0.08, t.x, 7.65, v(t.z - 1.36), C(0x9c9686), false);
  box(f, 0.08, 1.0, 2.8, t.x + 1.36, 7.65, v(t.z), C(0x9c9686), false);
  shape(f, new THREE.ConeGeometry(2.4, 1.2, 4).rotateY(Math.PI / 4), t.x, 9.4, v(t.z), C(0x5a4a3a));
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(f, 0.1, 1.3, 0.1, t.x + a * 1.3, 8.1, v(t.z + b * 1.3), C(0x6b6b66), false);
  kit.shape(f, new THREE.BoxGeometry(0.5, 0.3, 0.3), t.x + 0.8, 8.0, v(t.z - 0.8), C(0xfff6d8), 0, kit.bulbs); // searchlight

  // Barrack 6: a long block, barred windows, an open doorway into a hall of mats.
  const B = BARRACK;
  const bz = (B.z0 + B.z1) / 2;
  const PAINT = C(0xd8cfb6);
  const RED = C(0x7d2f22);
  box(f, B.w, 0.25, B.z1 - B.z0, 0, 0, v(bz), C(0x9a958a), false); // floor slab
  box(f, B.w, B.h, 0.3, 0, 0, v(B.z0 + 0.15), PAINT); // back wall
  for (const s of [-1, 1]) box(f, 0.3, B.h, B.z1 - B.z0, s * (B.w / 2 - 0.15), 0, v(bz), PAINT);
  const side = (B.w - DOOR_W) / 2;
  for (const s of [-1, 1]) box(f, side, B.h, 0.3, s * (DOOR_W / 2 + side / 2), 0, v(B.z1 - 0.15), PAINT);
  box(f, DOOR_W, B.h - 2.4, 0.3, 0, 2.4, v(B.z1 - 0.15), PAINT, false);
  box(f, B.w + 0.8, 0.3, B.z1 - B.z0 + 1.4, 0, B.h, v(bz + 0.4), C(0x8d8778)); // roof slab with a deep eave
  box(f, B.w, 0.9, 0.32, 0, 0, v(B.z1 - 0.15), RED, false); // red-oxide dado band outside
  for (let x = -B.w / 2 + 2; x < B.w / 2 - 1; x += 3) {
    if (Math.abs(x) < DOOR_W) continue;
    box(f, 1.2, 1.0, 0.34, x, 2.2, v(B.z1 - 0.15), C(0x2b2724), false); // window opening (dark)
    for (let i = -2; i <= 2; i++) box(f, 0.04, 1.0, 0.38, x + i * 0.24, 2.2, v(B.z1 - 0.15), IRON, false);
  }
  for (const s of [-1, 1]) box(f, 0.12, 2.4, 0.4, s * (DOOR_W / 2 - 0.06), 0, v(B.z1 - 0.15), IRON, false); // door frame
  kit.board(frame({ x0: PRISON.x - 2, x1: PRISON.x + 2, z0: PRISON.z + B.z1 - 1, z1: PRISON.z + B.z1 + 0.03, front: 's' }), 0, 0, 2.7, 0, 2.6, 0.6);
  // Inside: a dim hall, rows of jute mats with folded sheets and steel plates, a tube light.
  box(f, B.w - 0.6, 1.0, 0.02, 0, 0.25, v(B.z0 + 0.32), C(0x5f6e5a), false); // green dado inside
  for (let x = -B.w / 2 + 1.4; x < B.w / 2 - 1; x += 1.25) {
    for (const z of [B.z0 + 1.6, B.z1 - 2.1]) {
      box(f, 0.8, 0.02, 1.9, x, 0.25, v(z), C(0x9a7f4f), false);
      box(f, 0.6, 0.12, 0.3, x, 0.27, v(z - 0.75), C(0xe7e2d4), false); // folded sheet
      if ((x * 7) % 3 > 1.4) shape(f, new THREE.CylinderGeometry(0.13, 0.11, 0.02, 10), x + 0.25, 0.27, v(z + 0.6), C(0xc2c8cc));
    }
  }
  for (const x of [-7, 0, 7]) kit.shape(f, new THREE.BoxGeometry(1.2, 0.05, 0.06), x, B.h - 0.3, v(bz), C(0xf4fbff), 0, kit.bulbs);

  // The mess: a roof on posts along the east wall, a steel counter with big vessels, long tables.
  const mx = 14.2;
  for (const z of [-6, -1, 4]) for (const x of [11.5, 17]) box(f, 0.25, 3.6, 0.25, x, 0, v(z), C(0x6b6b66), false);
  box(f, 6.6, 0.15, 11.5, 14.3, 3.6, v(-1), C(0x7d776a));
  box(f, 0.6, 0.95, 8, mx + 0.9, 0, v(-1), C(0x9aa0a4)); // counter
  for (const [z, r, h] of [[-4, 0.35, 0.45], [-1.6, 0.42, 0.55], [1.4, 0.3, 0.4]] as const) shape(f, new THREE.CylinderGeometry(r, r * 0.9, h, 12), mx + 0.9, 0.95, v(z), C(0xbfc5c9)); // vessels
  for (const z of [-4, 1]) {
    box(f, 0.9, 0.75, 3.6, 12.2, 0, v(z), C(0x6b4a2e), false);
    for (const s of [-1, 1]) box(f, 0.3, 0.42, 3.6, 12.2 + s * 0.7, 0, v(z), C(0x5a3d26), false);
  }
  kit.board(frame({ x0: PRISON.x + mx - 1.5, x1: PRISON.x + mx + 1.5, z0: PRISON.z - 6.8, z1: PRISON.z - 6, front: 'w' }), 2, 0, 2.6, 0, 2.2, 0.55);

  // The neem in the middle with a stone platform round it.
  const tr = PRISON_SPOTS.tree;
  shape(f, new THREE.CylinderGeometry(2.0, 2.1, 0.45, 12), tr.x, 0, v(tr.z), C(0x9b968a));
  shape(f, new THREE.CylinderGeometry(0.3, 0.45, 4.2, 8), tr.x, 0.45, v(tr.z), C(0x4b3a2a));
  for (const [dx, dy, dz, r] of [[0, 5.2, 0, 2.6], [1.4, 4.6, 0.8, 1.8], [-1.3, 4.8, -0.9, 1.9], [0.4, 6.1, -0.5, 1.7]] as const) shape(f, new THREE.IcosahedronGeometry(r, 1), tr.x + dx, dy, v(tr.z + dz), C(0x3f6b2f));
  kit.solid(f, 4, 0.45, 4, tr.x, 0, v(tr.z));
  world.createCollider(RAPIER.ColliderDesc.cylinder(2.2, 0.4).setTranslation(PRISON.x + tr.x, 2.2, PRISON.z + tr.z));
  // A water tap with a cement trough, buckets.
  box(f, 2.4, 0.6, 0.7, -14, 0, v(-4), C(0x9b968a));
  for (const dz of [-0.6, 0.5]) shape(f, new THREE.CylinderGeometry(0.18, 0.14, 0.32, 10), -12.6, 0, v(-4 + dz), C(dz < 0 ? 0x2f6fb0 : 0xc0392b));
  // Floodlight poles at the corners (bulbs glow at night).
  for (const [x, z] of [[-17, -14], [17, -14], [17, 14]] as const) {
    box(f, 0.2, 9, 0.2, x, 0, v(z), C(0x5a5a55), false);
    kit.shape(f, new THREE.BoxGeometry(0.8, 0.4, 0.3), x * 0.97, 9, v(z * 0.97), C(0xfff6d8), 0, kit.bulbs);
  }
  const setNight = kit.build(scene, true);
  return { setNight };
}
