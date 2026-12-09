import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { CharacterAsset, NpcModelId } from '../characters/catalog';
import type { Sound } from '../audio/sound';
import type { PlayerController } from '../player/controller';
import type { FollowCamera } from '../player/camera';
import { policeModel } from '../vehicles/models';
import { SIDEWALK_HEIGHT, X_LINES, Z_LINES, roadHalf } from '../world/layout';
import type { Input } from '../core/input';
import { buildStationRooms, L, R, SPOTS } from './stationRooms';
import { buildCourt, courtScene, K, lakshmiAsset, type Choices } from './court';
import { Actor } from './actor';
import type { CutScene, Director, Line, Shot } from './director';

/**
 * The day after the burial (cutscene/lastRide.ts): Murugesan's wife reported him missing, his
 * last ride was booked to Dharmendran's auto in the ride app, and the estate gate CCTV has the
 * dented auto at the junction. Around noon a police jeep finds Dharma wherever he is (the scene
 * starts on black and puts him on the nearest pavement), the inspector questions him and he's
 * taken in. At Mylapore Police Station: the interrogation room (he lies, cutscene), then a night in
 * the lock-up you play (cellmate Kuppan, the constable's tiffin, chithappa brings advocate Lakshmi
 * to the bars, sleep on the bench), then the bail hearing (court.ts, two choices) and Lakshmi at
 * the station gate. The rooms are built off the map (stationRooms.ts, court.ts).
 */

// --- When
/** The arrest comes at or after this game hour on the day after the burial. */
export const ARREST_HOUR = 12;
export const NEWS_HOUR = 9; // the news of a missing man
export const CALL_HOUR = 11; // a call from an unknown number
// --- The street
const JEEP_RUN = 34; // m the jeep drives in
const JEEP_ARRIVE = 4.2; // s
const QUIET_R = 28;
// --- The lock-up night (playable)
const CELL_HOUR = 19; // the clock after the interrogation
const FOOD_AFTER = 25; // s in the cell before the constable brings food
const VISIT_AFTER = 5; // s after eating, chithappa and Lakshmi come
const COURT_HOUR = 10.5; // next morning
const NEAR = 1.3; // m to use something (E)
const MEAL_ENERGY = 45;

const INSPECTOR = 'Inspector Rajasekar';
const CONSTABLE = 'Constable';
const HERO = 'Dharmendran';
const CHITHAPPA = { name: 'Chithappa', model: 'sfPattern' as NpcModelId, hair: 0x9a948c, height: 1.66 };
const LAKSHMI = { name: 'Lakshmi', height: 1.62 };

/** Phone lines before the arrest, and after. */
export const ARREST_MESSAGES = {
  news: ['📰 Chennai News', 'Perungudi: Night shift worker Murugesan (38) nethu raatri veedu thirumbala. Kudumbam police-la pugaar. Thagaval therinjaa 100-ku call pannunga.'],
  call: ['📞 Unknown number', 'Missed call (3)'],
  lakshmi: ['Lakshmi (Advocate)', 'Dharma, inniku raatri 7 manikku Thinnai Cafe (Mylapore)-la paappom. Case pathi pesanum. Ellaathaiyum. Late aagaadheenga.'],
};
export const CASE_MISSION = '⚖️ Out on bail: stay in Chennai. Lakshmi will call about the trial.';

