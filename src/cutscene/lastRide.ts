import * as THREE from 'three';
import type { CharacterAsset, NpcModelId } from '../characters/catalog';
import type { Input } from '../core/input';
import type { Sound } from '../audio/sound';
import type { PlayerController } from '../player/controller';
import type { FollowCamera } from '../player/camera';
import type { Ride } from '../player/ride';
import type { AutoRickshaw } from '../vehicles/auto';
import { lorryModel } from '../vehicles/heavy';
import { FOREST_SPOTS } from '../world/layout';
import { Actor } from './actor';
import type { CutScene, Director, Line, Point, Shot } from './director';

/**
 * Chapter 1's end: the last kadan ride (missions/storyMissions.ts LAST_RIDE). Late at night a
 * lorry pulls out of the Guindy Industrial Estate, jumps the signal and hits the auto at the
 * junction where Perungudi Main Road runs into the scrub forest (world/forest.ts): no lamps, no
 * houses, nobody. Murugesan, on his way home past the forest with his daughter's birthday cake,
 * dies. Dharmendran carries him down the dirt track to the clearing and buries him (hold E to
 * dig). At dawn Kandasamy's message comes: the kadan is paid off.
 *
 * Stages: idle -> crash (cutscene) -> body (gameplay: he lies on the road) -> carry (short
 * cutscene) -> dig (gameplay) -> ending (cutscene) -> done.
 */

const RESUME_HEADING = new THREE.Vector3(-1, 0, 0); // saves from before the heading was stored: the designed westward approach
/** Where the passenger lies after the crash: on the cross road beside the junction J, for an auto heading f. */
function victimSpot(J: THREE.Vector3, f: THREE.Vector3) {
  const r = new THREE.Vector3(f.z, 0, -f.x); // the auto's right
  return J.clone().addScaledVector(r, -3.4).addScaledVector(f, -1.2);
}

// --- Crash
/** Seconds into the ride before a junction can be the one. */
export const CRASH_AFTER = 22;
/** The crash starts when the auto is this far (m) from the forest junction, heading into it. */
const TRIGGER: [number, number] = [6, 24];
/** The scene drives the auto into the junction at least this fast (m/s), whatever it was doing. */
const MIN_SPEED = 9;
/** Dev crash: metres of run-up to the junction. */
const DEBUG_RUN_UP = 45;
const LORRY_SPEED = 17; // m/s, nothing in the way at this hour
const AUTO_HALF_W = 0.65;
const LORRY_FRONT = 3.8; // lorry origin -> front bumper
const SLOW_MO = 0.22;
/** After the crash the roads within this many metres of the junction stay empty until he's buried. */
const TRAFFIC_QUIET = 60;
const THROW = 11; // m/s sideways the hit sends the auto
// --- Burial
const DIG_SECONDS = 14; // of holding E
const DIG_CLIP = 4.8;
const CARRY_RADIUS = 2.6; // m from the body (on foot) to pick him up
const VICTIM = 'Murugesan';
const HERO = 'Dharmendran';
const DAWN = 6.25; // h: the ending's light (enough to see under the trees)

const MISSION = {
  body: '🌑 Yaarum vara koodaadhu. Kaattukkulla, andha mann paadhai... (Carry him into the forest.)',
  carry: 'E - Carry him into the trees',
  dig: (p: number) => `Hold E - Dig (${Math.round(p * 100)}%)`,
  digMission: '🌑 Dig. Before the sun comes up.',
};

