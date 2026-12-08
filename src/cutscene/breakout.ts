import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { Input } from '../core/input';
import type { Move, Target } from '../combat/melee';
import { KOYAMBEDU } from '../world/layout';
import { GANG_ORDER } from '../missions/storyMissions';
import { Actor } from './actor';
import type { Line, Shot } from './director';
import { P, PRISON_SPOTS } from './prison';
import type { CaseContext } from './caseStory';

type BreakoutContext = CaseContext;

/**
 * Prison, part two, then out (driven by caseStory.ts while he's in Puzhal):
 *  - three lessons with Selvam, one a day: fists + kicks on a gunny sack, the lathi on the sack,
 *    then sparring (block his punches with the right mouse, then land three blows on him);
 *  - the night after the last lesson: a riot in Barrack 4, Selvam takes him across the yard to a
 *    ladder behind the mess; one guard in the way (fight him); over the wall; outside, they split;
 *  - Koyambedu market before dawn with the police looking for him (2 stars). Once he's lost them:
 *    Sekar, Selvam's man at the market, takes him in. Start of the gangster life.
 * Saved as storyDone flags (BREAK_FLAGS).
 */
export const BREAK_FLAGS = { lesson: (n: number) => `jail_lesson${n}`, escaped: 'escaped', gang: 'gang_joined' };
const LESSONS = 3;
const TRAIN_HOURS = [6, 18] as const;
const RIOT_HOUR = 23;
const SACK = new THREE.Vector3(-11, 0, 6); // prison local
const TEACH_SPOT = new THREE.Vector3(-12.6, 0, 4.4);
const SPAR_SPOT = new THREE.Vector3(-9, 0, 9.5);
const LADDER = new THREE.Vector3(17.4, 0, 6.6); // against the east wall, behind the mess
const GUARD_POST = new THREE.Vector3(11.5, 0, 6.5);
const GUARD_HP = 3;
const GUARD_SEES = 7;
const PUNCH_EVERY = 2.0; // s between Selvam's / the guard's punches
const PUNCH_LANDS = 0.45; // s into the punch clip
const SEKAR_NEAR = 70;
const LESSON_LEAVE = 15; // m from the sack / Selvam: the lesson is called off

const SELVAM = 'Selvam';
const HERO = 'Dharmendran';
const SEKAR = 'Sekar';

const LESSON_TEXT = [
  { start: 'Kai, kaal. Saakku-va adi: kai (click) aaru thadavai, kaal (Q) moonu thadavai.', goal: (p: number, k: number) => `🥊 Lesson 1/3: hit the sack. Punches (click) ${p}/6 · kicks (Q) ${k}/3` },
  { start: 'Kambu. 1 amukki kambu edu, saakku-la aaru adi. Thol-la irundhu suthu.', goal: (s: number) => `🪵 Lesson 2/3: take the lathi (1) and hit the sack ${s}/6` },
  { start: 'Ippo ennoda. Naan adikka varren: thadu (right mouse pidi). Moonu thadavai thaduthutta, nee thirumbi adi.', goal: (b: number, h: number) => (b < 3 ? `🛡️ Lesson 3/3: block Selvam's punches (hold right mouse) ${b}/3` : `🥊 Lesson 3/3: now hit back ${h}/3`) },
];
const LESSON_DONE = [
  'Nalla adi. Kai-la balam irukku, kaal-la innum venum. Naalaiku kambu.',
  'Kambu un kaila pesudhu da. Naalaiku ennoda sandai.',
  'Podhum. Nee ready. ...Inniku raatri thoonga koodaadhu. Mat-la padu, naan vandhu koopidren.',
];
export const BREAK_TEXT = {
  missionTrain: (n: number) => `🔒 Puzhal. ${SELVAM} will teach you to fight: E by ${SELVAM} (lesson ${n}/3, ${TRAIN_HOURS[0]} am - 6 pm). One a day: sleep in between.`,
  missionWait: `🔒 Puzhal. Tonight: lie down on your mat in Barrack 6 and wait for ${SELVAM}.`,
  missionRiot: `🚨 Riot! Follow ${SELVAM} to the ladder behind the mess. Fight anyone in the way.`,
  missionLadder: '🚨 The ladder is behind the mess, against the east wall. E - climb.',
  missionLose: '🚔 You escaped. The police are searching Koyambedu: get out of the red circle.',
  missionSekar: `🔪 Find ${SEKAR}, Selvam's man, at the Koyambedu market gate.`,
  missionGang: `🔪 You're with ${SEKAR} now. Lie low; he'll call with work.`,
  missionBigJob: `🔪 ${SEKAR} has a big job coming. Stay out of the police's way.`,
  sekarCall: [SEKAR, 'Naalaiku call panren. Velai irukku. Police kannula padaadhe.'],
};