const STREET_LINES: Line[] = [
  { at: 5.4, dur: 1.6, who: INSPECTOR, line: 'Dharmendran?', en: 'Dharmendran?' },
  { at: 7.1, dur: 1.8, who: HERO, line: 'Aama sir... enna?', en: "Yes sir... what's this?" },
  { at: 9.2, dur: 4.4, who: INSPECTOR, line: 'Nethu raatri Murugesan-nu oru aal un auto-la ponaaru. Avaru veedu pogala.', en: "Last night a man called Murugesan rode in your auto. He never got home." },
  { at: 13.8, dur: 4.8, who: INSPECTOR, line: 'Ride app-la avaroda kadaisi booking unnodadhu. Estate gate CCTV-la un auto. Front muzhusa nasungi.', en: "His last booking in the ride app was yours. The estate gate CCTV has your auto. The whole front smashed in." },
  { at: 18.9, dur: 3.2, who: HERO, line: 'Sir... naan avara drop pannitten. Sathiyama.', en: "Sir... I dropped him off. I swear." },
  { at: 22.3, dur: 2.6, who: INSPECTOR, line: 'Adha station-la sollu. Vaa.', en: 'Tell it at the station. Come.' },
];
const ROOM_LINES: Line[] = [
  { at: 2.5, dur: 3.0, who: INSPECTOR, line: 'Sollu. Nethu raatri enna nadandhuchu?', en: 'Talk. What happened last night?' },
  { at: 6.0, dur: 4.0, who: HERO, line: 'Sir, avara Perungudi kaadu road-la drop pannitten. Avaru nadandhu poittaaru.', en: 'Sir, I dropped him on the Perungudi forest road. He walked off.' },
  { at: 10.6, dur: 4.4, who: INSPECTOR, line: 'Poi! Un auto front muzhusa nasungi irukku. Lorry adicha maadhiri-nu mechanic sollittaan.', en: "Liar! Your auto's front is smashed in. The mechanic says it's like a lorry hit it." },
  { at: 15.4, dur: 3.4, who: HERO, line: '...Oru naai kuruke vandhuchu sir. Pole-la idichitten.', en: '...A dog ran out, sir. I hit a pole.' },
  { at: 19.4, dur: 5.0, who: INSPECTOR, line: 'Avaru pondaati station vaasal-la azhudhuttu irukka. Ezhu vayasu ponnu, birthday-ku appa-va thedudhu.', en: "His wife is crying outside the station. A seven-year-old girl is looking for her appa on her birthday." },
  { at: 25.2, dur: 3.6, who: INSPECTOR, line: 'Body kedaikra varaikkum nee inga dhaan.', en: "Until the body turns up, you stay here." },
];
const CELL_LINES: Line[] = [
  { at: 3.2, dur: 2.6, who: CHITHAPPA.name, line: 'Dharma... enna da idhu?', en: 'Dharma... what is all this?' },
  { at: 6.2, dur: 2.6, who: HERO, line: 'Chithappa... naan onnum pannala.', en: "Chithappa... I didn't do anything." },
  { at: 9.2, dur: 4.6, who: CHITHAPPA.name, line: 'Unakkaga oru advocate kootittu vandhirukken. Lakshmi. Nermaiyaanavanga, nalla ponnu.', en: "I've brought you an advocate. Lakshmi. She's honest, a good person." },
  { at: 14.2, dur: 3.6, who: LAKSHMI.name, line: 'Vanakkam Dharmendran. Naan Lakshmi. Unga case naan paakkaren.', en: "Vanakkam, Dharmendran. I'm Lakshmi. I'll take your case." },
  { at: 18.2, dur: 5.4, who: LAKSHMI.name, line: 'Onnu mattum. Mathavanga kitta enna venumnaalum sollunga. Aana enkitta... unmaiya mattum.', en: 'Just one thing. Tell everyone else whatever you like. But me... only the truth.' },
  { at: 24.2, dur: 2.0, who: HERO, line: '...Sari.', en: '...All right.' },
  { at: 26.8, dur: 4.6, who: LAKSHMI.name, line: 'Naalaiku kaalaila magistrate munnaadi bail hearing. Body illaama avanga onnum panna mudiyaadhu... ippo-ku.', en: "Tomorrow morning there's a bail hearing before the magistrate. Without a body they can't do anything... for now." },
];
/** Outside the court: what Lakshmi says depends on what he said inside. */
function gateLines(c: Choices): Line[] {
  const first: [string, string] = c.first === 'almost'
    ? ['Ulla enna solla vandheenga? ...Ippo vendaam. Aana enkitta sollanum. Seekiram.', 'What were you about to say in there? ...Not now. But you will tell me. Soon.']
    : c.first === 'lie' || c.second === 'home'
      ? ['Court-la poi sonneenga. PP adha pidichittaan. Adutha vaati enkitta kettuttu pesunga.', 'You lied in court. The PP caught it. Next time, ask me before you speak.']
      : ['Nalla irundheenga ulla. Amaidhi dhaan namakku ippo paadhukaappu.', 'You did well in there. Silence is what protects us now.'];
  return [
    { at: 2.4, dur: 4.6, who: LAKSHMI.name, line: first[0], en: first[1] },
    { at: 7.4, dur: 4.6, who: LAKSHMI.name, line: 'Bail kedachiduchu. Aana case mudiyala. Chennai vittu pogaadheenga, yaar kittayum pesaadheenga.', en: "You're out on bail. But the case isn't over. Don't leave Chennai, don't talk to anyone." },
    { at: 12.4, dur: 4.0, who: LAKSHMI.name, line: 'Naan unga pakkam irukken. Aana enkitta mattum... poi sollaadheenga.', en: "I'm on your side. Just don't... lie to me." },
    { at: 16.8, dur: 4.4, who: LAKSHMI.name, line: 'Inniku raatri ezhu manikku Thinnai Cafe-la paappom. Appo ellaathaiyum sollunga.', en: "Meet me at Thinnai Cafe at seven tonight. Tell me everything then." },
  ];
}
const CAPTION_STREET = 'MADHIYAM 12:15  ·  adutha naal';
const CAPTION_STATION = 'MYLAPORE POLICE STATION';

/** The cellmate: an old hand at the lock-up. */
const CELLMATE = { name: 'Kuppan', model: 'sfTee' as NpcModelId, seed: 'cellmate-kuppan' };
const CELLMATE_LINES = [
  'Pudhusa? Enna case? ...Sollaadha. Inga yaarum unmaiya solla maattaanga.',
  'Naan Kuppan. Moonu vaati ulla vandhaachu. Jail-a vida idhu palace da.',
  'Lawyer irukkaa? Irundhaa nee lucky. Enakku yaarum varala.',
  'Constable Murthy nalla aalu. Raatri saapadu kudupaaru. Kettu vaangikko.',
  'Thoongu da. Kaalaila court. Mugatha paavama vechikko, magistrate paappaaru.',
];
const CONSTABLE_FOOD = 'Saapadu. Saapdu, kaalaila court irukku.';
const CHITHAPPA_CALL = 'Dharma! Dharma, inga vaa...';