const CRASH_LINES = (T: number): Line[] => [
  { at: 0.1, dur: Math.max(1, T - 0.7), who: VICTIM, line: 'Thambi, indha cake paaru... avalukku muthal birthday cake naan vaangi—', en: "Look at this cake... it's the first birthday cake I've ever bought her—" },
  { at: T - 0.55, dur: 0.6, who: HERO, line: 'AIYO!', en: 'NO!' },
];
const AFTER_LINES = (T: number): Line[] => [
  { at: T + 7.0, dur: 2.4, who: HERO, line: '...Anna? ANNA!', en: '...Anna? ANNA!' },
  { at: T + 11.2, dur: 3.2, who: HERO, line: 'Anna, ezhundhirunga... please, ezhundhirunga!', en: 'Anna, get up... please, get up!' },
  { at: T + 15.0, dur: 2.2, who: HERO, line: '...Moochu illa.', en: "...He isn't breathing." },
  { at: T + 18.6, dur: 3.0, who: HERO, line: 'Lorry poyiduchu... yaarume illa.', en: "The lorry's gone... there's no one here." },
  { at: T + 22.0, dur: 4.2, who: HERO, line: 'Police vandha naan dhaan maattuven. Auto, kadan, chithappa... ellaam mudinjidum.', en: "If the police come, it's me they'll take. The auto, the kadan, chithappa... it'll all be over." },
  { at: T + 26.8, dur: 3.0, who: HERO, line: 'Yaarukkum... theriya koodaadhu.', en: 'No one... can ever know.' },
];
const CARRY_LINES: Line[] = [{ at: 2.4, dur: 3.0, who: HERO, line: '...Mannichidunga anna.', en: '...Forgive me, anna.' }];
const END_LINES: Line[] = [
  { at: 3.8, dur: 4.2, who: HERO, line: 'Anna... unga ponnu, cake-ku kaathirukkaa.', en: 'Anna... your daughter is waiting for her cake.' },
  { at: 9.6, dur: 3.4, who: HERO, line: 'Mannichidunga. Naan enna panradhunu theriyala.', en: "Forgive me. I didn't know what to do." },
  { at: 13.4, dur: 3.2, who: HERO, line: 'Yaarukkum theriyaadhu. Naan mattum dhaan... eppovum.', en: 'No one will ever know. Only me... always.' },
  { at: 17.0, dur: 6.2, who: 'Kandasamy (message)', line: 'Thambi, kadaisi sawaari mudinjadhaa? Kadan full-aa mudinjiduchu. Nalla paiyan nee. RC book naalaiku vaangikko.', en: "Last ride done? The kadan is fully paid. You're a good boy. Collect the RC book tomorrow." },
];
const END_TITLE = { ta: 'அந்த இரவு... யாருக்கும் தெரியாது.', small: 'That night... no one will ever know.' };
/** Flute phrases (semitones above Sa, beats): low and slow. */
const PHRASE_GRIEF: [number, number][] = [[0, 2], [-2, 1], [-4, 1], [-5, 3], [-4, 1], [-7, 4]];
const PHRASE_DAWN: [number, number][] = [[3, 2], [2, 1], [0, 1], [-2, 2], [0, 4]];

export interface LastRideContext {
  scene: THREE.Scene;
  director: Director;
  player: PlayerController;
  ride: Ride;
  auto: AutoRickshaw;
  cam: FollowCamera;
  sound: Sound;
  npcs: Map<NpcModelId, CharacterAsset>;
  /** The passenger the jobs system seated (its model) and a way to remove him quietly. */
  passenger: () => NpcModelId | null;
  dropPassenger: () => void;
  /** Keep pedestrians out of a circle (null clears it). */
  quiet: (at: { x: number; z: number; r: number } | null) => void;
  /** Empty the roads in a circle (vehicles leave even in view: call it under black; null clears it). */
  hushTraffic: (at: { x: number; z: number; r: number } | null) => void;
  /** Dent the auto badly. */
  damageAuto: () => void;
  /** Jump the game clock forward to the next time it is `hours` o'clock. */
  skipTo: (hours: number) => void;
  /** The crash is past (for the save): the body is in the auto. dir = the auto's heading into the junction (saved, for resume). */
  crashed: (dir: number) => void;
  /** All done: the kadan is settled. */
  finished: () => void;
}

type Stage = 'idle' | 'crash' | 'body' | 'carry' | 'dig' | 'ending' | 'done';
const v3 = () => new THREE.Vector3();