const RIOT_LINES: Line[] = [
  { at: 3.0, dur: 3.4, who: SELVAM, line: 'Dharma! Ezhundhiru. Ippo dhaan.', en: 'Dharma! Get up. It is now.' },
  { at: 6.8, dur: 4.6, who: SELVAM, line: 'Barrack 4-la sandai aarambichiduchu. Guards ellaam angae odaraanga.', en: "The fight's started in Barrack 4. The guards are all running there." },
  { at: 11.8, dur: 3.6, who: SELVAM, line: 'Mess pinnaadi oru yeni vachirukken. Ennoda vaa.', en: "I've left a ladder behind the mess. Come with me." },
];
const OVER_LINES: Line[] = [
  { at: 2.0, dur: 2.4, who: SELVAM, line: 'Kudhi! Seekiram!', en: 'Jump! Quick!' },
  { at: 7.2, dur: 5.0, who: SELVAM, line: 'Rendu perum ore pakkam ponaa rendu perum maattuvom. Nee Koyambedu pakkam po.', en: "If we both go the same way, we both get caught. You head for Koyambedu." },
  { at: 12.6, dur: 4.4, who: SELVAM, line: 'Market gate-la Sekar-nu oruthan irukkaan. En peru sollu.', en: "There's a man called Sekar at the market gate. Give him my name." },
  { at: 17.4, dur: 2.0, who: HERO, line: 'Neenga?', en: 'And you?' },
  { at: 19.8, dur: 3.4, who: SELVAM, line: 'Naan avangala en pinnaadi izhuthukkaren. Po da!', en: "I'll draw them after me. Go!" },
];
const SEKAR_LINES: Line[] = [
  { at: 1.6, dur: 3.2, who: HERO, line: 'Selvam anna anuppunaaru.', en: 'Selvam anna sent me.' },
  { at: 5.2, dur: 5.0, who: SEKAR, line: 'Selvam-a? ...Unna pathi kaalaila news-la paathen. Puzhal-la irundhu odi vandhavan.', en: "Selvam? ...I saw you on the news this morning. The one who ran from Puzhal." },
  { at: 10.6, dur: 5.0, who: SEKAR, line: 'Ippo unakku veedu illa, peru illa, velai illa. Police mattum dhaan unna theduraanga.', en: "No home now, no name, no job. Only the police are looking for you." },
  { at: 16.0, dur: 3.0, who: HERO, line: 'Naan enna pannanum?', en: 'What do I have to do?' },
  { at: 19.4, dur: 5.6, who: SEKAR, line: 'Auto otta theriyum-la? Indha ooru-la auto-kaaranai yaarum paakka maattaanga. Adhu dhaan namma velai.', en: "You can drive an auto, right? Nobody in this town looks twice at an auto driver. That's our work." },
  { at: 25.4, dur: 3.2, who: SEKAR, line: 'Inimel nee en aalu.', en: "From now on, you're one of mine." },
];

type Phase =
  | { kind: 'idle' }
  | { kind: 'lesson'; n: number; a: number; b: number; t: number; punchAt: number }
  | { kind: 'riot'; guard: Actor; hp: number; seen: boolean; t: number; punchAt: number; leg: number }
  | { kind: 'loose' };

const v = () => new THREE.Vector3();
const headOf = (o: THREE.Object3D) => () => o.getObjectByName('Head')!.getWorldPosition(v());
const yawTo = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(to.x - from.x, to.z - from.z);
const SACK_REF = { sack: true };
const at = (m: THREE.Mesh, x: number, y: number, z: number) => (m.position.set(x, y, z), m);

export class Breakout {
  private readonly c: BreakoutContext;
  private readonly selvam: () => Actor | null;
  private readonly leave: () => void;
  private phase: Phase = { kind: 'idle' };
  private trainedToday = false;
  private sack: THREE.Group | null = null;
  private sackSwing = 0;
  private ladder: THREE.Group | null = null;
  private sekar: Actor | null = null;
  private hour = 12;
  busy = false;
  readonly sekarSpot: THREE.Vector3;

  constructor(c: BreakoutContext, selvam: () => Actor | null, leave: () => void) {
    this.c = c;
    this.selvam = selvam;
    this.leave = leave;
    const m = KOYAMBEDU.market()[0];
    this.sekarSpot = new THREE.Vector3((m.x0 + m.x1) / 2 + 2.5, 0.05, m.z1 - 1.5);
  }

  private lessons() {
    let n = 0;
    while (n < LESSONS && this.c.has(BREAK_FLAGS.lesson(n + 1))) n++;
    return n;
  }

