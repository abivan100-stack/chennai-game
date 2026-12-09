import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { CharacterAsset, NpcModelId } from '../characters/catalog';
import type { Sound } from '../audio/sound';
import type { Input } from '../core/input';
import type { PlayerController } from '../player/controller';
import type { FollowCamera } from '../player/camera';
import { frame } from '../world/kit';
import { CAFE_LOTS } from '../world/layout';
import { Actor } from './actor';
import { K, lakshmiAsset, trialScene, type LastWords } from './court';
import type { CutScene, Director, Line, Shot } from './director';
import { P, PRISON_SPOTS, buildPrison } from './prison';
import { Breakout } from './breakout';

/**
 * After bail (arrest.ts): Lakshmi asks him to meet her at Thinnai Cafe at night, and there he
 * tells her the truth (cutscene). Next morning he reports at Mylapore Police Station and is taken
 * to the trial (court.ts trialScene): she fights and loses; five years. Then Puzhal Central Prison
 * (prison.ts), which you play: the bully Kaala, Selvam who stands up for him and becomes his
 * friend, the mess, a mat in Barrack 6. Saved as storyDone flags (FLAGS); on load in prison you
 * wake up there.
 */
export const FLAGS = { truth: 'case_truth', trial: 'case_trial', jailed: 'jailed', friend: 'jail_friend' };
const CAFE_INDEX = 2; // Thinnai Cafe (cafeSpots.ts), a heritage front with string lights
const CAFE_NAME = 'Thinnai Cafe';
const DINNER = [18.5, 23.5] as const; // when she's there
const DINNER_HOUR = 19;
const TRIAL_FROM = 6; // the morning after
const TRIAL_AUTO = 10.75; // not at the station by now: the police come for him
const TRIAL_UNTIL = 18;
const PRISON_HOUR = 16;
const NEAR = 2.2;
const SEAT_HIPS = 0.72; // cafe chair top 0.66 + hips over it
const PLATFORM_HIPS = 0.51;
const MESS_ENERGY = 40;
const MESS_EVERY = 90; // s between helpings

const LAKSHMI = 'Lakshmi';
const HERO = 'Dharmendran';
const SELVAM = 'Selvam';
const BULLY_NEAR_SELVAM = 7; // m: Kaala's scene also starts this close to Selvam
const KAALA = 'Kaala';
const WARDEN = 'Jailer Muthuvel';

export const CASE_TEXT = {
  invite: ['Lakshmi (Advocate)', 'Dharma, inniku raatri 7 manikku Thinnai Cafe (Mylapore)-la paappom. Case pathi pesanum. Ellaathaiyum. Late aagaadheenga.'],
  trialCall: ['Lakshmi (Advocate)', 'Naalaiku kaalaila 10:30-ku trial. 10 manikku munnaadi Mylapore station-ku vaanga, police court-ku kootittu povaanga. Unmaiya sonnadhukku nandri, Dharma.'],
  jailed: ['Lakshmi (Advocate)', 'Dharma, naan appeal file pannitten. Konjam porumaiya irunga. Ungala naan vittuda maatten.'],
  missionDinner: (hour: number) => (hour < DINNER[0] && hour >= 6 ? `🍽️ Meet Lakshmi at ${CAFE_NAME}, Mylapore, at 7 pm.` : `🍽️ Lakshmi is waiting at ${CAFE_NAME}, Mylapore.`),
  missionTrialEve: '⚖️ Trial tomorrow at 10:30. Sleep, then report at Mylapore Police Station before 10.',
  missionTrial: '⚖️ Trial today: report at Mylapore Police Station (Kutchery Road) before 10:30.',
  missionPrison: '🔒 Puzhal Central Prison. Find your place in Barrack 6.',
  missionFriend: `🔒 Puzhal Central Prison. ${SELVAM} is your friend here. E - talk, eat at the mess, sleep on your mat in Barrack 6.`,
};