export class LastRide {
  stage: Stage = 'idle';
  private readonly c: LastRideContext;
  private victim: Actor | null = null;
  private cake: THREE.Group | null = null;
  private mound: THREE.Mesh | null = null;
  private dug = 0;
  /** The grave (the clearing at the end of the forest track) and the junction where it happens. */
  readonly grave: THREE.Vector3;
  private readonly junction: THREE.Vector3;
  private readonly fwd = new THREE.Vector3();
  /** The way the auto was heading into the junction (where the body lies depends on it). */
  private readonly crashDir = new THREE.Vector3();
  /** Where the dirt track meets the road. */
  private readonly trackEnd: THREE.Vector3;
  private readonly bodyBeside: THREE.Vector3;
  private readonly digAt: THREE.Vector3;
  /** Traffic keeps clear of this spot (the crash site while it plays). */
  blockAt: { x: number; z: number } | null = null;

  constructor(c: LastRideContext) {
    this.c = c;
    const spots = FOREST_SPOTS();
    this.grave = new THREE.Vector3(spots.clearing.x, 0.06, spots.clearing.z);
    this.junction = new THREE.Vector3(spots.junction.x, 0, spots.junction.z);
    this.trackEnd = new THREE.Vector3(spots.track.x, 0, spots.track.z);
    this.bodyBeside = this.grave.clone().add(new THREE.Vector3(0.2, 0, 1.5));
    this.digAt = this.grave.clone().add(new THREE.Vector3(1.15, 0, 0.1));
  }

  get active() {
    return this.stage !== 'idle' && this.stage !== 'done';
  }

  /** HUD mission line (null = not ours). */
  get mission(): string | null {
    if (this.stage === 'body') return MISSION.body;
    if (this.stage === 'dig') return MISSION.digMission;
    return null;
  }

  /** Map marker (null = none). */
  get target(): { x: number; z: number; kind: 'drop' } | null {
    if (this.stage === 'body' && this.victim) return { x: this.victim.position.x, z: this.victim.position.z, kind: 'drop' };
    if (this.stage === 'dig') return { x: this.grave.x, z: this.grave.z, kind: 'drop' };
    return null;
  }

  /** Context prompt (null = none). */
  prompt(onFoot: boolean): string | null {
    if (this.stage === 'body' && onFoot && this.byBody()) return MISSION.carry;
    if (this.stage === 'dig' && onFoot) return MISSION.dig(this.dug / DIG_SECONDS);
    return null;
  }

  private byBody() {
    const p = this.c.player.position;
    const v = this.victim?.position;
    return !!v && Math.hypot(p.x - v.x, p.z - v.z) < CARRY_RADIUS;
  }

  /**
   * While the last ride is on: is the auto heading into the forest junction, TRIGGER metres out?
   * Then the crash starts (the scene takes the wheel). Returns true if it did.
   */
  tryCrash(rideSeconds: number) {
    if (this.stage !== 'idle' || rideSeconds < CRASH_AFTER || !this.c.ride.driving) return false;
    const a = this.c.auto;
    const h = a.heading;
    const f = this.fwd.set(Math.sin(h), 0, Math.cos(h)); // reused: runs every frame of the last ride
    const p = a.group.position;
    const J = this.junction;
    const along = (J.x - p.x) * f.x + (J.z - p.z) * f.z;
    const lat = Math.abs((J.x - p.x) * f.z - (J.z - p.z) * f.x);
    if (lat > 4.5 || along < TRIGGER[0] || along > TRIGGER[1] || a.speed < 1.5) return false;
    const v = Math.max(MIN_SPEED, a.speed);
    this.crash(J.clone(), f.clone(), v, along / v);
    return true;
  }

  /** Dev: put the auto on Perungudi Main Road heading west into the forest junction and crash (window.game.lastRide). */
  debugCrash() {
    const J = this.junction;
    // Far enough out that the approach shot holds his last words about the cake.
    this.c.auto.placeAt(new THREE.Vector3(J.x + DEBUG_RUN_UP, 0, J.z - 2.5), -Math.PI / 2);
    this.crash(J.clone(), new THREE.Vector3(-1, 0, 0), MIN_SPEED, DEBUG_RUN_UP / MIN_SPEED);
  }

