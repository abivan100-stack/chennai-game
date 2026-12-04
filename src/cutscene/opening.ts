import * as THREE from 'three';
import type { CharacterAsset, NpcModelId } from '../characters/catalog';
import type { PlayerController } from '../player/controller';
import type { FollowCamera } from '../player/camera';
import type { Ride } from '../player/ride';
import type { AutoRickshaw } from '../vehicles/auto';
import type { Sound } from '../audio/sound';
import { SIDEWALK_HEIGHT } from '../world/layout';
import { reachCCD } from '../characters/ik';
import { Actor } from './actor';
import type { CutScene, Director, Line, Point, Shot } from './director';

/**
 * The opening (new game only): dawn at the Kapaleeshwarar temple. Chithappa, too ill to drive,
 * waits on a granite bench by the gopuram, his old auto at the kerb; Dharmendran walks up, gets the keys and the story of
 * the auto; Kandasamy the moneylender turns up to set the terms; chithappa walks off into the
 * temple; Dharmendran climbs into the driver's seat, and the game starts with him in it.
 *
 * Everything is placed in the auto's own frame at its start spot ("stage" space: +z = the way
 * the auto faces, +x = its kerb side), so the scene still lines up if the start spot moves.
 */

/** People. */
const CHITHAPPA = { name: 'Chithappa', model: 'sfPattern' as NpcModelId, hair: 0x9a948c, height: 1.66 };
const KANDASAMY = { name: 'Kandasamy', model: 'sfStriped' as NpcModelId, height: 1.72 };
const HERO = 'Dharmendran';

/** What they say: Tanglish + English under it (at = seconds into the scene). */
const LINES: Line[] = [
  { at: 17.4, dur: 3.6, who: CHITHAPPA.name, line: 'Vaa da Dharma... unakkaga dhaan kaathirundhen.', en: 'Come, Dharma... I was waiting for you.' },
  { at: 21.2, dur: 3.0, who: HERO, line: 'Chithappa, enna aachu? Udambu sariyilla-ya?', en: "Chithappa, what's wrong? Aren't you well?" },
  { at: 25.4, dur: 3.6, who: CHITHAPPA.name, line: 'Mudiyala da. Indha kai ini handle-a pudikkaadhu.', en: "I can't any more. These hands won't hold the handlebar." },
  { at: 29.2, dur: 3.8, who: CHITHAPPA.name, line: 'Muppadhu varusham indha auto dhaan namma veettukku soru pottuchu.', en: 'For thirty years, this auto put food on our table.' },
  { at: 33.4, dur: 2.8, who: CHITHAPPA.name, line: 'Ini idhu unnodadhu.', en: "From today, it's yours." },
  { at: 39.0, dur: 3.0, who: HERO, line: 'Chithappa... naan paathukkaren. Sathiyama.', en: "Chithappa... I'll look after it. I promise." },
  { at: 42.4, dur: 3.4, who: CHITHAPPA.name, line: 'Onnu sollanum da... Kandasamy kitta konjam kadan irukku.', en: 'One more thing... I owe Kandasamy some money.' },
  { at: 46.0, dur: 1.5, who: HERO, line: 'Evlo?', en: 'How much?' },
  { at: 47.6, dur: 2.2, who: CHITHAPPA.name, line: 'Anju aayiram.', en: 'Five thousand.' },
  { at: 51.2, dur: 3.0, who: KANDASAMY.name, line: 'Aaha! Pudhu driver vandhaachaa?', en: "Well, well! So the new driver's here?" },
  { at: 54.6, dur: 3.4, who: KANDASAMY.name, line: 'Auto unga chithappavodadhu. Aana kadan ennodadhu.', en: "The auto is your uncle's. But the debt is mine." },
  { at: 58.4, dur: 4.0, who: KANDASAMY.name, line: 'Dhinamum ₹500. Moonu naal thavarina... auto en kitta.', en: '₹500 every day. Miss three days... and the auto is mine.' },
  { at: 62.8, dur: 2.4, who: KANDASAMY.name, line: 'Nalla ottu, thambi.', en: 'Drive well, boy.' },
  { at: 67.4, dur: 3.8, who: CHITHAPPA.name, line: 'Bayappadaadhe da. Kapaleeshwarar paathuppaar.', en: "Don't be afraid. Kapaleeshwarar will watch over you." },
];
const CAPTION = 'MYLAPORE, CHENNAI  ·  kaalai 6:42';
const TITLE = { main: 'AUTO ANNA', ta: 'ஆட்டோ அண்ணா', small: 'Hold on tight.' };
/** Flute phrases (semitones above Sa, beats): Sivaranjani-ish, wistful. */
const PHRASE_KEYS: [number, number][] = [[0, 1], [2, 1], [3, 2], [7, 1], [9, 1], [7, 3]];
const PHRASE_TEMPLE: [number, number][] = [[12, 2], [9, 1], [7, 1], [3, 2], [2, 1], [0, 4]];
const PHRASE_TITLE: [number, number][] = [[0, 1], [7, 1], [9, 1], [12, 3], [14, 1], [12, 4]];
/** Handover timing (s from Dharma starting to reach): hand in, keys change hands, hand back down. */
const HAND_IN = 0.9;
const HAND_SWAP = 1.25;
const HAND_HOLD = 1.9;
/** The granite bench chithappa sits on (stage space: centre x, how far behind the auto, size). */
const BENCH_X = 2.45;
const BENCH_Z = 1.5;
const BENCH_H = 0.45;
const BENCH_LEN = 1.7;
const BENCH_DEPTH = 0.45;
const HIPS_ABOVE_SEAT = 0.1; // Mixamo sitting clip: hip joint over the seat (as npc.ts)