const DINNER_LINES: Line[] = [
  { at: 2.6, dur: 4.0, who: LAKSHMI, line: 'Vaanga Dharma. ...Saapteengala? Rendu filter coffee sollirukken.', en: "Come, Dharma. ...Have you eaten? I've ordered two filter coffees." },
  { at: 7.0, dur: 2.2, who: HERO, line: 'Pasikkala, madam.', en: "I'm not hungry, madam." },
  { at: 9.6, dur: 5.0, who: LAKSHMI, line: 'Lakshmi-nu koopidunga. ...Naalaiku trial. Ippo enkitta unmaiya sollunga. Muzhusa.', en: 'Call me Lakshmi. ...The trial is tomorrow. Now tell me the truth. All of it.' },
  { at: 15.4, dur: 4.6, who: HERO, line: '...Andha raatri, Kaadu road junction-la, oru lorry signal-a thaandi vandhuchu.', en: '...That night, at the Kaadu road junction, a lorry jumped the signal.' },
  { at: 20.4, dur: 5.2, who: HERO, line: 'Auto-va side-la adichadhu. Murugesan anna... appave poittaaru. Avaru kaila oru birthday cake.', en: 'It hit the auto from the side. Murugesan anna... he was gone right there. He had a birthday cake in his hands.' },
  { at: 26.0, dur: 4.6, who: HERO, line: 'Yaarum illa. Bayam. Kadan, auto, chithappa... ellaam pogum-nu thonuchu.', en: "No one was around. I was scared. The loan, the auto, chithappa... I thought I'd lose it all." },
  { at: 31.0, dur: 4.0, who: HERO, line: 'Avara kaadu-kulla thookittu poi... pudhaichen.', en: 'I carried him into the forest... and buried him.' },
  { at: 38.0, dur: 5.2, who: LAKSHMI, line: 'Neenga avara kolai pannala, Dharma. Aana avara maraichadhu... adhu dhaan unga mela case.', en: "You didn't kill him, Dharma. But you hid him... that's the case against you." },
  { at: 43.6, dur: 5.4, who: LAKSHMI, line: 'Andha lorry-a naan thedren. Estate gate CCTV-la irukkanum. Naalaiku naan ellaa vazhiyum try pannuven.', en: "I'll look for that lorry. It has to be on the estate gate CCTV. Tomorrow I'll try every way I can." },
  { at: 49.6, dur: 3.6, who: HERO, line: 'Lakshmi... unga kitta mattum poi solla mudiyala.', en: "Lakshmi... you're the one person I couldn't lie to." },
  { at: 53.8, dur: 4.4, who: LAKSHMI, line: 'Adhukku dhaan naan inga irukken. ...Coffee aaridum. Kudinga.', en: "That's why I'm here. ...Your coffee's getting cold. Drink." },
];
const ARRIVE_LINES: Line[] = [
  { at: 2.6, dur: 3.0, who: WARDEN, line: 'Kaidhi number 4417. Barrack 6.', en: 'Prisoner number 4417. Barrack 6.' },
  { at: 6.0, dur: 4.6, who: WARDEN, line: 'Inga rules simple: count-ku nillu, thalai kunichu iru, sandai podaadhe.', en: 'The rules here are simple: stand for the count, keep your head down, no fights.' },
  { at: 11.0, dur: 4.2, who: WARDEN, line: 'Anju varusham. Nalla nadandhaa seekiram veliya pogalaam.', en: 'Five years. Behave and you get out sooner.' },
];
const BULLY_LINES: Line[] = [
  { at: 1.4, dur: 4.0, who: KAALA, line: 'Ei pudhusu! Enga pora? Inga vandha muthal naal Kaala-kku kappam.', en: 'Hey, new boy! Where are you going? First day here, you pay Kaala.' },
  { at: 5.6, dur: 2.2, who: HERO, line: 'Enkitta onnum illa.', en: "I don't have anything." },
  { at: 8.2, dur: 3.4, who: KAALA, line: 'Illa-na unnoda saapadu enakku. Dhinamum.', en: 'Then your food is mine. Every day.' },
  { at: 12.0, dur: 2.6, who: SELVAM, line: 'Kaala. Vidu da. Pudhu paiyan.', en: 'Kaala. Leave him. He is new.' },
  { at: 15.2, dur: 3.2, who: KAALA, line: '...Unakkaga vidren, Selva. Ivan unnoda aala?', en: "...For you I'll let it go, Selva. He's with you?" },
  { at: 18.8, dur: 2.2, who: SELVAM, line: 'Ippo-lendhu, aama.', en: 'From now on, yes.' },
  { at: 22.0, dur: 4.0, who: SELVAM, line: 'Naan Selvam. Inga thaniya iruka mudiyaadhu. Ennoda iru.', en: "I'm Selvam. You can't be alone in here. Stick with me." },
  { at: 26.4, dur: 2.6, who: HERO, line: 'Dharmendran. Dharma-nu koopidunga.', en: 'Dharmendran. Call me Dharma.' },
  { at: 29.4, dur: 4.6, who: SELVAM, line: 'Auto ottuviya? Kai paatha theriyudhu. ...Naanum oru kaalathula lorry otten.', en: 'You drive an auto? I can tell from your hands. ...I used to drive a lorry once.' },
];
const SELVAM_TALK = [
  'Inga muthal naal ellaarukkum kashtam dhaan. Kaala maadhiri aalunga dhaan mosam.',
  'Naan Guindy estate-la lorry otten da. Ippo inga... adhu oru periya kadhai.',
  'Inga irukkavanga kambu, kathi ellaam seiya therinjavanga. Naan unakku kathukudukkaren... konjam naal kazhichu.',
  'Moonu varusham aachu enakku. Veliya poga oru vazhi irukku. Ippo illa. Neram varum.',
  'Saapadu mess-la. Kaala varradhukku munnaadi vaangiko.',
  'Thoongu da. Kaalaila aaru manikku count. Late aana guard Kaala-va vida mosam.',
];
const INMATES: { model: NpcModelId; seed: string; at: [number, number, number]; yaw: number; clip: string; sit: boolean }[] = [
  { model: 'sfTee', seed: 'inmate-velu', at: [-5.3, PLATFORM_HIPS, 0.4], yaw: Math.PI / 2 - 0.2, clip: 'sit_talk', sit: true },
  { model: 'sfPattern', seed: 'inmate-anthony', at: [-6.6, PLATFORM_HIPS, -0.7], yaw: Math.PI - 0.2, clip: 'sit_idle', sit: true },
  { model: 'sfSuit', seed: 'inmate-raja', at: [-13.2, 0, -2.6], yaw: Math.PI / 2, clip: 'idle', sit: false },
  { model: 'sfTee', seed: 'inmate-kumar', at: [8.0, 0, -6.0], yaw: Math.PI, clip: 'talk', sit: false },
  { model: 'sfTee', seed: 'inmate-pandi', at: [8.6, 0, -7.0], yaw: 0, clip: 'idle', sit: false },
  { model: 'sfPattern', seed: 'inmate-murthy', at: [12.2 - 0.7, 0.51, -4], yaw: Math.PI / 2, clip: 'sit_idle', sit: true },
  { model: 'sfStriped', seed: 'inmate-jaffar', at: [6, 0, 6], yaw: -Math.PI / 2, clip: 'idle', sit: false },
];