  /** A lesson or the riot is on (caseStory's own prompts stand aside). */
  get active() {
    return this.phase.kind === 'lesson' || this.phase.kind === 'riot';
  }

  /** Slept since the last lesson. */
  rested() {
    this.trainedToday = false;
  }

  mission(inPrison: boolean): string | null {
    const ph = this.phase;
    if (ph.kind === 'lesson') {
      const t = LESSON_TEXT[ph.n - 1];
      return ph.n === 1 ? t.goal(ph.a, ph.b) : ph.n === 2 ? (t.goal as (s: number) => string)(ph.a) : t.goal(ph.a, ph.b);
    }
    if (ph.kind === 'riot') return ph.hp > 0 ? BREAK_TEXT.missionRiot : BREAK_TEXT.missionLadder;
    if (inPrison) {
      if (!this.c.has('jail_friend')) return null;
      const n = this.lessons();
      return n < LESSONS ? BREAK_TEXT.missionTrain(n + 1) : BREAK_TEXT.missionWait;
    }
    if (!this.c.has(BREAK_FLAGS.escaped)) return null;
    if (this.c.has(BREAK_FLAGS.gang)) return GANG_ORDER.every((g) => this.c.has(g)) ? BREAK_TEXT.missionBigJob : BREAK_TEXT.missionGang;
    return this.c.wantedLevel() > 0 ? BREAK_TEXT.missionLose : BREAK_TEXT.missionSekar;
  }

  target(): { x: number; z: number; kind: 'drop' } | null {
    if (!this.c.has(BREAK_FLAGS.escaped) || this.c.has(BREAK_FLAGS.gang) || this.c.wantedLevel() > 0) return null;
    return { x: this.sekarSpot.x, z: this.sekarSpot.z, kind: 'drop' };
  }

  /** E prompts (prison: `inPrison`), or null to let caseStory decide. */
  prompt(hour: number, inPrison: boolean): string | null {
    const p = this.c.player.position;
    const near = (q: THREE.Vector3, r: number) => Math.hypot(p.x - q.x, p.z - q.z) < r;
    if (!inPrison) {
      if (this.sekar && !this.c.has(BREAK_FLAGS.gang) && near(this.sekar.position, 2.2)) return this.c.wantedLevel() > 0 ? 'Lose the police first' : `E - Talk to ${SEKAR}`;
      return null;
    }
    if (this.phase.kind === 'riot') return near(P(LADDER.x, 0, LADDER.z), 2.4) && this.phase.hp <= 0 ? 'E - Climb the ladder' : null;
    if (this.phase.kind === 'lesson' || !this.c.has('jail_friend')) return null;
    const n = this.lessons();
    const s = this.selvam();
    if (n < LESSONS && s && near(s.root.getWorldPosition(v()), 1.8)) {
      if (this.trainedToday) return null; // caseStory's talk prompt
      return hour >= TRAIN_HOURS[0] && hour < TRAIN_HOURS[1] ? `E - Train with ${SELVAM} (lesson ${n + 1}/3)` : null;
    }
    if (n >= LESSONS && near(P(PRISON_SPOTS.mat.x, 0, PRISON_SPOTS.mat.z), 1.6)) return 'E - Lie down and wait for Selvam';
    return null;
  }

  /** The sack (in a lesson) and the guard (in the riot) can be hit. */
  targets(): Target<object>[] {
    const ph = this.phase;
    if (ph.kind === 'lesson' && ph.n < 3 && this.sack) return [{ p: P(SACK.x, 0, SACK.z), ref: SACK_REF }];
    if (ph.kind === 'lesson' && ph.n === 3 && ph.a >= 3 && this.selvam()) return [{ p: this.selvam()!.position, ref: this.selvam()! }];
    if (ph.kind === 'riot' && ph.hp > 0) return [{ p: ph.guard.position, ref: ph.guard }];
    return [];
  }