  /** After a reload mid-way: he lies where he fell, at the edge of the junction. */
  /** dir: the saved heading into the junction (older saves: none, the designed westward approach). */
  resume(dir: number | null = null) {
    this.c.hushTraffic({ x: this.junction.x, z: this.junction.z, r: TRAFFIC_QUIET });
    this.victim = this.makeVictim(this.c.passenger() ?? 'sfStriped');
    const f = dir === null ? RESUME_HEADING : new THREE.Vector3(Math.sin(dir), 0, Math.cos(dir));
    this.lieDown(this.victim, victimSpot(this.junction, f), 0.4); // where the crash scene left him
    this.stage = 'body';
  }

  /** Once per frame. E for the prompts, digging, the body's pose. */
  update(dt: number, input: Input, onFootFree: boolean) {
    if (this.stage === 'body' || this.stage === 'dig') this.victim?.update(dt);
    if (this.stage === 'body' && onFootFree && this.byBody() && input.wasPressed('KeyE')) this.carry();
    if (this.stage === 'dig') {
      const p = this.c.player;
      const near = Math.hypot(p.position.x - this.digAt.x, p.position.z - this.digAt.z) < 2.2;
      if (onFootFree && near && input.isDown('KeyE')) {
        p.faceYaw = Math.atan2(this.grave.x - p.position.x, this.grave.z - p.position.z);
        if (!p.acting) p.forceAction('dig', DIG_CLIP);
        this.dug = Math.min(DIG_SECONDS, this.dug + dt);
        this.showDig();
        if (this.dug >= DIG_SECONDS) this.ending();
      }
    }
  }

  // ------------------------------------------------------------------------------------------
  // The crash
  // ------------------------------------------------------------------------------------------