export interface CaseContext {
  scene: THREE.Scene;
  world: RAPIER.World;
  director: Director;
  player: PlayerController;
  cam: FollowCamera;
  sound: Sound;
  hero: CharacterAsset;
  npcs: Map<NpcModelId, CharacterAsset>;
  dismount: () => void;
  skipTo: (hours: number, laterOnly?: boolean) => void;
  quiet: (at: { x: number; z: number; r: number } | null) => void;
  say: (who: string, line: string) => void;
  eat: (energy: number) => void;
  rest: () => void;
  has: (flag: string) => boolean;
  flag: (flag: string) => void;
  unflag: (flag: string) => void;
  message: (from: string, text: string) => void;
  /** Mylapore Police Station's gate (where he reports for the trial). */
  stationGate: THREE.Vector3;
  save: () => void;
  /** The shared off-map room light (see ArrestContext.lamp). */
  lamp: THREE.PointLight;
  /** Wanted stars + the search circle at (x, z) (after the escape). */
  hunted: (x: number, z: number) => void;
  wantedLevel: () => number;
}

const v3 = () => new THREE.Vector3();
const headOf = (a: { root: THREE.Object3D } | THREE.Object3D) => () => ('root' in a ? a.root : a).getObjectByName('Head')!.getWorldPosition(v3());

export class CaseStory {
  private readonly c: CaseContext;
  /** A cutscene of ours is playing or set up (no saving: the player may be parked off the map). */
  busy = false;
  private readonly cafe: { table: THREE.Vector3; seatL: THREE.Vector3; seatD: THREE.Vector3; yawL: number; yawD: number; out: THREE.Vector3 };
  private lakshmi: Actor | null = null;
  private prison: { actors: Actor[]; selvam: Actor; messIn: number; talks: number; setNight: (n: number) => void } | null = null;
  private prisonBuilt: ((n: number) => void) | null = null;
  /** Training, the riot and the escape, then Sekar (breakout.ts). */
  readonly breakout: Breakout;

  constructor(c: CaseContext) {
    this.c = c;
    this.breakout = new Breakout(c, () => this.prison?.selvam ?? null, () => this.leavePrison());
    // The cafe's left table: Lakshmi on its far chair, his chair beside it (cafes.ts table()).
    const f = frame(CAFE_LOTS()[CAFE_INDEX]);
    const out = f.at(0, -1).sub(f.at(0, 0)).normalize();
    const seatL = f.at(-4.75, 2.65, SEAT_HIPS);
    const seatD = f.at(-3.25, 2.65, SEAT_HIPS);
    const facing = (from: THREE.Vector3, to: THREE.Vector3) => {
      const d = to.clone().sub(from).setY(0).normalize().add(out.clone().multiplyScalar(0.9));
      return Math.atan2(d.x, d.z);
    };
    this.cafe = { table: f.at(-4, 2.6), seatL, seatD, yawL: facing(seatL, seatD), yawD: facing(seatD, seatL), out };
  }

  /** A spot on the pavement in front of the cafe (dev start). */
  get cafeFront() {
    return this.cafe.table.clone().addScaledVector(this.cafe.out, 4).setY(0.3);
  }

  get inPrison() {
    return this.prison !== null;
  }

  /** Where the story wants him next (map marker + route), or null. */
  target(hour: number): { x: number; z: number; kind: 'drop' } | null {
    const b = this.breakout.target();
    if (b) return b;
    if (this.inPrison || this.busy || !this.c.has('arrested')) return null;
    if (!this.c.has(FLAGS.truth)) return { x: this.cafe.table.x, z: this.cafe.table.z, kind: 'drop' };
    if (!this.c.has(FLAGS.trial) && hour >= TRIAL_FROM && hour < TRIAL_UNTIL) return { x: this.c.stationGate.x, z: this.c.stationGate.z, kind: 'drop' };
    return null;
  }