export interface ArrestContext {
  scene: THREE.Scene;
  world: RAPIER.World;
  director: Director;
  player: PlayerController;
  cam: FollowCamera;
  sound: Sound;
  hero: CharacterAsset;
  npcs: Map<NpcModelId, CharacterAsset>;
  /** Out of any vehicle, on foot (auto or stolen / owned one). */
  dismount: () => void;
  skipTo: (hours: number, laterOnly?: boolean) => void;
  quiet: (at: { x: number; z: number; r: number } | null) => void;
  hushTraffic: (at: { x: number; z: number; r: number } | null) => void;
  /** The station gate where you come out (feet, facing yaw). */
  gate: { at: THREE.Vector3; yaw: number };
  /** The lock-up's food. */
  eat: (energy: number) => void;
  /** Slept on the bench. */
  rest: () => void;
  /** Player-facing text (who, line) in the HUD. */
  say: (who: string, line: string) => void;
  /** One light for the off-map rooms, always in the scene (toggling a light recompiles every shader). */
  lamp: THREE.PointLight;
  /** All done: out on bail (save it, messages); flags = what he said in court. */
  done: (flags: string[]) => void;
}

const v3 = () => new THREE.Vector3();

type CellStage = 'wait' | 'food' | 'eating' | 'fed' | 'visit' | 'sleep' | 'asleep'; // eating / asleep: a delayed action is running (no second E)

export class Arrest {
  private readonly c: ArrestContext;
  running = false;
  /** The playable night in the lock-up (null outside it). */
  private cell: {
    stage: CellStage;
    t: number;
    talks: number;
    mate: Actor;
    constable: Actor;
    chithappa: Actor | null;
    lakshmi: Actor | null;
    plate: THREE.Group;
  } | null = null;
  /** The shared room light (main.ts roomLamp): placed in whichever off-map room is in use. */
  private light(at: THREE.Vector3 | null, intensity = 0, reach = 14) {
    const lamp = this.c.lamp;
    if (at) lamp.position.copy(at);
    lamp.intensity = at ? intensity : 0;
    lamp.distance = reach;
  }
  /** In the lock-up, walking about: phone, map and saving are off. */
  get inCell() {
    return this.cell !== null;
  }

  constructor(c: ArrestContext) {
    this.c = c;
    buildStationRooms(c.scene, c.world);
    buildCourt(c.scene, c.world);
  }

  /** Start the arrest where the player is now. */
  start() {
    if (this.running) return;
    this.running = true;
    this.street();
  }

  // ------------------------------------------------------------------------------------------
  // On the street: the jeep, the questions, taken in
  // ------------------------------------------------------------------------------------------

  private street() {
    const { scene, director, player, sound } = this.c;
    // The nearest road: which line, which way it runs, which side of it he's on.
    const p = player.position;
    let best = { axis: 'z' as 'x' | 'z', c: X_LINES[0], d: Infinity };
    for (const x of X_LINES) if (Math.abs(p.x - x) < best.d) best = { axis: 'z', c: x, d: Math.abs(p.x - x) };
    for (const z of Z_LINES) if (Math.abs(p.z - z) < best.d) best = { axis: 'x', c: z, d: Math.abs(p.z - z) };
    const alongRoad = best.axis === 'z' ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const off = best.axis === 'z' ? p.x - best.c : p.z - best.c;
    const n = (best.axis === 'z' ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)).multiplyScalar(off >= 0 ? 1 : -1);
    const along = best.axis === 'z' ? p.z : p.x;
    const half = roadHalf(best.axis, best.c);
    const onLine = (across: number, a: number, y = 0) => (best.axis === 'z' ? new THREE.Vector3(best.c + across, y, a) : new THREE.Vector3(a, y, best.c + across));
    const side = off >= 0 ? 1 : -1;
    const H = onLine(side * (half + 1.3), along, SIDEWALK_HEIGHT); // where he stands, on the pavement
    const R = onLine(side * (half - 1.4), along + 2.5); // where the jeep stops, at the kerb
    const R0 = R.clone().addScaledVector(alongRoad, -JEEP_RUN);
    const jeepYaw = Math.atan2(alongRoad.x, alongRoad.z);
    const heroYaw = Math.atan2(-n.x, -n.z); // facing the road
    const toHero = (from: THREE.Vector3) => Math.atan2(H.x - from.x, H.z - from.z);
    const IN = R.clone().addScaledVector(n, 0.6).addScaledVector(alongRoad, -1.2).setY(SIDEWALK_HEIGHT); // inspector, just off the kerb
    const CO = R.clone().addScaledVector(n, 0.6).addScaledVector(alongRoad, 0.6).setY(SIDEWALK_HEIGHT);
    const IN_MARK = H.clone().addScaledVector(n, -1.0).addScaledVector(alongRoad, -0.5);
    const CO_MARK = H.clone().addScaledVector(alongRoad, 1.0).addScaledVector(n, -0.15);
    const DOOR = R.clone().addScaledVector(n, 1.2).setY(SIDEWALK_HEIGHT);