  private crash(J: THREE.Vector3, f: THREE.Vector3, v: number, T: number) {
    this.crashDir.copy(f);
    const { scene, director, auto, sound, player, ride } = this.c;
    this.stage = 'crash';
    this.blockAt = { x: J.x, z: J.z };
    this.c.quiet({ x: J.x, z: J.z, r: 30 });
    const r = new THREE.Vector3(f.z, 0, -f.x); // the auto's right
    const P = auto.group.position.clone().addScaledVector(f, v * T).setY(0); // where it will be at impact
    // The lorry comes from the auto's right and hits its side.
    const lorry = new THREE.Group();
    const model = lorryModel(lorry, 0x1e5aa8);
    for (const m of model.lights) {
      m.emissiveIntensity = 3; // headlights blazing (tail lights stay red)
    }
    lorry.rotation.y = Math.atan2(-r.x, -r.z);
    scene.add(lorry);
    const lorryAt = (t: number) => {
      // Before impact: running in; after: braking hard to a stop.
      const d = t <= T ? LORRY_SPEED * (T - t) : -Math.min(LORRY_SPEED * 0.6, LORRY_SPEED * 0.6 * (1 - Math.exp(-(t - T) * 3)));
      return P.clone().addScaledVector(r, AUTO_HALF_W + LORRY_FRONT + d);
    };
    lorry.position.copy(lorryAt(0));
    // Where everything lies afterwards (on the cross road, clear of the buildings).
    const A = J.clone().addScaledVector(r, -7).addScaledVector(f, 1.5);
    const aYaw = Math.atan2(f.x, f.z) + 1.15;
    const V = victimSpot(J, f);
    const H = A.clone().addScaledVector(r, 1.6).addScaledVector(f, -0.6);
    const K = V.clone().addScaledVector(r, 0.85);
    const at = (p: THREE.Vector3, dx: number, y: number, dz: number) => p.clone().addScaledVector(r, dx).addScaledVector(f, dz).setY(y);
    const local = (x: number, y: number, z: number) => () => auto.group.localToWorld(v3().set(x, y, z));
    const heroHead = () => player.model.getObjectByName('Head')!.getWorldPosition(v3());
    const victimHead = () => (this.victim ? this.victim.root.getObjectByName('Head')!.getWorldPosition(v3()) : V.clone());

    let hit = false;
    let staged = false;
    const shots: Shot[] = [
      // Behind the auto as it rolls up to the junction, the passenger chatting.
      { at: 0, dur: Math.max(0.5, T - 0.75), from: { pos: local(-1.5, 1.9, -4.6), look: local(0, 1.1, 7) }, to: { pos: local(-1.4, 1.8, -4.2), look: local(0, 1.1, 8) }, ease: 'linear', sway: 0.7 },
      // Headlights from the right: the lorry isn't stopping.
      { at: T - 0.75, dur: 0.75, from: { pos: local(0.45, 1.45, 0.15), look: () => lorry.position.clone().setY(1.6), fov: 44 }, to: { pos: local(0.45, 1.45, 0.15), look: () => lorry.position.clone().setY(1.6), fov: 34 }, sway: 1.8 },
      // The hit, slowed down, from the corner of the junction.
      { at: T, dur: 1.2, from: { pos: at(J, 7.5, 2.4, 8.5), look: P.clone().setY(0.9), fov: 46 }, to: { pos: at(J, 7.2, 2.2, 8.0), look: P.clone().addScaledVector(r, -2).setY(0.9), fov: 44 }, sway: 3 },
      // Black, then the street afterwards, from the ground.
      { at: T + 4.5, dur: 6, from: { pos: at(J, -0.5, 0.35, -6.5), look: at(J, -4.5, 0.6, 0) }, to: { pos: at(J, -0.8, 0.4, -5.5), look: at(J, -4.5, 0.7, 0) }, sway: 0.5, focus: () => V.clone().setY(0.3), focusRange: 3 },
      // He gets up and stumbles over.
      { at: T + 10.5, dur: 7, from: { pos: at(J, 0.6, 1.3, -2.8), look: () => heroHead().lerp(victimHead(), 0.5) }, to: { pos: at(J, 0.3, 1.1, -2.4), look: () => heroHead().lerp(victimHead(), 0.5) }, focus: heroHead, focusRange: 1.6 },
      // High and wide: an empty junction, one man kneeling.
      { at: T + 17.5, dur: 4.5, from: { pos: at(J, 9, 9, -9), look: at(J, -3, 0, 0) }, to: { pos: at(J, 9.5, 10, -9.5), look: at(J, -3, 0, 0) }, sway: 0.3 },
      // Close on his face as he decides.
      { at: T + 22, dur: 8.5, from: { pos: () => heroHead().addScaledVector(r, -0.9).addScaledVector(f, -0.6), look: heroHead, fov: 30 }, to: { pos: () => heroHead().addScaledVector(r, -0.75).addScaledVector(f, -0.5), look: heroHead, fov: 26 }, focus: heroHead, focusRange: 0.8 },
    ];

    const cues: CutScene['cues'] = [
      { at: 0, run: () => this.c.quiet({ x: J.x, z: J.z, r: 30 }) },
      { at: Math.max(0, T - 1.0), run: () => sound.truckHorn(1.2) },
      { at: Math.max(0, T - 0.15), run: () => (director.timeScale = SLOW_MO) },
      {
        at: T, run: () => {
          hit = true;
          sound.crash();
          // Shoved sideways and spun.
          const b = auto.body;
          const vel = new THREE.Vector3().addScaledVector(r, -THROW).addScaledVector(f, v * 0.35);
          b.setLinvel({ x: vel.x, y: 1.5, z: vel.z }, true);
          b.setAngvel({ x: f.x * 2.5, y: 5, z: f.z * 2.5 }, true);
        },
      },
      { at: T + 0.75, run: () => { director.timeScale = 1; director.fadeTo(1, 0.12); sound.ringing(8); } },
      {
        at: T + 1.4, run: () => {
          // Under black: the aftermath. Nobody comes by.
          staged = true;
          this.c.hushTraffic({ x: J.x, z: J.z, r: TRAFFIC_QUIET });
          lorry.removeFromParent();
          this.c.dropPassenger();
          ride.forceOut();
          auto.placeAt(A, aYaw);
          this.c.damageAuto();
          this.victim = this.makeVictim(this.c.passenger() ?? 'sfStriped');
          this.lieDown(this.victim, V, Math.atan2(r.x, r.z) + 0.4);
          this.cake = cakeBox();
          this.cake.position.copy(at(V, -0.9, 0.06, 0.9));
          this.cake.rotation.set(0.25, 0.7, 0.4);
          scene.add(this.cake);
          player.placeAt(H, Math.atan2(V.x - H.x, V.z - H.z));
          player.forceAction('hit_react', 1.2);
          this.blockAt = { x: J.x, z: J.z };
        },
      },
      { at: T + 4.5, run: () => { director.fadeTo(0, 3); sound.score(true); } },
      { at: T + 6.2, run: () => sound.dogBark(0.6) },
      { at: T + 8.0, run: () => player.walkTo(K) },
      { at: T + 10.8, run: () => { player.walkTo(null); player.faceYaw = Math.atan2(V.x - K.x, V.z - K.z); player.idleClip = 'kneel_idle'; player.forceAction('kneel', 1.4); } },
      { at: T + 16.0, run: () => sound.flute(PHRASE_GRIEF, 0.9, 0.8) },
      { at: T + 18.0, run: () => sound.dogBark(0.4) },
      { at: T + 21.0, run: () => (player.idleClip = 'sad') },
      // He looks past the junction to the dark track into the trees.
      { at: T + 28.4, run: () => { player.idleClip = 'idle'; player.faceYaw = Math.atan2(this.grave.x - K.x, this.grave.z - K.z); } },
    ];

    const tick = (dt: number, t: number) => {
      if (!staged) lorry.position.copy(lorryAt(t));
      // Rolling up to the junction at the speed it was doing (no one is steering now).
      if (!hit) {
        const lv = auto.body.linvel();
        auto.body.setLinvel({ x: f.x * v, y: lv.y, z: f.z * v }, true);
      }
      this.victim?.update(dt);
    };

    director.play({
      length: T + 30.6,
      shots,
      lines: [...CRASH_LINES(T), ...AFTER_LINES(T)],
      cues,
      tick,
      fadeIn: 0.01,
      end: (skipped) => {
        if (skipped) {
          // Jumped ahead: the end state without the scene.
          lorry.removeFromParent();
          this.c.hushTraffic({ x: J.x, z: J.z, r: TRAFFIC_QUIET });
          if (!staged) {
            this.c.dropPassenger();
            ride.forceOut();
            auto.placeAt(A, aYaw);
            this.c.damageAuto();
          }
          this.cake?.removeFromParent();
          this.cake = null;
          this.victim?.dispose();
          this.victim = null;
        }
        if (!this.victim) {
          this.victim = this.makeVictim(this.c.passenger() ?? 'sfStriped');
          this.lieDown(this.victim, V, Math.atan2(r.x, r.z) + 0.4);
        }
        this.cake?.removeFromParent();
        this.cake = null;
        player.idleClip = 'idle';
        player.faceYaw = null;
        player.walkTo(null);
        if (skipped || !staged) player.placeAt(K, Math.atan2(V.x - K.x, V.z - K.z));
        director.fadeTo(0, 1.5);
        sound.score(false);
        this.c.quiet(null);
        this.blockAt = null;
        this.c.cam.yaw = player.mesh.rotation.y + Math.PI;
        this.stage = 'body';
        this.c.crashed(Math.atan2(this.crashDir.x, this.crashDir.z));
      },
    });
  }