  targetName(hour: number) {
    if (this.breakout.target()) return 'Koyambedu Market (Sekar)';
    return this.target(hour) && !this.c.has(FLAGS.truth) ? CAFE_NAME : 'Mylapore Police Station';
  }

  mission(hour: number): string | null {
    const b = this.breakout.mission(this.inPrison);
    if (b) return b;
    if (this.prison) return this.c.has(FLAGS.friend) ? CASE_TEXT.missionFriend : CASE_TEXT.missionPrison;
    if (!this.c.has('arrested') || this.c.has(FLAGS.trial)) return null;
    if (!this.c.has(FLAGS.truth)) return CASE_TEXT.missionDinner(hour);
    return hour >= TRIAL_FROM && hour < TRIAL_UNTIL ? CASE_TEXT.missionTrial : CASE_TEXT.missionTrialEve;
  }

  /** What E does here (on foot), if anything. */
  prompt(hour: number, onFoot: boolean): string | null {
    if (!onFoot || this.busy || this.breakout.busy) return null;
    const p = this.c.player.position;
    const near = (q: THREE.Vector3, r = NEAR) => Math.hypot(p.x - q.x, p.z - q.z) < r;
    const b = this.breakout.prompt(hour, !!this.prison);
    if (b || this.breakout.active) return b;
    if (this.prison) {
      if (near(this.prison.selvam.root.position, 1.8)) return `E - Talk to ${SELVAM}`;
      if (near(P(PRISON_SPOTS.mess.x, 0, PRISON_SPOTS.mess.z), 1.8)) return this.prison.messIn > 0 ? 'Mess: next helping later' : 'E - Saapadu (prison mess)';
      if (near(P(PRISON_SPOTS.mat.x, 0, PRISON_SPOTS.mat.z), 1.6)) return 'E - Sleep on your mat';
      return null;
    }
    if (this.c.has('arrested') && !this.c.has(FLAGS.truth) && near(this.cafe.table, 3)) {
      return inHours(hour) ? 'E - Sit with Lakshmi' : 'E - Wait for Lakshmi (7 pm)';
    }
    if (this.c.has(FLAGS.truth) && !this.c.has(FLAGS.trial) && hour >= TRIAL_FROM && hour < TRIAL_UNTIL && near(this.c.stationGate, 4)) return 'E - Report for the trial';
    return null;
  }

  /** Every frame. `ready` = no other scene / chase / meal is in the way. */
  update(dt: number, input: Input, hour: number, onFoot: boolean, ready: boolean, night: number) {
    if (this.lakshmi && !this.busy) this.lakshmi.update(dt);
    if (this.prison) {
      if (!this.busy) for (const a of this.prison.actors) a.update(dt); // (our cutscenes tick them themselves)
      this.prison.messIn = Math.max(0, this.prison.messIn - dt);
      this.prison.setNight(night);
      this.c.lamp.intensity = 900 * night; // the yard's floodlights
      if (!this.busy && !this.c.has(FLAGS.friend) && ready) {
        const b = P(PRISON_SPOTS.bullyMark.x, 0, PRISON_SPOTS.bullyMark.z);
        // Also near Selvam: walking round the mark (or waking on the mat) must not skip the scene that befriends him.
        const me = this.c.player.position;
        if (me.distanceTo(b) < 4.5 || me.distanceTo(this.prison.selvam.root.position) < BULLY_NEAR_SELVAM) this.bully();
      }
    }
    if (!this.prison && this.c.has('arrested') && !this.c.has(FLAGS.truth)) this.cafeLakshmi(hour);
    // Trial day, too late: the police come for him wherever he is.
    if (!this.prison && ready && !this.busy && this.c.has(FLAGS.truth) && !this.c.has(FLAGS.trial) && hour >= TRIAL_AUTO && hour < TRIAL_UNTIL) this.trial();
    if (this.breakout.update(dt, input, hour, !!this.prison, ready && onFoot && !this.busy)) return;
    if (!input.wasPressed('KeyE') || !ready) return;
    const prompt = this.prompt(hour, onFoot);
    if (!prompt) return;
    if (prompt.startsWith('E - Wait')) this.c.skipTo(DINNER_HOUR);
    else if (prompt.startsWith('E - Sit')) this.dinner();
    else if (prompt.startsWith('E - Report')) this.trial();
    else if (prompt.startsWith('E - Talk')) this.talkToSelvam();
    else if (prompt.startsWith('E - Saapadu')) {
      this.prison!.messIn = MESS_EVERY;
      this.c.eat(MESS_ENERGY);
      this.c.sound.eat();
      this.c.say('Mess', 'Oru karandi saadham, konjam rasam. Adutha aalu!');
    } else if (prompt.startsWith('E - Sleep')) this.sleepInPrison();
  }