export interface OpeningContext {
  scene: THREE.Scene;
  director: Director;
  player: PlayerController;
  ride: Ride;
  auto: AutoRickshaw;
  cam: FollowCamera;
  sound: Sound;
  npcs: Map<NpcModelId, CharacterAsset>;
  /** Called once at the end (skipped: the player held Space). */
  done: (skipped: boolean) => void;
}

export function openingScene(c: OpeningContext): CutScene {
  const { scene, player, auto, sound } = c;
  // Stage frame: the auto where it starts.
  const sx = auto.group.position.x;
  const sz = auto.group.position.z;
  const syaw = auto.heading;
  const cos = Math.cos(syaw);
  const sin = Math.sin(syaw);
  /** Stage -> world (a fresh vector). */
  const S = (x: number, y: number, z: number) => new THREE.Vector3(sx + x * cos + z * sin, y, sz - x * sin + z * cos);
  const yawS = (y: number) => y + syaw; // stage yaw -> world yaw
  const ground = SIDEWALK_HEIGHT;

  const chithappa = new Actor(scene, c.npcs.get(CHITHAPPA.model)!, { name: CHITHAPPA.name, seed: 'chithappa-velu', hair: CHITHAPPA.hair, height: CHITHAPPA.height, old: true });
  const kandasamy = new Actor(scene, c.npcs.get(KANDASAMY.model)!, { name: KANDASAMY.name, seed: 'kandasamy-kadan', height: KANDASAMY.height });
  const actors = [chithappa, kandasamy];

  // Places (stage space). The kerb is at x ~ 0.8; the east gopuram's face is at x ~ 2.95 and it
  // spans z 3 .. -11 (gateway at z -4), so the auto is parked right in front of the temple.
  const HERO_START = S(1.8, ground, -16);
  const HERO_MARK = S(1.3, ground, -BENCH_Z); // on the pavement between the bench and the auto
  const KAN_START = S(1.6, ground, 8.5);
  const KAN_MARK = S(1.55, ground, 0.1);
  const KAN_EXIT = S(1.8, ground, 24);
  const CHI_STAND = S(2.0, ground, -2.2);
  const CHI_GATE = S(2.2, ground, -4.0); // turn in at the gopuram
  const CHI_TEMPLE = S(9, ground, -4.0);
  const GOPURAM_TOP = S(9, 30, -4);

  // A granite bench against the gopuram, where chithappa waits (removed with the scene).
  const bench = new THREE.Group();
  const granite = new THREE.MeshStandardMaterial({ color: 0x8d877c, roughness: 0.85 });
  const slab = new THREE.Mesh(new THREE.BoxGeometry(BENCH_DEPTH, 0.09, BENCH_LEN), granite);
  slab.position.y = BENCH_H - 0.045;
  for (const z of [-BENCH_LEN / 2 + 0.2, BENCH_LEN / 2 - 0.2]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(BENCH_DEPTH * 0.8, BENCH_H - 0.09, 0.14), granite);
    leg.position.set(0, (BENCH_H - 0.09) / 2, z);
    bench.add(leg);
  }
  bench.add(slab);
  bench.traverse((o) => (o.castShadow = o.receiveShadow = true));
  bench.position.copy(S(BENCH_X, ground, -BENCH_Z));
  bench.rotation.y = syaw;
  scene.add(bench);

  // Who's where at the start.
  chithappa.sit(scene, S(BENCH_X - 0.05, ground + BENCH_H + HIPS_ABOVE_SEAT, -BENCH_Z), yawS(-Math.PI / 2), 'sit_idle'); // facing the street and his auto
  kandasamy.place(KAN_START, yawS(Math.PI));
  kandasamy.root.visible = false;
  player.placeAt(HERO_START, yawS(0));
  player.faceYaw = null;

  // The keys: a ring, two keys and a red thread tassel. Follows whoever holds it.
  const keys = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xc9c2b0, metalness: 0.9, roughness: 0.35 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.0025, 6, 14), metal);
  const key1 = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.045, 0.002), metal);
  key1.position.set(0.004, -0.032, 0);
  const key2 = key1.clone();
  key2.position.set(-0.006, -0.03, 0.002);
  key2.rotation.z = 0.35;
  const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.007, 0.04, 6), new THREE.MeshStandardMaterial({ color: 0xb3121c, roughness: 0.9 }));
  tassel.position.set(-0.012, -0.03, 0);
  keys.add(ring, key1, key2, tassel);
  scene.add(keys);
  const heroArm = ['RightArm', 'RightForeArm', 'RightHand'].map((n) => player.model.getObjectByName(n)!) as [THREE.Object3D, THREE.Object3D, THREE.Object3D];
  let holder: THREE.Object3D | null = chithappa.hand;
  let handoverAt = -1; // scene time Dharma reaches for them
  /** Where the two hands meet: between the bench and Dharma, at chest height. */
  const MEET = S((BENCH_X - BENCH_DEPTH / 2 + 1.3) / 2 + 0.05, ground + 1.18, -BENCH_Z + 0.08);

  // Points the camera tracks.
  const v = () => new THREE.Vector3();
  const headOf = (a: Actor | 'hero') => () => (a === 'hero' ? player.model.getObjectByName('Head')!.getWorldPosition(v()) : a.root.getObjectByName('Head')!.getWorldPosition(v()));
  const heroHead = headOf('hero');
  const chiHead = headOf(chithappa);
  const kanHead = headOf(kandasamy);
  const keysAt: Point = () => keys.getWorldPosition(v());
  const mid = (a: () => THREE.Vector3, b: () => THREE.Vector3, up = 0) => () => a().lerp(b(), 0.5).add(new THREE.Vector3(0, up, 0));
  /** Offset from a moving point, in stage axes. */
  const off = (p: () => THREE.Vector3, x: number, y: number, z: number) => () => p().add(new THREE.Vector3(x * cos + z * sin, y, -x * sin + z * cos));

  const shot = (at: number, dur: number, from: Shot['from'], to: Shot['to'], extra: Partial<Shot> = {}): Shot => ({ at, dur, from, to, ...extra });
  const shots: Shot[] = [
    // 1. Dawn. Look up the gopuram, tilt down to the street and the old auto at the kerb.
    shot(0, 9.5, { pos: S(-6.2, 1.3, 15), look: GOPURAM_TOP, fov: 50 }, { pos: S(-4.6, 1.6, 9.5), look: S(0.4, 1.2, -0.6), fov: 38 }, { sway: 0.6 }),
    // 2. Dharmendran walks up the pavement past the gopuram; following behind him, chithappa and the auto come into view.
    shot(9.5, 7, { pos: off(heroHead, 0.3, 0.15, -2.2), look: off(heroHead, -0.35, -0.3, 6), fov: 42 }, { pos: off(heroHead, 0.35, 0.1, -1.8), look: off(heroHead, 0.1, -0.35, 4), fov: 38 }, { ease: 'linear', sway: 1.4 }),
    // 3. Profile two-shot down the pavement: chithappa on the bench, Dharma arriving.
    shot(16.5, 8, { pos: S(1.95, 1.5, 1.6), look: mid(chiHead, heroHead, -0.15), fov: 36 }, { pos: S(1.95, 1.45, 1.1), look: mid(chiHead, heroHead, -0.15), fov: 33 }),
    // 4. Over Dharma's shoulder onto chithappa, the carved gopuram behind him.
    shot(24.5, 8.8, { pos: off(heroHead, -0.6, 0.02, 0.45), look: chiHead, fov: 30 }, { pos: off(heroHead, -0.5, 0.0, 0.38), look: chiHead, fov: 27 }, { focus: chiHead, focusRange: 1.2 }),
    // 5. Reverse from beside chithappa: Dharma's face, the street behind him.
    shot(33.3, 3.2, { pos: S(2.45, 1.4, -0.65), look: heroHead, fov: 30 }, { pos: S(2.4, 1.38, -0.75), look: heroHead, fov: 28 }, { focus: heroHead, focusRange: 1.0 }),
    // 6. The keys, hand to hand: side on, both arms in frame.
    shot(36.5, 5.5, { pos: S(1.8, 1.45, -0.05), look: MEET, fov: 38 }, { pos: S(1.78, 1.42, -0.25), look: MEET, fov: 32 }, { focus: keysAt, focusRange: 0.8, sway: 0.5 }),
    // 7. Two-shot from the gateway side: the kadan; the auto and the street behind them.
    shot(42, 8, { pos: S(1.9, 1.5, -4.6), look: mid(chiHead, heroHead, -0.15), fov: 34 }, { pos: S(1.85, 1.5, -4.1), look: mid(chiHead, heroHead, -0.15), fov: 31 }),
    // 8. Low, from behind them: Kandasamy strolls in down the pavement.
    shot(50, 8, { pos: S(2.0, 0.65, -3.3), look: kanHead, fov: 40 }, { pos: S(1.95, 0.7, -2.9), look: kanHead, fov: 34 }, { focus: kanHead, focusRange: 3 }),
    // 9. Kandasamy close, from where Dharma stands.
    shot(58, 7, { pos: off(heroHead, 0.15, -0.08, 0.35), look: kanHead, fov: 30 }, { pos: off(heroHead, 0.12, -0.1, 0.5), look: kanHead, fov: 27 }, { focus: kanHead, focusRange: 1.2 }),
    // 10. From across the road: chithappa walks slowly into the gopuram; the camera lifts to the tower.
    shot(65, 12, { pos: S(-2.3, 1.5, -6.8), look: mid(chiHead, heroHead, 0), fov: 34 }, { pos: S(-2.1, 1.35, -6.4), look: S(2.6, 2.6, -4.4), fov: 40 }, { ease: 'inOut', sway: 0.8 }),
    // 11. Dharma alone. He turns to the auto.
    shot(77, 6.5, { pos: off(heroHead, 0.15, -0.05, -1.5), look: heroHead, fov: 30 }, { pos: off(heroHead, 0.1, -0.05, -1.1), look: heroHead, fov: 26 }, { focus: heroHead, focusRange: 0.9 }),
    // 12. He climbs in; the camera rises over the street as the title comes up.
    shot(83.5, 13, { pos: S(-1.6, 0.8, 4.2), look: S(0.2, 1.1, 0), fov: 40 }, { pos: S(-3.5, 4.5, 8.5), look: S(0, 1.0, -1), fov: 46 }, { sway: 0.5 }),
  ];

  const talk = (a: Actor, seconds: number) => {
    a.play(a === chithappa && chithappaSitting ? 'sit_talk' : 'talk', { fade: 0.4 });
    window.setTimeout(() => a.play(a === chithappa && chithappaSitting ? 'sit_idle' : 'idle', { fade: 0.6 }), seconds * 1000);
  };
  const heroSays = (at: number, seconds: number, toward: () => THREE.Vector3) => ({ at, run: () => player.talk(yawTo(toward()), seconds) });
  const yawTo = (p: THREE.Vector3) => Math.atan2(p.x - player.position.x, p.z - player.position.z);
  let chithappaSitting = true;
  let lookAt: (() => THREE.Vector3) | null = null; // where the hero's head turns

  const cues: CutScene['cues'] = [
    { at: 0, run: () => sound.score(true) },
    { at: 0.6, run: () => sound.crow(0.8) },
    { at: 1.5, run: () => c.director.caption(CAPTION) },
    { at: 2.4, run: () => sound.templeBell(0.9) },
    { at: 4.2, run: () => sound.crow(0.6) },
    { at: 6.0, run: () => sound.templeBell(0.7) },
    { at: 7.2, run: () => c.director.caption(null) },
    { at: 8.0, run: () => chithappa.play('sit_cough', { once: true, then: 'sit_idle', fade: 0.5 }) },
    { at: 9.5, run: () => player.walkTo(HERO_MARK) },
    { at: 15.0, run: () => (lookAt = chiHead) },
    { at: 16.6, run: () => (player.faceYaw = yawTo(chiHead())) },
    { at: 17.4, run: () => talk(chithappa, 3.4) },
    heroSays(21.2, 2.8, chiHead),
    { at: 24.6, run: () => chithappa.play('sit_cough', { once: true, then: 'sit_talk', fade: 0.4 }) },
    { at: 29.2, run: () => talk(chithappa, 3.6) },
    { at: 33.4, run: () => talk(chithappa, 2.6) },
    // The handover: chithappa holds the keys out, Dharma takes them.
    { at: 34.4, run: () => chithappa.reachTo(MEET) }, // keys held out towards him
    { at: 36.6, run: () => (handoverAt = 36.6) },
    { at: 37.4, run: () => sound.flute(PHRASE_KEYS, 0.62, 0.9) },
    heroSays(39.0, 2.8, chiHead),
    { at: 42.4, run: () => talk(chithappa, 3.2) },
    heroSays(46.0, 1.4, chiHead),
    { at: 47.6, run: () => talk(chithappa, 2.0) },
    // Kandasamy.
    { at: 44.5, run: () => { kandasamy.root.visible = true; kandasamy.walkTo(KAN_MARK); } },
    { at: 50.2, run: () => (lookAt = kanHead) },
    { at: 50.4, run: () => (player.faceYaw = yawTo(kandasamy.position)) },
    { at: 51.0, run: () => kandasamy.lookAt(player.position) },
    { at: 51.2, run: () => talk(kandasamy, 2.8) },
    { at: 54.6, run: () => talk(kandasamy, 3.2) },
    { at: 58.4, run: () => kandasamy.play('point', { once: true, then: 'idle' }) },
    { at: 62.8, run: () => kandasamy.play('idle') },
    { at: 63.6, run: () => sound.door() }, // a slap on the auto's roof
    { at: 64.6, run: () => kandasamy.walkTo(KAN_EXIT) },
    // Chithappa gets down (off camera, on the cut) and walks into the temple.
    { at: 65.0, run: () => { chithappaSitting = false; chithappa.standAt(scene, CHI_STAND, yawS(Math.PI / 2)); kandasamy.root.visible = false; } },
    { at: 65.2, run: () => { lookAt = chiHead; chithappa.lookAt(player.position); } },
    { at: 65.3, run: () => (player.faceYaw = yawTo(CHI_STAND)) },
    { at: 67.4, run: () => talk(chithappa, 3.4) },
    { at: 68.2, run: () => sound.flute(PHRASE_TEMPLE, 0.75, 0.9) },
    { at: 71.0, run: () => chithappa.walkTo(CHI_GATE) },
    { at: 71.6, run: () => sound.templeBell(0.8) },
    { at: 74.5, run: () => sound.templeBell(1) },
    { at: 75.0, run: () => chithappa.walkTo(CHI_TEMPLE) },
    // Alone.
    { at: 77.0, run: () => { lookAt = null; player.idleClip = 'sad'; } },
    { at: 79.5, run: () => sound.crow(0.5) },
    { at: 81.0, run: () => { player.idleClip = 'idle'; player.faceYaw = yawTo(auto.group.position); } },
    { at: 83.5, run: () => { player.faceYaw = null; chithappa.root.visible = false; c.ride.enter(); } },
    { at: 88.8, run: () => { c.director.showTitle(TITLE.main, TITLE.ta, TITLE.small); sound.flute(PHRASE_TITLE, 0.55, 1); } },
    { at: 94.0, run: () => c.director.showTitle(null) },
  ];

  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tick = (dt: number, t: number) => {
    for (const a of actors) a.update(dt);
    // Hero's head: the follow camera's yaw steers it (controller.lookAround); point it at whoever matters.
    if (lookAt) c.cam.yaw = yawTo(lookAt()) + Math.PI;
    else c.cam.yaw = player.mesh.rotation.y; // straight ahead
    // The handover: both right hands meet at chest height between them (IK over the idle poses),
    // the keys change hands, Dharma's hand comes back down holding them.
    if (handoverAt >= 0) {
      const k = t - handoverAt;
      const w = THREE.MathUtils.smoothstep(k, 0, HAND_IN) * (1 - THREE.MathUtils.smoothstep(k, HAND_HOLD, HAND_HOLD + HAND_IN));
      if (w > 0.001) {
        player.model.updateMatrixWorld(true);
        const from = heroArm[2].getWorldPosition(tmpA);
        reachCCD(heroArm[0], heroArm[1], heroArm[2], tmpB.copy(from).lerp(MEET, w), 3);
      }
      if (holder === chithappa.hand && k >= HAND_SWAP) {
        holder = heroArm[2];
        chithappa.reachTo(null);
      }
    }
    if (holder) {
      holder.getWorldPosition(keys.position);
      keys.position.y -= 0.03;
      keys.rotation.y = player.mesh.rotation.y;
    }
    if (holder !== chithappa.hand && t > 43) keys.visible = false; // in his pocket
  };

  const finish = (skipped: boolean) => {
    for (const a of actors) a.dispose();
    keys.removeFromParent();
    bench.removeFromParent();
    player.idleClip = 'idle';
    player.faceYaw = null;
    player.walkTo(null);
    sound.score(false);
    c.cam.yaw = auto.heading + Math.PI; // the game camera starts behind the auto
    c.cam.pitch = 0.22;
    if (skipped && c.ride.phase === 'onFoot') player.placeAt(HERO_MARK, yawTo(auto.group.position));
    c.done(skipped);
  };

  return { length: 97, shots, lines: LINES, cues, tick, fadeIn: 3.5, end: finish };
}