  /** A melee blow landed on one of ours. False = not ours. */
  struck(ref: unknown, move: Move): boolean {
    const ph = this.phase;
    if (ref === SACK_REF && ph.kind === 'lesson') {
      this.sackSwing = 1;
      if (ph.n === 1 && move === 'punch') ph.a = Math.min(6, ph.a + 1);
      if (ph.n === 1 && move === 'kick') ph.b = Math.min(3, ph.b + 1);
      if (ph.n === 2 && move === 'swing') ph.a = Math.min(6, ph.a + 1);
      if ((ph.n === 1 && ph.a >= 6 && ph.b >= 3) || (ph.n === 2 && ph.a >= 6)) this.endLesson(ph.n);
      return true;
    }
    if (ph.kind === 'lesson' && ref === this.selvam()) {
      this.selvam()!.play('hit_react', { once: true, then: 'idle', restart: true });
      if (++ph.b >= 3) this.endLesson(3);
      return true;
    }
    if (ph.kind === 'riot' && ref === ph.guard) {
      ph.hp--;
      ph.seen = true;
      if (ph.hp > 0) ph.guard.play('hit_react', { once: true, then: 'idle', restart: true });
      else {
        ph.guard.walkTo(ph.guard.position.clone());
        ph.guard.play('death', { once: true });
        this.c.say(SELVAM, 'Sabaash! Yeni-ku vaa, seekiram!');
      }
      return true;
    }
    return false;
  }

  update(dt: number, input: Input, hour: number, inPrison: boolean, ready: boolean) {
    this.hour = hour;
    const ph = this.phase;
    if (ph.kind === 'lesson' && this.wandered(ph.n)) return false;
    if (this.sack) {
      this.sackSwing = Math.max(0, this.sackSwing - dt * 1.5);
      this.sack.rotation.x = Math.sin(this.sackSwing * 9) * 0.35 * this.sackSwing;
    }
    if (ph.kind === 'lesson' && ph.n === 3 && ph.a < 3) this.spar(ph, dt);
    if (ph.kind === 'riot') this.riot(ph, dt);
    if (!inPrison) this.street(dt);
    if (!ready || this.busy || !input.wasPressed('KeyE')) return false;
    const pr = this.prompt(hour, inPrison);
    if (!pr?.startsWith('E - ')) return false;
    if (pr.startsWith('E - Train')) this.startLesson(this.lessons() + 1);
    else if (pr.startsWith('E - Lie')) this.riotScene(hour);
    else if (pr.startsWith('E - Climb')) this.overTheWall();
    else if (pr.startsWith(`E - Talk to ${SEKAR}`)) this.meetSekar();
    return true; // the key press was ours
  }

  // ------------------------------------------------------------------------------------------
  // Lessons
  // ------------------------------------------------------------------------------------------

  private startLesson(n: number) {
    const s = this.selvam()!;
    this.sack ??= this.buildSack();
    const spot = n === 3 ? SPAR_SPOT : TEACH_SPOT;
    s.standAt(this.c.scene, P(spot.x, 0, spot.z), yawTo(spot, n === 3 ? spot.clone().add(new THREE.Vector3(0, 0, -1)) : SACK));
    if (n === 3) s.lookAt(this.c.player.position);
    this.phase = { kind: 'lesson', n, a: 0, b: 0, t: 0, punchAt: PUNCH_EVERY };
    this.c.say(SELVAM, LESSON_TEXT[n - 1].start);
  }

  /** Walked off mid-lesson: Selvam calls it off (the mess and the mat must not stay locked). */
  private wandered(n: number) {
    const s = this.selvam();
    const at = n === 3 && s ? s.position : P(SACK.x, 0, SACK.z);
    const p = this.c.player.position;
    if (Math.hypot(p.x - at.x, p.z - at.z) < LESSON_LEAVE) return false;
    this.phase = { kind: 'idle' };
    this.c.say(SELVAM, 'Ennada, paadhila poitta? Saringa, appram vaa. Ange dhaan irupen.');
    s?.sit(this.c.scene, P(PRISON_SPOTS.friendSeat.x, PRISON_SPOTS.friendSeat.y + 0.06, PRISON_SPOTS.friendSeat.z), Math.PI / 2 + 0.5, 'sit_idle');
    return true;
  }

  /** Arrested after the escape, before Sekar took him in: back to Puzhal (the flag goes, the lessons stay). */
  recapture() {
    if (!this.c.has(BREAK_FLAGS.escaped) || this.c.has(BREAK_FLAGS.gang)) return false;
    this.c.unflag(BREAK_FLAGS.escaped);
    this.phase = { kind: 'idle' };
    this.sekar?.dispose();
    this.sekar = null;
    return true;
  }

  private endLesson(n: number) {
    this.c.flag(BREAK_FLAGS.lesson(n));
    this.trainedToday = true;
    this.phase = { kind: 'idle' };
    this.c.say(SELVAM, LESSON_DONE[n - 1]);
    this.c.sound.coin();
    const s = this.selvam()!;
    window.setTimeout(() => s.sit(this.c.scene, P(PRISON_SPOTS.friendSeat.x, PRISON_SPOTS.friendSeat.y + 0.06, PRISON_SPOTS.friendSeat.z), Math.PI / 2 + 0.5, 'sit_idle'), 2500);
    this.c.save();
  }