  /** Lakshmi waits at the table in the evening while you're near enough to see her. */
  private cafeLakshmi(hour: number) {
    const want = inHours(hour) && this.c.player.position.distanceTo(this.cafe.table) < 70;
    if (want && !this.lakshmi) {
      this.lakshmi = new Actor(this.c.scene, lakshmiAsset(this.c.npcs), { name: LAKSHMI, seed: 'advocate-lakshmi', height: 1.62 });
      this.lakshmi.sit(this.c.scene, this.cafe.seatL, this.cafe.yawL, 'sit_idle');
      this.c.quiet({ x: this.cafe.seatD.x, z: this.cafe.seatD.z, r: 1.1 }); // his chair is free
    } else if (!want && this.lakshmi && !this.busy) {
      this.lakshmi.dispose();
      this.lakshmi = null;
      this.c.quiet(null);
    }
  }

  // ------------------------------------------------------------------------------------------
  // Thinnai Cafe: he tells her the truth
  // ------------------------------------------------------------------------------------------

  private dinner() {
    const { scene, director, player, sound } = this.c;
    const lakshmi = this.lakshmi!;
    this.busy = true;
    const cafe = this.cafe;
    this.c.quiet({ x: cafe.table.x, z: cafe.table.z, r: 6 }); // the other diners step out of the shot
    const me = new Actor(scene, this.c.hero, { name: HERO });
    me.root.visible = false;
    const laHead = headOf(lakshmi);
    const meHead = headOf(me);
    const toD = cafe.seatD.clone().sub(cafe.seatL).setY(0).normalize();
    const out = cafe.out;
    const up = (y: number) => new THREE.Vector3(0, y, 0);
    const talk = (a: Actor, s: number) => {
      a.play('sit_talk', { fade: 0.3 });
      window.setTimeout(() => a.play('sit_idle', { fade: 0.5 }), s * 1000);
    };
    const mid = () => laHead().lerp(meHead(), 0.5);
    const onL = (k: number) => () => laHead().addScaledVector(toD, 1.15).addScaledVector(out, 0.75).add(up(0.02 * k));
    const onD = (k: number) => () => meHead().addScaledVector(toD, -1.15).addScaledVector(out, 0.75).add(up(0.02 * k));
    const shots: Shot[] = [
      { at: 0, dur: 9.4, from: { pos: () => mid().addScaledVector(out, 4.6).add(up(0.9)), look: mid, fov: 44 }, to: { pos: () => mid().addScaledVector(out, 3.6).add(up(0.6)), look: mid, fov: 40 }, sway: 0.5 },
      { at: 9.4, dur: 5.8, from: { pos: onL(0), look: laHead, fov: 30 }, to: { pos: onL(1), look: laHead, fov: 27 }, focus: laHead, focusRange: 1.0 },
      { at: 15.2, dur: 10.6, from: { pos: onD(0), look: meHead, fov: 30 }, to: { pos: onD(1), look: meHead, fov: 24 }, focus: meHead, focusRange: 0.9 },
      { at: 25.8, dur: 5.0, from: { pos: onL(0), look: laHead, fov: 28 }, to: { pos: onL(1), look: laHead, fov: 25 }, focus: laHead, focusRange: 1.0 },
      { at: 30.8, dur: 6.8, from: { pos: onD(0), look: meHead, fov: 26 }, to: { pos: onD(1), look: meHead, fov: 22 }, focus: meHead, focusRange: 0.8 },
      { at: 37.6, dur: 11.8, from: { pos: onL(0), look: laHead, fov: 30 }, to: { pos: onL(1), look: laHead, fov: 26 }, focus: laHead, focusRange: 1.0 },
      { at: 49.4, dur: 4.2, from: { pos: onD(0), look: meHead, fov: 28 }, to: { pos: onD(1), look: meHead, fov: 26 }, focus: meHead, focusRange: 0.9 },
      { at: 53.6, dur: 7.4, from: { pos: () => mid().addScaledVector(out, 2.4).add(up(0.3)), look: mid, fov: 40 }, to: { pos: () => mid().addScaledVector(out, 5.5).add(up(1.4)), look: mid, fov: 44 }, sway: 0.4 },
    ];
    const cues: CutScene['cues'] = [
      {
        at: 0, run: () => {
          // Under black: he's in his chair.
          director.fadeTo(1, 0);
          player.setAway(true);
          player.model.visible = false;
          me.root.visible = true;
          me.sit(scene, cafe.seatD, cafe.yawD, 'sit_idle');
          me.slump = 0.2;
          this.light(cafe.table.clone().setY(2.6).addScaledVector(cafe.out, 0.6), 14, 7); // the deck's lamp over their table
          director.caption(`${CAFE_NAME.toUpperCase()}  ·  raatri 7 mani`);
          director.fadeTo(0, 1.4);
          sound.score(true);
        },
      },
      { at: 2.6, run: () => talk(lakshmi, 3.8) },
      { at: 5.0, run: () => director.caption(null) },
      { at: 7.0, run: () => talk(me, 2) },
      { at: 9.6, run: () => talk(lakshmi, 4.8) },
      { at: 15.4, run: () => { me.slump = 0.35; talk(me, 4.4); } },
      { at: 20.4, run: () => talk(me, 5) },
      { at: 26.0, run: () => talk(me, 4.4) },
      { at: 31.0, run: () => { me.play('sit_cough', { fade: 0.4 }); me.slump = 0.5; } },
      { at: 33.0, run: () => sound.flute([[0, 2], [3, 1], [5, 1], [3, 2], [2, 3]], 0.7, 0.6) },
      { at: 38.0, run: () => talk(lakshmi, 5) },
      { at: 43.6, run: () => { me.slump = 0.25; me.play('sit_idle', { fade: 0.5 }); talk(lakshmi, 5.2); } },
      { at: 49.6, run: () => talk(me, 3.4) },
      { at: 53.8, run: () => talk(lakshmi, 4.2) },
      { at: 59.4, run: () => director.fadeTo(1, 1.4) },
    ];
    director.play({
      length: 61,
      shots,
      lines: DINNER_LINES,
      cues,
      fadeIn: 0.01,
      tick: (dt) => {
        lakshmi.update(dt);
        me.update(dt);
      },
      end: () => {
        me.dispose();
        lakshmi.dispose();
        this.lakshmi = null;
        this.c.quiet(null);
        this.c.lamp.intensity = 0;
        sound.score(false);
        // Standing by the table, on the street side.
        player.model.visible = true;
        player.setAway(false);
        player.placeAt(cafe.seatD.clone().setY(0.15).addScaledVector(cafe.out, 1.1), Math.atan2(cafe.out.x, cafe.out.z));
        this.c.cam.yaw = Math.atan2(cafe.out.x, cafe.out.z) + Math.PI;
        director.fadeTo(0, 1.2);
        this.c.flag(FLAGS.truth);
        this.c.message(CASE_TEXT.trialCall[0], CASE_TEXT.trialCall[1]);
        this.busy = false;
        this.c.save();
      },
    });
  }