  // ------------------------------------------------------------------------------------------
  // Carrying him down, digging
  // ------------------------------------------------------------------------------------------

  private carry() {
    const { director, player } = this.c;
    this.stage = 'carry';
    const G = this.grave;
    const lookAtGrave = () => G.clone().setY(0.5);
    /** Under black: the body in the clearing beside the grave, him by it, the first earth turned. */
    const setUp = () => {
      if (this.mound) return;
      const vic = this.victim ?? this.makeVictim(this.c.passenger() ?? 'sfStriped');
      this.victim = vic;
      this.lieDown(vic, this.bodyBeside, -Math.PI / 2);
      player.placeAt(this.digAt, Math.atan2(G.x - this.digAt.x, G.z - this.digAt.z));
      this.c.quiet({ x: G.x, z: G.z, r: 25 });
      this.mound = graveMound();
      this.mound.position.copy(G);
      this.c.scene.add(this.mound);
      this.showDig();
    };
    director.play({
      length: 6,
      fadeIn: 0.01,
      shots: [
        { at: 0, dur: 1.3, from: { pos: player.position.clone().add(new THREE.Vector3(0, 0.8, 3)), look: player.position.clone() }, to: { pos: player.position.clone().add(new THREE.Vector3(0, 0.8, 3)), look: player.position.clone() } },
        // Low among the trees: a clearing, a man standing over a body.
        { at: 1.3, dur: 4.7, from: { pos: G.clone().add(new THREE.Vector3(-1.5, 0.6, -2.6)), look: lookAtGrave, fov: 40 }, to: { pos: G.clone().add(new THREE.Vector3(-1.2, 0.7, -2.2)), look: lookAtGrave, fov: 36 }, sway: 0.6 },
      ],
      lines: CARRY_LINES,
      cues: [
        { at: 0, run: () => director.fadeTo(1, 0.6) },
        { at: 0.8, run: () => { setUp(); player.idleClip = 'sad'; } },
        { at: 1.3, run: () => director.fadeTo(0, 1.4) },
      ],
      tick: (dt) => this.victim?.update(dt),
      end: () => {
        setUp(); // (skipped before it ran)
        director.fadeTo(0, 0.6);
        player.idleClip = 'idle';
        this.c.cam.yaw = Math.atan2(G.x - this.digAt.x, G.z - this.digAt.z) + Math.PI;
        this.stage = 'dig';
      },
    });
  }