  /** Lesson 3: Selvam throws a punch every PUNCH_EVERY s; hold the right mouse to block it. */
  private spar(ph: Extract<Phase, { kind: 'lesson' }>, dt: number) {
    const s = this.selvam()!;
    const me = this.c.player.position;
    s.lookAt(me);
    const d = Math.hypot(me.x - s.position.x, me.z - s.position.z);
    if (d > 2.2) {
      ph.punchAt = PUNCH_EVERY; // come here first
      return;
    }
    ph.punchAt -= dt;
    if (ph.punchAt <= 0 && ph.t === 0) {
      s.play('punch', { once: true, then: 'idle', restart: true });
      ph.t = PUNCH_LANDS;
    }
    if (ph.t > 0 && (ph.t -= dt) <= 0) {
      ph.t = 0;
      ph.punchAt = PUNCH_EVERY;
      if (this.c.player.blocking) {
        ph.a++;
        this.c.sound.hit('kick');
        if (ph.a === 3) this.c.say(SELVAM, 'Nalla thadupu! Ippo nee adi. Moonu adi.');
      } else {
        this.c.player.forceAction('hit_react', 0.8, 'idle');
        this.c.sound.hit('punch');
        this.c.say(SELVAM, 'Thadu da! Right mouse pidichukko.');
      }
    }
  }