  // ------------------------------------------------------------------------------------------
  // The trial, then prison
  // ------------------------------------------------------------------------------------------

  trial() {
    const { director, player } = this.c;
    if (this.busy) return;
    this.busy = true;
    this.c.dismount();
    player.setAway(true);
    player.model.visible = false;
    this.c.skipTo(10.5, true); // reported (or fetched) after 10:30: not a whole day on
    this.light(K(0, 4.8, -1), 160, 26);
    director.play(trialScene({
      scene: this.c.scene, director, sound: this.c.sound, hero: this.c.hero, npcs: this.c.npcs,
      done: (words) => this.toPrison(words),
    }));
  }

  private toPrison(words: LastWords) {
    this.c.flag(FLAGS.trial);
    this.c.flag(`trial_${words}`);
    this.c.flag(FLAGS.jailed);
    this.c.skipTo(PRISON_HOUR);
    this.enterPrison(true);
  }

  /** Into the prison yard; `arrive` plays the gate scene (a fresh sentence, not a reload). */
  enterPrison(arrive: boolean) {
    const { scene, director, player, sound } = this.c;
    this.prisonBuilt ??= buildPrison(scene, this.c.world).setNight;
    this.busy = true;
    player.model.visible = true;
    player.setAway(false);
    player.idleClip = 'idle';
    const npc = (id: NpcModelId) => this.c.npcs.get(id)!;
    const actors: Actor[] = [];
    for (const m of INMATES) {
      const a = new Actor(scene, npc(m.model), { name: 'Inmate', seed: m.seed });
      const p = P(...m.at);
      if (m.sit) a.sit(scene, p, m.yaw, m.clip);
      else {
        a.place(p, m.yaw);
        a.play(m.clip, { fade: 0 });
      }
      actors.push(a);
    }
    const guard = new Actor(scene, npc('police'), { name: 'Guard', seed: 'tower-guard', height: 1.72 });
    guard.place(P(PRISON_SPOTS.tower.x + 0.6, 7.65, PRISON_SPOTS.tower.z - 0.6), Math.PI / 4 + Math.PI);
    actors.push(guard);
    const selvam = new Actor(scene, npc('sfCasual'), { name: SELVAM, seed: 'selvam-inmate', height: 1.74 });
    selvam.sit(scene, P(PRISON_SPOTS.friendSeat.x, PRISON_SPOTS.friendSeat.y + 0.06, PRISON_SPOTS.friendSeat.z), Math.PI / 2 + 0.5, 'sit_idle');
    actors.push(selvam);
    this.prison = { actors, selvam, messIn: 0, talks: 0, setNight: this.prisonBuilt };
    this.light(P(0, 14, 2), 0, 40);
    const gate = P(PRISON_SPOTS.gate.x, 0, PRISON_SPOTS.gate.z);
    if (!arrive) {
      player.placeAt(this.c.has(FLAGS.friend) ? P(PRISON_SPOTS.tree.x + 2.6, 0, PRISON_SPOTS.tree.z + 2) : gate, Math.PI);
      this.c.cam.yaw = 0;
      this.busy = false;
      return;
    }
    // The gate scene: the jailer, the rules, the yard.
    const warden = new Actor(scene, npc('police'), { name: WARDEN, seed: 'jailer-muthuvel', height: 1.75 });
    actors.push(warden);
    const heroHead = headOf(player.model);
    const waHead = headOf(warden);
    const walkTo = P(0, 0, 7.5);
    const shots: Shot[] = [
      { at: 0, dur: 5.6, from: { pos: P(-3.5, 2.6, 5.5), look: P(0, 1.6, 13), fov: 46 }, to: { pos: P(-3.0, 2.2, 7.0), look: P(0.4, 1.5, 12.8), fov: 40 }, sway: 0.4 }, // the gate, him inside it
      { at: 5.6, dur: 5.2, from: { pos: () => heroHead().add(new THREE.Vector3(0.4, 0, -0.6)), look: waHead, fov: 32 }, to: { pos: () => heroHead().add(new THREE.Vector3(0.35, 0, -0.5)), look: waHead, fov: 28 }, focus: waHead, focusRange: 1.2 },
      { at: 10.8, dur: 4.6, from: { pos: () => waHead().add(new THREE.Vector3(-0.4, 0, -0.6)), look: heroHead, fov: 30 }, to: { pos: () => waHead().add(new THREE.Vector3(-0.35, 0, -0.5)), look: heroHead, fov: 27 }, focus: heroHead, focusRange: 1.2 },
      { at: 15.4, dur: 6.6, from: { pos: P(2.5, 1.7, 13), look: () => heroHead(), fov: 42 }, to: { pos: P(2.0, 2.2, 12), look: P(-4, 2, -6), fov: 50 } },
    ];
    director.play({
      length: 22,
      shots,
      lines: ARRIVE_LINES,
      cues: [
        {
          at: 0, run: () => {
            director.fadeTo(1, 0);
            player.placeAt(gate, Math.PI);
            player.faceYaw = Math.PI;
            warden.place(P(1.2, 0, 11.6), -Math.PI / 2 - 0.4);
            director.caption('PUZHAL CENTRAL PRISON  ·  saayangaalam 4 mani');
            director.fadeTo(0, 1.6);
            sound.crash(); // the gate slams
            sound.score(true);
          },
        },
        { at: 2.6, run: () => { director.caption(null); warden.play('talk', { fade: 0.3 }); } },
        { at: 6.0, run: () => warden.play('point', { once: true, then: 'idle' }) },
        { at: 11.0, run: () => warden.play('talk', { fade: 0.3 }) },
        { at: 15.2, run: () => { warden.play('idle', { fade: 0.4 }); player.walkTo(walkTo); } },
        { at: 20.6, run: () => director.fadeTo(1, 0.6) },
      ],
      fadeIn: 0.01,
      tick: (dt) => { for (const a of actors) a.update(dt); },
      end: () => {
        player.walkTo(null);
        player.faceYaw = null;
        player.placeAt(walkTo, Math.PI);
        warden.place(P(1.6, 0, 13.6), 0);
        this.c.cam.yaw = 0;
        sound.score(false);
        director.fadeTo(0, 1.0);
        this.c.message(CASE_TEXT.jailed[0], CASE_TEXT.jailed[1]);
        this.busy = false;
        this.c.save();
      },
    });
  }