    const jeep = new THREE.Group();
    const model = policeModel(jeep);
    jeep.position.copy(R0);
    jeep.rotation.y = jeepYaw;
    jeep.visible = false;
    scene.add(jeep);
    const police = this.c.npcs.get('police')!;
    const inspector = new Actor(scene, police, { name: INSPECTOR, seed: 'inspector-rajasekar', height: 1.76 });
    const constable = new Actor(scene, police, { name: CONSTABLE, seed: 'constable-murthy', height: 1.7 });
    for (const a of [inspector, constable]) a.root.visible = false;
    const actors = [inspector, constable];

    const heroHead = () => player.model.getObjectByName('Head')!.getWorldPosition(v3());
    const inHead = () => inspector.root.getObjectByName('Head')!.getWorldPosition(v3());
    const at = (q: THREE.Vector3, a: number, across: number, y: number) => q.clone().addScaledVector(alongRoad, a).addScaledVector(n, across).setY(y);
    let jeepT = -1;
    let leaving = false;

    const shots: Shot[] = [
      // Low on the pavement ahead of him: the jeep coming down the road, lights going.
      { at: 0, dur: 5.2, from: { pos: at(H, 6, 0.4, 0.8), look: () => jeep.position.clone().setY(1.2), fov: 40 }, to: { pos: at(H, 5.6, 0.3, 0.85), look: () => jeep.position.clone().setY(1.2), fov: 36 }, sway: 0.6 },
      // Across the road: officers out, walking up to him.
      { at: 5.2, dur: 3.8, from: { pos: at(H, -1.5, -half - 4, 1.6), look: () => heroHead().lerp(inHead(), 0.5), fov: 40 }, to: { pos: at(H, -1.2, -half - 3.6, 1.6), look: () => heroHead().lerp(inHead(), 0.5), fov: 36 } },
      // Over the inspector's shoulder onto Dharma.
      { at: 9.0, dur: 9.6, from: { pos: () => inHead().addScaledVector(n, -0.55).addScaledVector(alongRoad, -0.4), look: heroHead, fov: 30 }, to: { pos: () => inHead().addScaledVector(n, -0.5).addScaledVector(alongRoad, -0.35), look: heroHead, fov: 27 }, focus: heroHead, focusRange: 1.1 },
      // Reverse: the inspector.
      { at: 18.6, dur: 3.6, from: { pos: () => heroHead().addScaledVector(n, 0.5).addScaledVector(alongRoad, 0.35), look: inHead, fov: 30 }, to: { pos: () => heroHead().addScaledVector(n, 0.45).addScaledVector(alongRoad, 0.3), look: inHead, fov: 28 }, focus: inHead, focusRange: 1.1 },
      // Wide: walked to the jeep between the two of them.
      { at: 22.2, dur: 8.3, from: { pos: at(H, 7, -half - 2, 2.2), look: () => player.position.clone(), fov: 42 }, to: { pos: at(H, 6.5, -half - 2.5, 2.4), look: () => jeep.position.clone().setY(1.2), fov: 40 }, sway: 0.5 },
    ];

    const cues: CutScene['cues'] = [
      {
        at: 0, run: () => {
          // Under black: wherever he was, he's on the pavement now and the street is quiet.
          director.fadeTo(1, 0);
          this.c.dismount();
          player.placeAt(H, heroYaw);
          player.idleClip = 'idle';
          this.c.quiet({ x: H.x, z: H.z, r: QUIET_R });
          this.c.hushTraffic({ x: H.x, z: H.z, r: 70 });
          jeep.visible = true;
          jeepT = 0;
          sound.siren(JEEP_ARRIVE + 0.6);
          director.caption(CAPTION_STREET);
          this.c.cam.yaw = heroYaw + Math.PI;
        },
      },
      { at: 0.5, run: () => director.fadeTo(0, 1.4) },
      { at: 2.6, run: () => { player.faceYaw = Math.atan2(jeep.position.x - H.x, jeep.position.z - H.z); } },
      { at: 4.0, run: () => director.caption(null) },
      { at: JEEP_ARRIVE + 0.4, run: () => {
        inspector.place(IN, toHero(IN));
        constable.place(CO, toHero(CO));
        for (const a of actors) a.root.visible = true;
        inspector.walkTo(IN_MARK, toHero(IN_MARK));
        constable.walkTo(CO_MARK, toHero(CO_MARK));
      } },
      { at: 5.4, run: () => (player.faceYaw = toHero(IN_MARK) + Math.PI) },
      { at: 9.2, run: () => talk(inspector, 4.2) },
      { at: 13.8, run: () => { inspector.play('point', { once: true, then: 'idle' }); } },
      { at: 18.9, run: () => player.talk(toHero(IN_MARK) + Math.PI, 3) },
      { at: 22.3, run: () => talk(inspector, 2.4) },
      { at: 24.6, run: () => {
        // Taken: the constable's hand on his shoulder, walked to the jeep.
        player.walkTo(DOOR);
        constable.walkTo(DOOR.clone().addScaledVector(alongRoad, 0.9));
        inspector.walkTo(DOOR.clone().addScaledVector(alongRoad, -1.6));
        leaving = true;
      } },
      { at: 29.2, run: () => director.fadeTo(1, 1.0) },
    ];
    const talk = (a: Actor, s: number) => {
      a.play('talk', { fade: 0.3 });
      window.setTimeout(() => a.play('idle', { fade: 0.5 }), s * 1000);
    };