  private showDig() {
    const p = this.dug / DIG_SECONDS;
    if (this.mound) this.mound.scale.set(0.95, 0.02 + 0.34 * p, 1.3);
    const vic = this.victim;
    if (!vic) return;
    // Into the hole, then covered over.
    const k = THREE.MathUtils.smoothstep(p, 0.35, 0.7);
    vic.root.position.lerpVectors(this.bodyBeside, this.grave, k);
    vic.root.position.y = this.grave.y - 0.55 * k;
    vic.root.visible = p < 0.72;
  }

  // ------------------------------------------------------------------------------------------
  // Dawn
  // ------------------------------------------------------------------------------------------

  private ending() {
    const { director, player, sound } = this.c;
    this.stage = 'ending';
    const G = this.grave;
    const K = G.clone().add(new THREE.Vector3(0.95, 0, 0.55));
    // His frame, kneeling at K facing the grave: forward (towards it) and to his side.
    const fw = G.clone().sub(K).setY(0).normalize();
    const side = new THREE.Vector3(fw.z, 0, -fw.x);
    /** Head-relative camera spot: `ahead` m in front of him, `across` to the side, `up`. */
    const nearHead = (ahead: number, across: number, up: number) => () => heroHead().addScaledVector(fw, ahead).addScaledVector(side, across).add(new THREE.Vector3(0, up, 0));
    const heroHead = () => player.model.getObjectByName('Head')!.getWorldPosition(v3());
    const P: Point = G.clone().setY(0.4);
    let dawnDone = false;
    /** Morning: the clock jumps to first light, the grave is a finished mound. */
    const dawn = () => {
      if (dawnDone) return;
      dawnDone = true;
      this.c.skipTo(DAWN);
      if (this.mound) this.mound.scale.set(0.95, 0.36, 1.3);
      if (this.victim) this.victim.root.visible = false;
    };
    director.play({
      length: 32,
      fadeIn: 0.01,
      shots: [
        // Across the water at first light: the mound, a man kneeling by it.
        { at: 0, dur: 9, from: { pos: G.clone().add(new THREE.Vector3(-7, 1.0, -9)), look: P, fov: 36 }, to: { pos: G.clone().add(new THREE.Vector3(-6, 1.3, -8)), look: P, fov: 32 }, sway: 0.4 },
        { at: 9, dur: 7, from: { pos: nearHead(1.0, 0.35, -0.15), look: heroHead, fov: 30 }, to: { pos: nearHead(0.85, 0.3, -0.12), look: heroHead, fov: 27 }, focus: heroHead, focusRange: 0.8 },
        // The message. Over his shoulder: the grave.
        { at: 16, dur: 8, from: { pos: nearHead(-1.2, 0.55, 0.3), look: P, fov: 40 }, to: { pos: nearHead(-1.0, 0.5, 0.35), look: P, fov: 36 }, focus: heroHead, focusRange: 2 },
        // From the road end of the track: he walks out of the trees towards us, the grave behind him.
        { at: 24, dur: 8, from: { pos: this.trackEnd.clone().add(new THREE.Vector3(0.6, 1.5, -1.2)), look: G.clone().setY(1.0), fov: 40 }, to: { pos: this.trackEnd.clone().add(new THREE.Vector3(0.4, 1.6, -1.6)), look: G.clone().setY(1.1), fov: 34 }, sway: 0.5, focus: () => player.position.clone(), focusRange: 4 },
      ],
      lines: END_LINES,
      cues: [
        { at: 0, run: () => {
          director.fadeTo(1, 1.0);
        } },
        { at: 1.1, run: () => {
          dawn();
          player.placeAt(K, Math.atan2(G.x - K.x, G.z - K.z));
          player.idleClip = 'kneel_idle';
          director.fadeTo(0, 3.2);
          sound.score(true);
        } },
        { at: 4.5, run: () => sound.flute(PHRASE_GRIEF, 0.95, 0.7) },
        { at: 16.4, run: () => { sound.buzz(); player.idleClip = 'sad'; } },
        { at: 24.2, run: () => { player.idleClip = 'idle'; player.walkTo(this.trackEnd.clone()); /* back up the track to the road */ } },
        { at: 25.5, run: () => { director.showTitle('', END_TITLE.ta, END_TITLE.small); sound.flute(PHRASE_DAWN, 0.8, 0.8); } },
        { at: 30.3, run: () => { director.showTitle(null); director.fadeTo(1, 1.4); } },
      ],
      end: () => {
        dawn(); // (skipped before it ran)
        player.walkTo(null);
        player.idleClip = 'idle';
        player.faceYaw = null;
        this.victim?.dispose();
        this.victim = null;
        this.c.quiet(null);
        this.c.hushTraffic(null);
        sound.score(false);
        director.fadeTo(0, 2);
        this.stage = 'done';
        this.c.finished();
      },
    });
  }