  /** On the way across the yard: Kaala, then Selvam. */
  private bully() {
    const { scene, director, player, sound } = this.c;
    const pr = this.prison!;
    this.busy = true;
    const kaala = new Actor(scene, this.c.npcs.get('sfStriped')!, { name: KAALA, seed: 'kaala-inmate', height: 1.8 });
    const selvam = pr.selvam;
    // Staged at the mark (it can also start near Selvam): Kaala walks in from the open yard, never out of a wall.
    const me = P(PRISON_SPOTS.bullyMark.x, 0, PRISON_SPOTS.bullyMark.z);
    player.placeAt(me, Math.PI); // facing the yard (-z); the scene opens on a cut
    const toYard = new THREE.Vector3(0, 0, -1);
    const K0 = me.clone().addScaledVector(toYard, 6).add(new THREE.Vector3(2, 0, 0));
    const KM = me.clone().addScaledVector(toYard, 1.0);
    const heroHead = headOf(player.model);
    const kaHead = headOf(kaala);
    const seHead = headOf(selvam);
    const yawTo = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(to.x - from.x, to.z - from.z);
    const SM = me.clone().add(new THREE.Vector3(-1.0, 0, -0.6));
    const shots: Shot[] = [
      { at: 0, dur: 5.4, from: { pos: () => heroHead().add(new THREE.Vector3(0.5, 0.05, 0.9)), look: kaHead, fov: 36 }, to: { pos: () => heroHead().add(new THREE.Vector3(0.45, 0.05, 0.75)), look: kaHead, fov: 30 }, focus: kaHead, focusRange: 1.5 },
      { at: 5.4, dur: 6.4, from: { pos: () => kaHead().add(new THREE.Vector3(0.4, 0, -0.7)), look: heroHead, fov: 30 }, to: { pos: () => kaHead().add(new THREE.Vector3(0.35, 0, -0.6)), look: heroHead, fov: 27 }, focus: heroHead, focusRange: 1.2 },
      { at: 11.8, dur: 10.0, from: { pos: me.clone().add(new THREE.Vector3(3.6, 1.6, 0.8)), look: () => kaHead().lerp(seHead(), 0.5), fov: 44 }, to: { pos: me.clone().add(new THREE.Vector3(3.2, 1.6, 0.6)), look: () => kaHead().lerp(seHead(), 0.5), fov: 40 } },
      { at: 21.8, dur: 12.4, from: { pos: () => heroHead().add(new THREE.Vector3(0.5, 0.05, 0.6)), look: seHead, fov: 32 }, to: { pos: () => heroHead().add(new THREE.Vector3(0.45, 0.05, 0.5)), look: seHead, fov: 28 }, focus: seHead, focusRange: 1.2 },
    ];
    const talk = (a: Actor, s: number) => {
      a.play('talk', { fade: 0.3 });
      window.setTimeout(() => a.play('idle', { fade: 0.5 }), s * 1000);
    };
    director.play({
      length: 34.4,
      shots,
      lines: BULLY_LINES,
      cues: [
        {
          at: 0, run: () => {
            player.walkTo(null);
            kaala.place(K0, yawTo(K0, me));
            kaala.walkTo(KM, yawTo(KM, me));
            player.faceYaw = yawTo(me, KM);
          },
        },
        { at: 1.4, run: () => talk(kaala, 3.8) },
        { at: 5.6, run: () => player.talk(yawTo(me, KM), 2) },
        { at: 8.0, run: () => { kaala.play('punch', { once: true, then: 'idle' }); } },
        { at: 8.4, run: () => { player.forceAction('hit_react', 1.0, 'idle'); sound.hit('punch'); } },
        { at: 9.0, run: () => talk(kaala, 2.6) },
        { at: 11.4, run: () => { selvam.standAt(scene, P(PRISON_SPOTS.tree.x + 2.3, 0, PRISON_SPOTS.tree.z + 1.6), Math.PI / 2); selvam.walkTo(SM, yawTo(SM, KM)); } },
        { at: 12.0, run: () => window.setTimeout(() => talk(selvam, 2.4), 1500) },
        { at: 15.2, run: () => { kaala.lookAt(SM); talk(kaala, 3); } },
        { at: 18.8, run: () => talk(selvam, 2) },
        { at: 20.6, run: () => kaala.walkTo(P(10, 0, -9)) },
        { at: 21.4, run: () => { selvam.lookAt(me); player.faceYaw = yawTo(me, SM); } },
        { at: 22.0, run: () => talk(selvam, 3.8) },
        { at: 26.4, run: () => player.talk(yawTo(me, SM), 2.4) },
        { at: 29.4, run: () => talk(selvam, 4.4) },
      ],
      fadeIn: 0,
      tick: (dt) => {
        kaala.update(dt);
        for (const a of pr.actors) a.update(dt);
      },
      end: () => {
        kaala.dispose();
        player.faceYaw = null;
        player.idleClip = 'idle';
        // Selvam goes back to his place under the neem.
        selvam.sit(scene, P(PRISON_SPOTS.friendSeat.x, PRISON_SPOTS.friendSeat.y + 0.06, PRISON_SPOTS.friendSeat.z), Math.PI / 2 + 0.5, 'sit_idle');
        this.c.flag(FLAGS.friend);
        this.busy = false;
        this.c.save();
      },
    });
  }