    const tick = (dt: number) => {
      for (const a of actors) a.update(dt);
      if (jeepT >= 0 && jeepT < JEEP_ARRIVE) {
        jeepT = Math.min(JEEP_ARRIVE, jeepT + dt);
        const k = 1 - Math.pow(1 - jeepT / JEEP_ARRIVE, 2.2); // braking in
        jeep.position.lerpVectors(R0, R, k);
        for (const w of model.wheels) w.rotation.x += dt * 8 * (1 - k);
      }
      // Light bar, flashing red / blue.
      const blink = Math.floor(performance.now() / 160) % 2 === 0;
      if (model.beacons) {
        model.beacons[0].emissiveIntensity = blink ? 4 : 0.2;
        model.beacons[1].emissiveIntensity = blink ? 0.2 : 4;
      }
      if (leaving) constable.reachTo(player.model.getObjectByName('LeftShoulder')?.getWorldPosition(v3()) ?? null);
    };

    director.play({
      length: 30.5,
      shots,
      lines: STREET_LINES,
      cues,
      tick,
      fadeIn: 0.01,
      end: () => {
        jeep.removeFromParent();
        for (const a of actors) a.dispose();
        player.walkTo(null);
        player.faceYaw = null;
        this.c.quiet(null);
        this.c.hushTraffic(null);
        this.station();
      },
    });
  }

  // ------------------------------------------------------------------------------------------
  // At the station: the interrogation (cutscene), then the night in the lock-up (playable)
  // ------------------------------------------------------------------------------------------

  private station() {
    const { scene, director, player, sound } = this.c;
    // The player's body waits, hidden, in the lock-up; a stand-in plays the interrogation.
    player.setAway(true);
    player.placeAt(L(SPOTS.start.x, 0, SPOTS.start.z), 0);
    player.model.visible = false;
    this.light(R(0, 2.1, 0), 10);
    const me = new Actor(scene, this.c.hero, { name: HERO });
    const inspector = new Actor(scene, this.c.npcs.get('police')!, { name: INSPECTOR, seed: 'inspector-rajasekar', height: 1.76 });
    const actors = [me, inspector];
    me.sit(scene, R(0, 0.55, -0.85), 0, 'sit_idle');
    inspector.place(R(0.4, 0, 1.0), Math.PI);
    const meHead = () => me.root.getObjectByName('Head')!.getWorldPosition(v3());
    const inHead = () => inspector.root.getObjectByName('Head')!.getWorldPosition(v3());
    const shots: Shot[] = [
      // The room: one bulb, a table, him on the far side.
      { at: 0, dur: 6, from: { pos: R(1.9, 2.1, 1.7), look: R(0, 0.9, -0.5), fov: 44 }, to: { pos: R(1.7, 2.0, 1.5), look: R(0, 0.95, -0.6), fov: 40 }, sway: 0.4 },
      { at: 6, dur: 4.4, from: { pos: () => inHead().add(new THREE.Vector3(0.35, -0.05, 0.4)), look: meHead, fov: 30 }, to: { pos: () => inHead().add(new THREE.Vector3(0.3, -0.05, 0.35)), look: meHead, fov: 28 }, focus: meHead, focusRange: 1.2 },
      { at: 10.4, dur: 4.8, from: { pos: R(-0.6, 1.25, -0.2), look: inHead, fov: 32 }, to: { pos: R(-0.55, 1.2, -0.1), look: inHead, fov: 29 }, focus: inHead, focusRange: 1.2 },
      { at: 15.2, dur: 4, from: { pos: () => meHead().add(new THREE.Vector3(0.25, 0.02, 0.85)), look: meHead, fov: 30 }, to: { pos: () => meHead().add(new THREE.Vector3(0.2, 0.0, 0.7)), look: meHead, fov: 26 }, focus: meHead, focusRange: 0.8 },
      { at: 19.2, dur: 10.8, from: { pos: R(-1.9, 1.6, 1.6), look: R(0, 1.1, 0), fov: 40 }, to: { pos: R(-1.7, 1.5, 1.3), look: () => meHead(), fov: 30 }, focus: meHead, focusRange: 1.5 },
    ];
    const talk = (a: Actor, s: number, seated = false) => {
      a.play(seated ? 'sit_talk' : 'talk', { fade: 0.3 });
      window.setTimeout(() => a.play(seated ? 'sit_idle' : 'idle', { fade: 0.5 }), s * 1000);
    };
    const cues: CutScene['cues'] = [
      { at: 0, run: () => { director.caption(CAPTION_STATION); director.fadeTo(0, 1.6); sound.score(true); } },
      { at: 4.5, run: () => director.caption(null) },
      { at: 2.5, run: () => talk(inspector, 2.8) },
      { at: 6.0, run: () => talk(me, 3.8, true) },
      { at: 10.4, run: () => inspector.play('argue', { fade: 0.3 }) },
      { at: 15.0, run: () => inspector.play('idle', { fade: 0.4 }) },
      { at: 15.4, run: () => talk(me, 3.2, true) },
      { at: 19.4, run: () => inspector.walkTo(R(0.9, 0, -0.2), -Math.PI / 2 - 0.5) },
      { at: 22.0, run: () => talk(inspector, 4) },
      { at: 25.2, run: () => inspector.walkTo(R(1.9, 0, 1.6)) },
      { at: 28.6, run: () => director.fadeTo(1, 1.0) },
    ];
    director.play({
      length: 30,
      shots,
      lines: ROOM_LINES,
      cues,
      tick: (dt) => {
        for (const a of actors) a.update(dt);
      },
      fadeIn: 0.01,
      end: () => {
        for (const a of actors) a.dispose();
        sound.score(false);
        this.enterCell();
      },
    });
  }

  /** Under black: evening, he's in the cell on his own feet. */
  private enterCell() {
    const { scene, director, player } = this.c;
    this.c.skipTo(CELL_HOUR, true); // arrested after 19:00: stay on the same evening
    player.model.visible = true;
    player.setAway(false);
    player.placeAt(L(SPOTS.start.x, 0, SPOTS.start.z), Math.PI);
    player.idleClip = 'idle';
    this.c.cam.yaw = 0; // looking at the bars from inside
    const mate = new Actor(scene, this.c.npcs.get(CELLMATE.model)!, { name: CELLMATE.name, seed: CELLMATE.seed, height: 1.68 });
    mate.sit(scene, L(SPOTS.cellmate.x, SPOTS.cellmate.y + 0.1, SPOTS.cellmate.z), 0, 'sit_idle');
    mate.slump = 0.15;
    const constable = new Actor(scene, this.c.npcs.get('police')!, { name: CONSTABLE, seed: 'constable-murthy', height: 1.7 });
    constable.place(L(SPOTS.desk.x, 0, SPOTS.desk.z - 0.9), Math.PI);
    // The tiffin: a steel plate of rice and sambar, a tumbler.
    const plate = new THREE.Group();
    const steel = new THREE.MeshStandardMaterial({ color: 0xc6ccd0, metalness: 0.8, roughness: 0.3 });
    plate.add(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.02, 16), steel));
    const rice = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf0ead8, roughness: 1 }));
    rice.position.set(-0.03, 0.01, 0);
    rice.scale.y = 0.6;
    plate.add(rice);
    const sambar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 12), new THREE.MeshStandardMaterial({ color: 0xb86a24, roughness: 0.6 }));
    sambar.position.set(0.07, 0.015, 0.03);
    plate.add(sambar);
    plate.position.copy(L(SPOTS.plate.x, SPOTS.plate.y, SPOTS.plate.z));
    plate.visible = false;
    scene.add(plate);
    this.cell = { stage: 'wait', t: 0, talks: 0, mate, constable, chithappa: null, lakshmi: null, plate };
    this.light(L(0, 2.6, 0.4), 18);
    director.fadeTo(0, 1.4);
  }

  /** What E does here, if anything (shown as the prompt). */
  get prompt(): string | null {
    const c = this.cell;
    if (!c) return null;
    const p = this.c.player.position;
    const near = (x: number, z: number, r = NEAR) => Math.hypot(p.x - L(x, 0, z).x, p.z - L(x, 0, z).z) < r;
    if (c.stage === 'food' && near(SPOTS.plate.x, SPOTS.plate.z - 0.4)) return 'E - Saapdu (the station tiffin)';
    if (c.stage === 'visit' && near(SPOTS.bars.x, SPOTS.bars.z, 1.8)) return 'E - Go to the bars';
    if (c.stage === 'sleep' && near(SPOTS.bench.x + 0.3, SPOTS.bench.z + 0.5, 1.5)) return 'E - Lie down on the bench (sleep)';
    if (near(SPOTS.cellmate.x, SPOTS.cellmate.z + 0.5, 1.5)) return `E - Talk to ${CELLMATE.name}`;
    return null;
  }

  /** The objective line while in the lock-up. */
  get mission(): string | null {
    const c = this.cell;
    if (!c) return null;
    return c.stage === 'wait' ? '🔒 Lock-up. Night at the station. (E - talk to the cellmate)'
      : c.stage === 'food' ? '🍛 The constable left food by the bars. Eat (E).'
      : c.stage === 'eating' || c.stage === 'fed' ? '🔒 Lock-up. Someone is coming...'
      : c.stage === 'visit' ? '👥 Chithappa is at the bars. Go to him (E).'
      : '🌙 Sleep on the bench (E). The bail hearing is in the morning.';
  }

  /** Every frame while in the lock-up. */
  update(dt: number, input: Input) {
    const c = this.cell;
    if (!c) return;
    const { player } = this.c;
    for (const a of [c.mate, c.constable, c.chithappa, c.lakshmi]) a?.update(dt);
    c.t += dt;
    if (c.stage === 'wait' && c.t > FOOD_AFTER) {
      // The constable brings the tiffin and pushes it under the bars.
      c.stage = 'food';
      c.t = 0;
      c.constable.walkTo(L(SPOTS.plate.x, 0, SPOTS.plate.z + 0.75), Math.PI);
      window.setTimeout(() => {
        if (this.cell !== c) return;
        c.plate.visible = true;
        this.c.say(CONSTABLE, CONSTABLE_FOOD);
        c.constable.walkTo(L(SPOTS.desk.x, 0, SPOTS.desk.z - 0.9), Math.PI);
      }, 3200);
    }
    if (c.stage === 'fed' && c.t > VISIT_AFTER && !c.chithappa) {
      const chithappa = new Actor(this.c.scene, this.c.npcs.get(CHITHAPPA.model)!, { name: CHITHAPPA.name, seed: 'chithappa-velu', hair: CHITHAPPA.hair, height: CHITHAPPA.height, old: true });
      const lakshmi = new Actor(this.c.scene, lakshmiAsset(this.c.npcs), { name: LAKSHMI.name, seed: 'advocate-lakshmi', height: LAKSHMI.height });
      chithappa.place(L(-1.5, 0, 4.0), Math.PI);
      lakshmi.place(L(-2.2, 0, 4.2), Math.PI);
      chithappa.walkTo(L(-0.4, 0, 1.15), Math.PI);
      lakshmi.walkTo(L(0.7, 0, 1.3), Math.PI);
      c.chithappa = chithappa;
      c.lakshmi = lakshmi;
      c.stage = 'visit';
      window.setTimeout(() => this.cell === c && this.c.say(CHITHAPPA.name, CHITHAPPA_CALL), 2500);
    }
    if (!input.wasPressed('KeyE') || this.c.director.active) return;
    const prompt = this.prompt;
    if (!prompt) return;
    if (prompt.startsWith('E - Talk')) {
      const m = c.mate.root.position;
      player.talk(Math.atan2(m.x - player.position.x, m.z - player.position.z), 3);
      c.mate.play('sit_talk', { fade: 0.3 });
      window.setTimeout(() => c.mate.play('sit_idle', { fade: 0.5 }), 3500);
      this.c.say(CELLMATE.name, CELLMATE_LINES[c.talks++ % CELLMATE_LINES.length]);
      if (c.stage === 'wait') c.t = Math.max(c.t, FOOD_AFTER - 8); // talking passes the time
    } else if (c.stage === 'food') {
      c.stage = 'eating';
      player.forceAction('kneel', 1.0, 'kneel_idle');
      this.c.sound.eat();
      window.setTimeout(() => {
        if (this.cell !== c) return;
        c.plate.visible = false;
        this.c.eat(MEAL_ENERGY);
        player.forceAction('stand_up', 0.1, 'idle');
        c.stage = 'fed';
        c.t = 0;
      }, 3500);
    } else if (c.stage === 'visit') {
      this.visit();
    } else if (c.stage === 'sleep') {
      this.sleepToCourt();
    }
  }

  /** At the bars: chithappa brings Lakshmi. */
  private visit() {
    const c = this.cell!;
    const { director, player, sound } = this.c;
    const chithappa = c.chithappa!;
    const lakshmi = c.lakshmi!;
    player.placeAt(L(SPOTS.bars.x, 0, SPOTS.bars.z), 0);
    player.faceYaw = 0;
    const meHead = () => player.model.getObjectByName('Head')!.getWorldPosition(v3());
    const laHead = () => lakshmi.root.getObjectByName('Head')!.getWorldPosition(v3());
    const chHead = () => chithappa.root.getObjectByName('Head')!.getWorldPosition(v3());
    const talk = (a: Actor, s: number) => {
      a.play('talk', { fade: 0.3 });
      window.setTimeout(() => a.play('idle', { fade: 0.5 }), s * 1000);
    };
    const shots: Shot[] = [
      { at: 0, dur: 9, from: { pos: L(-0.35, 1.6, -1.1), look: () => chHead().lerp(laHead(), 0.3), fov: 38 }, to: { pos: L(-0.3, 1.6, -0.9), look: () => chHead(), fov: 34 }, focus: chHead, focusRange: 1.4 },
      { at: 9, dur: 5, from: { pos: () => chHead().add(new THREE.Vector3(-0.35, 0, 0.5)), look: meHead, fov: 30 }, to: { pos: () => chHead().add(new THREE.Vector3(-0.3, 0, 0.45)), look: meHead, fov: 28 }, focus: meHead, focusRange: 1.4 },
      { at: 14, dur: 10, from: { pos: L(-0.35, 1.6, -1.1), look: laHead, fov: 32 }, to: { pos: L(-0.3, 1.6, -0.9), look: laHead, fov: 28 }, focus: laHead, focusRange: 1.4 },
      { at: 24, dur: 10, from: { pos: L(1.9, 1.55, 2.6), look: () => laHead().lerp(meHead(), 0.5), fov: 40 }, to: { pos: L(1.7, 1.55, 2.2), look: () => laHead().lerp(meHead(), 0.5), fov: 34 } },
    ];
    const cues: CutScene['cues'] = [
      { at: 0, run: () => { chithappa.lookAt(player.position); lakshmi.lookAt(player.position); talk(chithappa, 2.4); } },
      { at: 6.2, run: () => player.talk(0, 2.4) },
      { at: 9.2, run: () => talk(chithappa, 4.4) },
      { at: 14.2, run: () => talk(lakshmi, 3.4) },
      { at: 18.2, run: () => talk(lakshmi, 5.2) },
      { at: 19.0, run: () => sound.flute([[0, 1], [3, 1], [5, 2], [7, 2], [5, 1], [3, 3]], 0.6, 0.7) },
      { at: 24.2, run: () => player.talk(0, 1.8) },
      { at: 26.8, run: () => talk(lakshmi, 4.4) },
      { at: 31.6, run: () => { chithappa.walkTo(L(-1.5, 0, 4.0)); lakshmi.walkTo(L(-2.2, 0, 4.2)); } },
    ];
    director.play({
      length: 33,
      shots,
      lines: CELL_LINES,
      cues,
      fadeIn: 0.01,
      end: () => {
        player.faceYaw = null;
        chithappa.dispose();
        lakshmi.dispose();
        c.chithappa = c.lakshmi = null;
        c.stage = 'sleep';
        this.c.skipTo(22.5);
        this.c.cam.yaw = Math.PI; // facing the bench
      },
    });
  }

  /** On the bench: the night passes; the bail hearing at the magistrate court. */
  private sleepToCourt() {
    const c = this.cell!;
    c.stage = 'asleep';
    const { director, player, scene } = this.c;
    player.placeAt(L(SPOTS.bench.x + 0.3, 0, SPOTS.bench.z + 0.7), Math.PI);
    player.forceAction('kneel', 1.0, 'kneel_idle');
    director.fadeTo(1, 1.6);
    window.setTimeout(() => {
      // Under black: out of the cell for good.
      c.mate.dispose();
      c.constable.dispose();
      c.plate.removeFromParent();
      this.cell = null;
      this.c.rest();
      this.c.skipTo(COURT_HOUR);
      player.setAway(true);
      player.model.visible = false;
      this.light(K(0, 4.8, -1), 160, 26);
      director.play(courtScene({
        scene, director, sound: this.c.sound, hero: this.c.hero, npcs: this.c.npcs,
        done: (choices) => this.outside(choices),
      }));
    }, 2000);
  }

  /** Out on bail: Lakshmi at the station gate. */
  private outside(choices: Choices) {
    const { scene, director, player, sound } = this.c;
    this.light(null);
    const gate = this.c.gate;
    player.model.visible = true;
    player.setAway(false);
    player.placeAt(gate.at, gate.yaw);
    player.idleClip = 'idle';
    player.faceYaw = gate.yaw;
    const lakshmi = new Actor(scene, lakshmiAsset(this.c.npcs), { name: LAKSHMI.name, seed: 'advocate-lakshmi', height: LAKSHMI.height });
    const la = gate.at.clone().add(new THREE.Vector3(Math.sin(gate.yaw + 1.2) * 1.3, 0, Math.cos(gate.yaw + 1.2) * 1.3));
    lakshmi.place(la, Math.atan2(gate.at.x - la.x, gate.at.z - la.z));
    this.c.quiet({ x: gate.at.x, z: gate.at.z, r: 18 });
    const laHead = () => lakshmi.root.getObjectByName('Head')!.getWorldPosition(v3());
    const heroHead = () => player.model.getObjectByName('Head')!.getWorldPosition(v3());
    const mid = () => laHead().lerp(heroHead(), 0.5);
    const off = (d: number, y: number) => new THREE.Vector3(Math.sin(gate.yaw) * d, y, Math.cos(gate.yaw) * d);
    const talk = (s: number) => {
      lakshmi.play('talk', { fade: 0.3 });
      window.setTimeout(() => lakshmi.play('idle', { fade: 0.5 }), s * 1000);
    };
    const lines = gateLines(choices);
    director.play({
      length: 21.6,
      shots: [{ at: 0, dur: 21.6, from: { pos: () => mid().add(off(3.2, 0.1)), look: mid, fov: 38 }, to: { pos: () => mid().add(off(2.6, 0.15)), look: mid, fov: 34 }, sway: 0.4 }],
      lines,
      cues: [
        { at: 0, run: () => { director.caption('BAIL  ·  Mylapore Police Station'); director.fadeTo(0, 1.6); } },
        ...lines.map((l) => ({ at: l.at, run: () => { talk(l.dur - 0.3); director.caption(null); } })),
      ],
      tick: (dt) => lakshmi.update(dt),
      fadeIn: 0.01,
      end: () => {
        lakshmi.dispose();
        player.idleClip = 'idle';
        player.faceYaw = null;
        this.c.quiet(null);
        this.c.cam.yaw = gate.yaw + Math.PI;
        sound.score(false);
        director.fadeTo(0, 1.2);
        this.running = false;
        this.c.done([`court_${choices.first}`, `court_${choices.second}`]);
      },
    });
  }
}