  // ------------------------------------------------------------------------------------------
  // The body
  // ------------------------------------------------------------------------------------------

  private makeVictim(model: NpcModelId) {
    return new Actor(this.c.scene, this.c.npcs.get(model)!, { name: VICTIM, seed: 'murugesan-cake', height: 1.7 });
  }

  /** Lying on his back on the ground (the end of the death fall). */
  private lieDown(a: Actor, at: THREE.Vector3, yaw: number) {
    this.c.scene.attach(a.root);
    a.slump = 0;
    a.place(at, yaw);
    a.play('death', { once: true, fade: 0, startAt: 2.6 });
    a.update(0);
  }

}

/** The birthday cake: a white box with a pink ribbon. */
function cakeBox() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.28), new THREE.MeshStandardMaterial({ color: 0xf6f1ea, roughness: 0.8 }));
  const pink = new THREE.MeshStandardMaterial({ color: 0xe86a9a, roughness: 0.6 });
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.125, 0.03), pink);
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.125, 0.29), pink);
  g.add(box, a, b);
  g.traverse((o) => (o.castShadow = true));
  return g;
}

/** Fresh earth over the grave (scaled up as he digs). */
function graveMound() {
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x4a3426, roughness: 1 }),
  );
  m.receiveShadow = true;
  return m;
}