  private talkToSelvam() {
    const pr = this.prison!;
    const s = pr.selvam.root.getWorldPosition(v3());
    const p = this.c.player.position;
    this.c.player.talk(Math.atan2(s.x - p.x, s.z - p.z), 3);
    pr.selvam.play('sit_talk', { fade: 0.3 });
    window.setTimeout(() => pr.selvam.play('sit_idle', { fade: 0.5 }), 3500);
    this.c.say(SELVAM, SELVAM_TALK[pr.talks++ % SELVAM_TALK.length]);
  }

  private sleepInPrison() {
    const { director, player } = this.c;
    this.busy = true;
    player.forceAction('kneel', 1.0, 'kneel_idle');
    director.fadeTo(1, 1.4);
    window.setTimeout(() => {
      this.c.skipTo(6);
      this.c.rest();
      this.breakout.rested();
      player.forceAction('stand_up', 0.1, 'idle');
      director.caption('PUZHAL  ·  kaalai 6 mani, count');
      window.setTimeout(() => director.caption(null), 3500);
      director.fadeTo(0, 1.4);
      this.busy = false;
      this.c.save();
    }, 1800);
  }

  /** Out over the wall: the prison's people go (the buildings stay off the map, unseen). */
  private leavePrison() {
    for (const a of this.prison?.actors ?? []) a.dispose();
    this.prison = null;
    this.c.lamp.intensity = 0;
  }

  private light(at: THREE.Vector3, intensity: number, reach: number) {
    const lamp = this.c.lamp;
    lamp.position.copy(at);
    lamp.intensity = intensity;
    lamp.distance = reach;
  }
}

function inHours(hour: number) {
  return hour >= DINNER[0] && hour < DINNER[1];
}