  private buildSack() {
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 1 });
    const jute = new THREE.MeshStandardMaterial({ color: 0xa88a5a, roughness: 1 });
    const frameG = new THREE.Group();
    for (const s of [-1, 1]) frameG.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.5, 0.12), wood), s * 0.9, 1.25, 0));
    frameG.add(at(new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.12, 0.12), wood), 0, 2.45, 0));
    frameG.position.copy(P(SACK.x, 0, SACK.z - 0.05));
    this.c.scene.add(frameG);
    const bag = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.95, 10), jute);
    bag.position.y = -1.0;
    const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.55, 4), wood);
    rope.position.y = -0.28;
    g.add(bag, rope);
    g.position.copy(P(SACK.x, 2.4, SACK.z));
    for (const m of [...frameG.children, bag]) m.castShadow = true;
    this.c.scene.add(g);
    // Solid, so a flying kick stops at it instead of sailing through.
    const at0 = P(SACK.x, 1.45, SACK.z);
    // Kinematic like the NPCs: blocks the body, but the melee wall check (which skips kinematic) sees through it.
    const body = this.c.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at0.x, at0.y, at0.z));
    this.c.world.createCollider(RAPIER.ColliderDesc.cylinder(0.5, 0.26), body);
    return g;
  }

  // ------------------------------------------------------------------------------------------
  // The riot and the escape
  // ------------------------------------------------------------------------------------------

  private riotScene(hour: number) {
    const { director, player, sound, scene } = this.c;
    const s = this.selvam()!;
    this.busy = true;
    if (hour >= 3 && hour < RIOT_HOUR) this.c.skipTo(RIOT_HOUR); // after midnight: the riot starts now
    const h = Math.floor(hour >= 3 && hour < RIOT_HOUR ? RIOT_HOUR : hour) % 12 || 12;
    const mat = P(PRISON_SPOTS.mat.x, 0, PRISON_SPOTS.mat.z);
    const door = P(PRISON_SPOTS.barrackDoor.x, 0, PRISON_SPOTS.barrackDoor.z);
    const heroHead = headOf(player.model);
    const seHead = headOf(s.root);
    const shots: Shot[] = [
      { at: 0, dur: 6.6, from: { pos: mat.clone().add(new THREE.Vector3(1.6, 1.4, 1.8)), look: () => heroHead(), fov: 46 }, to: { pos: mat.clone().add(new THREE.Vector3(1.3, 1.2, 1.5)), look: () => seHead(), fov: 40 }, sway: 0.6 },
      { at: 6.6, dur: 5.2, from: { pos: () => heroHead().add(new THREE.Vector3(0.4, 0.05, 0.6)), look: seHead, fov: 32 }, to: { pos: () => heroHead().add(new THREE.Vector3(0.35, 0.05, 0.5)), look: seHead, fov: 28 }, focus: seHead, focusRange: 1.2 },
      { at: 11.8, dur: 4.4, from: { pos: door.clone().add(new THREE.Vector3(-3, 1.9, -4)), look: () => seHead(), fov: 46 }, to: { pos: door.clone().add(new THREE.Vector3(-2.4, 1.7, -3.4)), look: () => seHead(), fov: 42 }, sway: 0.8 },
    ];
    director.play({
      length: 16.2,
      shots,
      lines: RIOT_LINES,
      cues: [
        {
          at: 0, run: () => {
            director.fadeTo(1, 0);
            player.placeAt(mat, Math.PI / 2);
            player.forceAction('kneel_idle', 2.5, 'idle');
            s.standAt(scene, door.clone().add(new THREE.Vector3(0, 0, 1)), Math.PI);
            s.walkTo(mat.clone().add(new THREE.Vector3(0.9, 0, 0.9)), yawTo(mat.clone().add(new THREE.Vector3(0.9, 0, 0.9)), mat));
            director.caption(`PUZHAL  ·  raatri ${h} mani`);
            director.fadeTo(0, 1.2);
            sound.siren(10);
          },
        },
        { at: 3.0, run: () => s.play('talk', { fade: 0.3 }) },
        { at: 4.5, run: () => director.caption(null) },
        { at: 6.8, run: () => s.play('point', { once: true, then: 'idle' }) },
        { at: 11.4, run: () => { s.walkTo(door.clone().add(new THREE.Vector3(1, 0, 2))); player.walkTo(door.clone().add(new THREE.Vector3(0, 0, 1.2))); } },
        { at: 14.5, run: () => sound.siren(6) },
      ],
      fadeIn: 0.01,
      end: () => {
        player.walkTo(null);
        player.placeAt(door.clone().add(new THREE.Vector3(0, 0, 1.2)), 0);
        this.c.cam.yaw = Math.PI;
        s.place(door.clone().add(new THREE.Vector3(1, 0, 2)), 0);
        s.walkTo(P(8, 0, 4));
        const guard = new Actor(scene, this.c.npcs.get('police')!, { name: 'Guard', seed: 'riot-guard', height: 1.74 });
        guard.place(P(GUARD_POST.x, 0, GUARD_POST.z), -Math.PI / 2);
        guard.play('idle', { fade: 0 });
        this.ladder ??= this.buildLadder();
        this.phase = { kind: 'riot', guard, hp: GUARD_HP, seen: false, t: 0, punchAt: 1, leg: 0 };
        director.fadeTo(0, 0.6);
        this.busy = false;
      },
    });
  }

  /** The playable run across the yard: Selvam leads, a guard comes for him. */
  private riot(ph: Extract<Phase, { kind: 'riot' }>, dt: number) {
    const s = this.selvam()!;
    const g = ph.guard;
    g.update(dt); // (Selvam is one of caseStory's prison actors: it ticks him)
    if (ph.leg === 0 && !s.walking) {
      ph.leg = 1;
      s.walkTo(P(LADDER.x - 0.8, 0, LADDER.z + 1.2), -Math.PI / 2);
    }
    const me = this.c.player.position;
    if (ph.hp <= 0) return;
    const d = Math.hypot(me.x - g.position.x, me.z - g.position.z);
    if (!ph.seen && d < GUARD_SEES) {
      ph.seen = true;
      this.c.say('Guard', 'Ei! Nillu! Engae poreenga?');
      this.c.sound.siren(3);
    }
    if (!ph.seen) return;
    g.lookAt(me);
    if (d > 1.3) {
      if (!g.walking || ph.punchAt <= 0) g.walkTo(me.clone().setY(0));
      ph.punchAt = 0.8;
      return;
    }
    if (g.walking) g.walkTo(g.position.clone());
    ph.punchAt -= dt;
    if (ph.punchAt <= 0 && ph.t === 0) {
      g.play('punch', { once: true, then: 'idle', restart: true });
      ph.t = PUNCH_LANDS;
    }
    if (ph.t > 0 && (ph.t -= dt) <= 0) {
      ph.t = 0;
      ph.punchAt = PUNCH_EVERY;
      if (this.c.player.blocking) this.c.sound.hit('kick');
      else {
        this.c.player.forceAction('hit_react', 0.8, 'idle');
        this.c.sound.hit('punch');
      }
    }
  }

  private buildLadder() {
    const g = new THREE.Group();
    const bamboo = new THREE.MeshStandardMaterial({ color: 0x9c8350, roughness: 1 });
    for (const s of [-1, 1]) g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 7.6, 6), bamboo), s * 0.25, 3.8, 0));
    for (let y = 0.3; y < 7.4; y += 0.4) g.add(at(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 5).rotateZ(Math.PI / 2), bamboo), 0, y, 0));
    g.position.copy(P(LADDER.x, 0, LADDER.z));
    g.rotation.set(0, Math.PI / 2, 0);
    g.rotateX(-0.12); // leaning on the wall
    this.c.scene.add(g);
    return g;
  }

  private overTheWall() {
    const { director, player, sound } = this.c;
    const ph = this.phase as Extract<Phase, { kind: 'riot' }>;
    const s = this.selvam()!;
    this.busy = true;
    const out = P(21, 0, LADDER.z);
    const sOut = P(22.2, 0, LADDER.z - 1);
    const heroHead = headOf(player.model);
    const seHead = headOf(s.root);
    const mid = () => heroHead().lerp(seHead(), 0.5);
    const shots: Shot[] = [
      { at: 0, dur: 6.4, from: { pos: P(28, 1.2, LADDER.z + 5), look: P(18.6, 6.5, LADDER.z), fov: 46 }, to: { pos: P(27, 1.0, LADDER.z + 4), look: () => mid(), fov: 44 }, sway: 0.7 },
      { at: 6.4, dur: 10.8, from: { pos: () => heroHead().add(new THREE.Vector3(-0.5, 0.05, 0.7)), look: seHead, fov: 32 }, to: { pos: () => heroHead().add(new THREE.Vector3(-0.45, 0.05, 0.6)), look: seHead, fov: 28 }, focus: seHead, focusRange: 1.2 },
      { at: 17.2, dur: 2.4, from: { pos: () => seHead().add(new THREE.Vector3(0.4, 0.05, 0.7)), look: heroHead, fov: 30 }, to: { pos: () => seHead().add(new THREE.Vector3(0.35, 0.05, 0.6)), look: heroHead, fov: 28 }, focus: heroHead, focusRange: 1.2 },
      { at: 19.6, dur: 6.4, from: { pos: () => mid().add(new THREE.Vector3(-3, 0.6, 2)), look: () => seHead(), fov: 40 }, to: { pos: () => mid().add(new THREE.Vector3(-3.5, 1.2, 2.5)), look: () => seHead(), fov: 46 } },
    ];
    director.play({
      length: 26,
      shots,
      lines: OVER_LINES,
      cues: [
        {
          at: 0, run: () => {
            director.fadeTo(1, 0);
            ph.guard.dispose();
            player.placeAt(P(19.2, 0, LADDER.z + 0.5), Math.PI / 2);
            s.place(sOut, -Math.PI / 2);
            director.fadeTo(0, 0.8);
            sound.siren(8);
          },
        },
        { at: 2.0, run: () => s.play('talk', { fade: 0.3 }) },
        { at: 3.2, run: () => { player.walkTo(out); sound.dogBark(0.8); } },
        { at: 7.2, run: () => { player.walkTo(null); player.faceYaw = yawTo(out, sOut); s.lookAt(out); s.play('talk', { fade: 0.3 }); } },
        { at: 17.4, run: () => { s.play('idle', { fade: 0.4 }); player.talk(yawTo(out, sOut), 1.8); } },
        { at: 19.8, run: () => s.play('point', { once: true, then: 'idle' }) },
        { at: 22.4, run: () => { s.walkTo(P(32, 0, LADDER.z - 12)); sound.dogBark(1); } },
        { at: 24.6, run: () => director.fadeTo(1, 1.2) },
      ],
      fadeIn: 0.01,
      end: () => {
        player.walkTo(null); // skipped mid-walk: no scripted walk left running
        player.faceYaw = null;
        if (this.ladder) this.c.scene.remove(this.ladder);
        this.ladder = null;
        this.phase = { kind: 'loose' };
        this.c.flag(BREAK_FLAGS.escaped);
        this.leave(); // caseStory tears the prison down (Selvam with it)
        // Koyambedu market before dawn, off the back of a vegetable lorry.
        if (this.hour >= 22 || this.hour < 4.5) this.c.skipTo(4.5); // never a whole day on
        this.c.rest(); // dozed in the back of the lorry: fresh legs for the chase
        const m = KOYAMBEDU.market()[0];
        const at = new THREE.Vector3((m.x0 + m.x1) / 2 - 6, 0.3, m.z1 + 2.5);
        player.placeAt(at, Math.PI);
        this.c.cam.yaw = 0;
        director.caption('KOYAMBEDU  ·  vidiyar kaalai 4:30');
        window.setTimeout(() => director.caption(null), 4000);
        director.fadeTo(0, 1.4);
        this.c.hunted(at.x, at.z);
        this.c.message('News', 'Puzhal siraiyil kalavaram: iru kaidhigal thappi oottam. Police theeviram thedal.');
        this.busy = false;
        this.c.save();
      },
    });
  }

  // ------------------------------------------------------------------------------------------
  // Outside: Sekar
  // ------------------------------------------------------------------------------------------

  private street(dt: number) {
    if (!this.c.has(BREAK_FLAGS.escaped) || this.busy) return;
    const want = !this.c.has(BREAK_FLAGS.gang) && this.c.player.position.distanceTo(this.sekarSpot) < SEKAR_NEAR;
    if (want && !this.sekar) {
      this.sekar = new Actor(this.c.scene, this.c.npcs.get('sfSuit')!, { name: SEKAR, seed: 'sekar-koyambedu', height: 1.72 });
      this.sekar.place(this.sekarSpot, 0);
      this.sekar.play('idle', { fade: 0 });
      this.c.quiet({ x: this.sekarSpot.x, z: this.sekarSpot.z, r: 2 });
    } else if (!want && this.sekar) {
      this.sekar.dispose();
      this.sekar = null;
      this.c.quiet(null);
    }
    this.sekar?.update(dt);
  }

  private meetSekar() {
    const { director, player, sound } = this.c;
    const sk = this.sekar!;
    this.busy = true;
    this.c.dismount();
    const me = this.sekarSpot.clone().add(new THREE.Vector3(0, 0, 1.3));
    const heroHead = headOf(player.model);
    const skHead = headOf(sk.root);
    const over = (a: () => THREE.Vector3, side: number) => () => a().add(new THREE.Vector3(0.45 * side, 0.05, 0));
    const shots: Shot[] = [
      { at: 0, dur: 5.2, from: { pos: () => skHead().add(new THREE.Vector3(2.6, 0.4, 2.2)), look: () => heroHead().lerp(skHead(), 0.5), fov: 42 }, to: { pos: () => skHead().add(new THREE.Vector3(2.2, 0.3, 1.9)), look: () => heroHead().lerp(skHead(), 0.5), fov: 38 }, sway: 0.4 },
      { at: 5.2, dur: 10.8, from: { pos: () => over(heroHead, 1)().add(new THREE.Vector3(0, 0, 0.5)), look: skHead, fov: 30 }, to: { pos: () => over(heroHead, 1)().add(new THREE.Vector3(0, 0, 0.4)), look: skHead, fov: 26 }, focus: skHead, focusRange: 1.2 },
      { at: 16.0, dur: 3.4, from: { pos: () => over(skHead, -1)().add(new THREE.Vector3(0, 0, -0.5)), look: heroHead, fov: 30 }, to: { pos: () => over(skHead, -1)().add(new THREE.Vector3(0, 0, -0.4)), look: heroHead, fov: 27 }, focus: heroHead, focusRange: 1.2 },
      { at: 19.4, dur: 9.2, from: { pos: () => over(heroHead, 1)().add(new THREE.Vector3(0, 0, 0.5)), look: skHead, fov: 28 }, to: { pos: () => over(heroHead, 1)().add(new THREE.Vector3(0, 0, 0.4)), look: skHead, fov: 24 }, focus: skHead, focusRange: 1.2 },
      { at: 28.6, dur: 5.4, from: { pos: () => heroHead().lerp(skHead(), 0.5).add(new THREE.Vector3(3, 0.5, 0.6)), look: () => heroHead().lerp(skHead(), 0.5), fov: 40 }, to: { pos: () => heroHead().lerp(skHead(), 0.5).add(new THREE.Vector3(6, 2.4, 1)), look: () => heroHead().lerp(skHead(), 0.5), fov: 46 } },
    ];
    const talk = (s: number) => {
      sk.play('talk', { fade: 0.3 });
      window.setTimeout(() => sk.play('idle', { fade: 0.5 }), s * 1000);
    };
    director.play({
      length: 34,
      shots,
      lines: SEKAR_LINES,
      cues: [
        { at: 0, run: () => { player.placeAt(me, Math.PI); player.faceYaw = Math.PI; sk.lookAt(me); sound.score(true); } },
        { at: 1.6, run: () => player.talk(Math.PI, 3) },
        { at: 5.2, run: () => talk(4.8) },
        { at: 10.6, run: () => talk(4.8) },
        { at: 16.0, run: () => player.talk(Math.PI, 2.6) },
        { at: 19.4, run: () => talk(5.4) },
        { at: 25.4, run: () => sk.play('point', { once: true, then: 'idle' }) },
        { at: 29.0, run: () => director.showTitle('ROWDY', 'ரவுடி', 'Part two') },
        { at: 33.0, run: () => director.showTitle(null) },
      ],
      fadeIn: 0.6,
      tick: (dt) => sk.update(dt),
      end: () => {
        player.faceYaw = null;
        sound.score(false);
        this.c.flag(BREAK_FLAGS.gang);
        sk.dispose();
        this.sekar = null;
        this.c.quiet(null);
        this.c.message(BREAK_TEXT.sekarCall[0], BREAK_TEXT.sekarCall[1]);
        this.busy = false;
        this.c.save();
      },
    });
  }
}

