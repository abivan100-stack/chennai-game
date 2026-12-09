import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import type { CharacterAsset, NpcModelId } from '../characters/catalog';
import type { Sound } from '../audio/sound';
import { createKit, frame } from '../world/kit';
import { Actor } from './actor';
import type { CutScene, Director, Line, Shot } from './director';

/**
 * The magistrate court (built off the map at COURT) and the first hearing, the morning after the
 * night in the lock-up: the prosecutor wants him kept inside, Lakshmi asks for bail, and the
 * player answers twice (keys 1-3). Lakshmi notices what he says: the picks are kept (Choices)
 * for later chapters. Murugesan's wife is in the gallery. Bail is granted either way: there is
 * no body.
 */
export const COURT = new THREE.Vector3(1600, 0, 0);
const W = 14;
const D = 16;
const H = 6;
const DAIS_H = 0.8;
/** Court local -> world (x across, z from the judge's wall at -8 to the door at +8). */
export const K = (x: number, y: number, z: number) => COURT.clone().add(new THREE.Vector3(x, y, z));

const JUDGE = 'Magistrate';
const PP = 'Public Prosecutor';
const LAKSHMI = 'Lakshmi';
const HERO = 'Dharmendran';
const WIFE = 'Selvi (Murugesan-in manaivi)';

export type Answer1 = 'lie' | 'silent' | 'almost';
export type Answer2 = 'home' | 'perungudi' | 'lawyer';
export interface Choices {
  first: Answer1;
  second: Answer2;
}

const LINES: Line[] = [
  { at: 3.4, dur: 3.4, who: JUDGE, line: 'Case number 214. State versus Dharmendran. Bail petition. Proceed.', en: 'Case number 214. State versus Dharmendran. Bail petition. Proceed.' },
  { at: 7.4, dur: 4.6, who: PP, line: 'Your honour, kaanaama pona Murugesan-oda kadaisi sawaari accused-oda auto-la dhaan.', en: "Your honour, the missing man Murugesan's last ride was in the accused's auto." },
  { at: 12.2, dur: 4.8, who: PP, line: 'Estate gate CCTV-la adi patta auto. Accused police kitta maari maari kadhai solraaru. Bail kudutha saatchiya azhippaaru.', en: 'The estate gate CCTV shows the damaged auto. The accused keeps changing his story. On bail he will destroy evidence.' },
  { at: 17.6, dur: 4.4, who: LAKSHMI, line: 'Your honour, body illa. Saatchi illa. CCTV-la oru auto mattum dhaan, oru crime illa.', en: 'Your honour, there is no body. No witness. The CCTV shows an auto, not a crime.' },
  { at: 22.2, dur: 4.6, who: LAKSHMI, line: 'En client-ku criminal record illa. Avaru kudumbathukku orey varumaanam indha auto dhaan.', en: 'My client has no criminal record. That auto is his family\'s only income.' },
  { at: 27.2, dur: 2.6, who: JUDGE, line: 'Accused. Neenga ethavadhu sollanuma?', en: 'Accused. Do you have anything to say?' },
];
const LINES_2: Line[] = [
  { at: 36.6, dur: 3.4, who: PP, line: 'Your honour, oru kelvi. Andha raatri ore manikku accused enga irundhaaru?', en: 'Your honour, one question. Where was the accused at one o\'clock that night?' },
];
const LINES_3: Line[] = [
  { at: 46.4, dur: 3.4, who: WIFE, line: 'En purushan enga?! Sollu! Enga ponnu-ku enna solla?!', en: 'Where is my husband?! Tell me! What do I tell our daughter?!' },
  { at: 50.0, dur: 1.8, who: JUDGE, line: 'Order! Order!', en: 'Order! Order!' },
  { at: 52.4, dur: 5.6, who: JUDGE, line: 'Body kedaikkala, direct saatchi illa. Bail granted. Dhinamum kaalai pathu manikku Mylapore station-la sign pannanum. Chennai vittu poga koodaadhu.', en: 'No body, no direct witness. Bail granted. Sign at Mylapore station at ten every morning. Do not leave Chennai.' },
  { at: 58.4, dur: 2.4, who: JUDGE, line: 'Next hearing, notice-la. Court adjourned.', en: 'Next hearing by notice. Court adjourned.' },
];

/** Lakshmi's own model (npc-lakshmi.glb); the office-woman crowd model if it failed to load. */
export const lakshmiAsset = (npcs: Map<NpcModelId, CharacterAsset>) => npcs.get('lakshmi') ?? npcs.get('sfOffice')!;

export interface CourtContext {
  scene: THREE.Scene;
  director: Director;
  sound: Sound;
  hero: CharacterAsset;
  npcs: Map<NpcModelId, CharacterAsset>;
  /** Picks are in; the hearing is over (skipped: held Space). */
  done: (choices: Choices, skipped: boolean) => void;
}

/** The hearing. The courtroom must already be built (buildCourt). */
export function courtScene(c: CourtContext): CutScene {
  const { scene, director, sound } = c;
  const npc = (id: NpcModelId) => c.npcs.get(id)!;
  const judge = new Actor(scene, npc('sfSuit'), { name: JUDGE, seed: 'magistrate-kalyanasundaram', hair: 0x8a8a86, height: 1.72 });
  const pp = new Actor(scene, npc('sfCasual'), { name: PP, seed: 'pp-venkatesan', height: 1.74 });
  const lakshmi = new Actor(scene, lakshmiAsset(c.npcs), { name: LAKSHMI, seed: 'advocate-lakshmi', height: 1.62 });
  const me = new Actor(scene, c.hero, { name: HERO });
  const guard = new Actor(scene, npc('police'), { name: 'Constable', seed: 'constable-murthy', height: 1.7 });
  const chithappa = new Actor(scene, npc('sfPattern'), { name: 'Chithappa', seed: 'chithappa-velu', hair: 0x9a948c, height: 1.66, old: true });
  const wife = new Actor(scene, npc('sfWoman2'), { name: WIFE, seed: 'selvi-murugesan', height: 1.58 });
  const clerk = new Actor(scene, npc('sfTee'), { name: 'Bench clerk', seed: 'bench-clerk-ravi', height: 1.68 });
  const actors = [judge, pp, lakshmi, me, guard, chithappa, wife, clerk];

  judge.sit(scene, K(0, DAIS_H + 0.55, -7.0), 0, 'sit_idle');
  clerk.sit(scene, K(-1.6, 0.55, -4.4), 0, 'sit_idle');
  pp.place(K(-2.2, 0, 0.9), Math.PI);
  lakshmi.place(K(2.0, 0, 0.9), Math.PI);
  me.place(K(5.0, 0.3, -2.6), -Math.PI / 2 - 0.35); // in the dock, facing the bench
  me.play('idle', { fade: 0 });
  guard.place(K(5.9, 0, -1.2), -Math.PI / 2 - 0.6);
  chithappa.sit(scene, K(2.6, 0.55, 3.2), Math.PI, 'sit_idle');
  wife.sit(scene, K(-2.4, 0.55, 3.2), Math.PI, 'sit_idle');
  wife.slump = 0.3;

  let ended = false; // a skip ends the scene: delayed lines / clips must not land in the next one
  const later = (fn: () => void, ms: number) => window.setTimeout(() => { if (!ended) fn(); }, ms);
  const head = (a: Actor) => () => a.root.getObjectByName('Head')!.getWorldPosition(new THREE.Vector3());
  const talk = (a: Actor, s: number, seated = false) => {
    a.play(seated ? 'sit_talk' : 'talk', { fade: 0.3 });
    later(() => a.play(seated ? 'sit_idle' : 'idle', { fade: 0.5 }), s * 1000);
  };
  const picks: Choices = { first: 'silent', second: 'lawyer' }; // neutral if the hearing is skipped

  const shots: Shot[] = [
    { at: 0, dur: 7.2, from: { pos: K(0, 3.4, 7.2), look: K(0, 1.8, -6), fov: 52 }, to: { pos: K(0, 3.0, 6.2), look: K(0, 1.8, -6), fov: 46 }, sway: 0.3 },
    { at: 7.2, dur: 10.2, from: { pos: K(-4.4, 1.7, 3.0), look: head(pp), fov: 34 }, to: { pos: K(-4.1, 1.7, 2.6), look: head(pp), fov: 30 }, focus: head(pp), focusRange: 1.5 },
    { at: 17.4, dur: 9.6, from: { pos: K(0.6, 1.7, -1.6), look: head(lakshmi), fov: 34 }, to: { pos: K(0.7, 1.7, -1.3), look: head(lakshmi), fov: 30 }, focus: head(lakshmi), focusRange: 1.2 },
    { at: 27.0, dur: 9.4, from: { pos: K(3.2, 1.9, -1.0), look: head(me), fov: 32 }, to: { pos: K(3.4, 1.9, -1.4), look: head(me), fov: 28 }, focus: head(me), focusRange: 1.0 },
    { at: 36.4, dur: 10.0, from: { pos: K(4.0, 1.7, 0.4), look: () => head(pp)().lerp(head(me)(), 0.3), fov: 40 }, to: { pos: K(3.6, 1.8, 0.2), look: head(me), fov: 32 }, focus: head(me), focusRange: 1.6 },
    { at: 46.4, dur: 5.8, from: { pos: K(-0.4, 1.6, 1.6), look: head(wife), fov: 34 }, to: { pos: K(-0.6, 1.6, 1.8), look: head(wife), fov: 30 }, focus: head(wife), focusRange: 1.2 },
    { at: 52.2, dur: 6.0, from: { pos: K(0, DAIS_H + 1.4, -3.6), look: head(judge), fov: 34 }, to: { pos: K(0, DAIS_H + 1.35, -3.9), look: head(judge), fov: 30 }, focus: head(judge), focusRange: 1.2 },
    { at: 58.2, dur: 4.8, from: { pos: K(-5.5, 3.6, 6), look: K(2, 1.2, -2), fov: 50 }, to: { pos: K(-5.2, 3.8, 6.4), look: K(3, 1.2, -2), fov: 52 } },
  ];

  const cues: CutScene['cues'] = [
    { at: 0, run: () => { director.caption('MAGISTRATE COURT  ·  kaalai 10:30'); director.fadeTo(0, 1.6); sound.score(true); } },
    { at: 3.0, run: () => sound.hit('punch') /* the gavel */ },
    { at: 3.4, run: () => { director.caption(null); talk(judge, 3, true); } },
    { at: 7.4, run: () => talk(pp, 4.4) },
    { at: 12.2, run: () => pp.play('point', { once: true, then: 'idle' }) },
    { at: 17.6, run: () => talk(lakshmi, 4.2) },
    { at: 22.2, run: () => talk(lakshmi, 4.4) },
    { at: 27.2, run: () => talk(judge, 2.4, true) },
    {
      at: 30.0, run: () => director.ask('The magistrate is waiting. What does Dharma say?', [
        '"Naan avara drop pannitten, ayya. Vera onnum theriyaadhu."  (Keep to the story)',
        '(Say nothing. Look at Lakshmi.)',
        '"Ayya... andha raatri..."  (Start to tell the truth)',
      ], (i) => {
        picks.first = (['lie', 'silent', 'almost'] as const)[i];
        if (i === 0) {
          me.play('talk', { fade: 0.3 });
          later(() => me.play('idle', { fade: 0.5 }), 3200);
          director.say(HERO, 'Naan avara drop pannitten, ayya. Vera onnum theriyaadhu.', "I dropped him off, sir. I don't know anything else.", 3.4);
        } else if (i === 1) {
          director.say(LAKSHMI, 'Your honour, en client advice-padi amaidhiya irukkaaru.', 'Your honour, my client is staying silent on my advice.', 3.4);
          talk(lakshmi, 3);
        } else {
          director.say(HERO, 'Ayya... andha raatri...', 'Sir... that night...', 2.0);
          later(() => {
            director.say(LAKSHMI, 'Your honour! En client romba stress-la irukkaaru, konjam time venum.', 'Your honour! My client is under great stress, he needs a moment.', 3.6);
            talk(lakshmi, 3.4);
          }, 1800);
        }
      }),
    },
    { at: 36.6, run: () => talk(pp, 3.2) },
    {
      at: 40.4, run: () => director.ask('"Where were you at one o\'clock that night?"', [
        '"Veettula thoongitten."  (At home, asleep)',
        '"Perungudi pakkam, sawaari mudichittu thirumbinen."  (Coming back from the ride)',
        '"Ennoda lawyer-a kelunga."  (Ask my lawyer)',
      ], (i) => {
        picks.second = (['home', 'perungudi', 'lawyer'] as const)[i];
        if (i === 0) {
          director.say(HERO, 'Veettula thoongitten.', 'At home, asleep.', 2.2);
          later(() => {
            director.say(PP, 'Poi! CCTV-la 11:40-ku un auto Perungudi-la!', 'A lie! The CCTV has your auto in Perungudi at 11:40!', 3.4);
            pp.play('argue', { fade: 0.3 });
          }, 2200);
        } else if (i === 1) {
          director.say(HERO, 'Perungudi pakkam, sawaari mudichittu thirumbinen.', 'Near Perungudi, coming back from the ride.', 3.0);
          later(() => director.say(PP, 'Appo andha nasungal? Naaiya?', "And the smashed front? A dog?", 2.6), 3000);
        } else {
          director.say(HERO, 'Ennoda lawyer-a kelunga.', 'Ask my lawyer.', 2.0);
          later(() => { director.say(LAKSHMI, 'Avar answer panna kattaayam illa, your honour.', 'He is not obliged to answer, your honour.', 3.0); talk(lakshmi, 2.8); }, 2000);
        }
      }),
    },
    { at: 46.0, run: () => { wife.slump = 0; wife.standAt(scene, K(-2.4, 0, 2.7), Math.PI); wife.play('argue', { fade: 0.3 }); } },
    { at: 50.0, run: () => { sound.hit('punch'); later(() => sound.hit('punch'), 250); judge.play('sit_talk', { fade: 0.2 }); } },
    { at: 51.6, run: () => { wife.play('idle', { fade: 0.4 }); wife.slump = 0.5; } },
    { at: 52.4, run: () => talk(judge, 5.6, true) },
    { at: 58.4, run: () => { talk(judge, 2.2, true); sound.flute([[0, 1], [2, 1], [3, 2], [2, 1], [0, 3]], 0.6, 0.7); } },
    { at: 61.2, run: () => director.fadeTo(1, 1.4) },
  ];

  return {
    length: 63,
    shots,
    lines: [...LINES, ...LINES_2, ...LINES_3],
    cues,
    fadeIn: 0.01,
    tick: (dt) => {
      for (const a of actors) a.update(dt);
    },
    end: (skipped) => {
      ended = true;
      for (const a of actors) a.dispose();
      c.done(picks, skipped);
    },
  };
}

export type LastWords = 'sorry' | 'lorry' | 'silent';
const SESSIONS = 'Sessions Judge';
const INSPECTOR = 'Inspector Rajasekar';

const TRIAL_LINES: Line[] = [
  { at: 3.4, dur: 3.6, who: SESSIONS, line: 'Sessions case 88. State versus Dharmendran. Final arguments.', en: 'Sessions case 88. State versus Dharmendran. Final arguments.' },
  { at: 7.6, dur: 5.2, who: PP, line: 'Your honour, forest guard Perumal-oda naai Kaadu reserve forest-la oru pudhu mann mettai thondiduchu. Adhukkulla Murugesan-oda body.', en: "Your honour, forest guard Perumal's dog dug into a fresh mound in the Kaadu reserve forest. Murugesan's body was under it." },
  { at: 13.4, dur: 5.0, who: INSPECTOR, line: 'Post-mortem: vehicle accident injuries. Auto back seat-la avaroda raththam. Wheel-la andha kaadu mann.', en: "Post-mortem: injuries from a road accident. His blood on the auto's back seat. That forest's soil on its wheels." },
  { at: 19.0, dur: 4.8, who: PP, line: 'Oru accident-a maraikka, oru manushana kuzhi thondi pudhaichaar. Appram police kitta poi mela poi.', en: 'To hide an accident, he dug a hole and buried a man. Then lie after lie to the police.' },
  { at: 24.4, dur: 5.0, who: LAKSHMI, line: 'Your honour, idhu kolai illa. Andha raatri estate lorry signal-a thaandi vandhu auto-va adichadhu.', en: 'Your honour, this is not murder. That night an estate lorry jumped the signal and hit the auto.' },
  { at: 29.8, dur: 5.0, who: LAKSHMI, line: 'En client bayandhu ponaaru. Adhu thappu dhaan. Aana avaru Murugesan-a kolai pannala.', en: 'My client panicked. That was wrong. But he did not kill Murugesan.' },
  { at: 35.2, dur: 5.2, who: PP, line: 'Endha lorry? Estate register-la andha neram oru lorry kooda veliya pogala. Andha lorry-la oru keeral kooda illa.', en: 'Which lorry? The estate register shows no lorry going out at that hour. Not a scratch on any of their lorries.' },
  { at: 40.8, dur: 4.4, who: LAKSHMI, line: 'Register-a maathalaam, your honour! CCTV footage-a court paakkanum...', en: 'A register can be changed, your honour! The court must see the CCTV footage...' },
  { at: 45.6, dur: 3.6, who: SESSIONS, line: 'Footage-la lorry theriyala, advocate. Auto mattum dhaan.', en: 'The footage shows no lorry, advocate. Only the auto.' },
  { at: 49.8, dur: 3.0, who: SESSIONS, line: 'Accused. Kadaisiya ethavadhu sollanuma?', en: 'Accused. Any last words?' },
];
const VERDICT_LINES: Line[] = [
  { at: 61.0, dur: 6.0, who: SESSIONS, line: 'Section 304A, Section 201-in keezh accused kutravaali. Anju varusham kadungaaval thandanai. Puzhal Central Prison.', en: 'Under Sections 304A and 201 the accused is found guilty. Five years rigorous imprisonment. Puzhal Central Prison.' },
  { at: 68.0, dur: 4.4, who: LAKSHMI, line: 'Dharma... naan appeal pannuven. Idhu mudivu illa. Kekkudha?', en: "Dharma... I'll appeal. This isn't the end. Do you hear me?" },
  { at: 73.0, dur: 2.6, who: 'Chithappa', line: 'Dharma...', en: 'Dharma...' },
];

/** The trial, the day after he told Lakshmi the truth: she fights, and loses. */
export function trialScene(c: Omit<CourtContext, 'done'> & { done: (words: LastWords, skipped: boolean) => void }): CutScene {
  const { scene, director, sound } = c;
  const npc = (id: NpcModelId) => c.npcs.get(id)!;
  const judge = new Actor(scene, npc('sfSuit'), { name: SESSIONS, seed: 'sessions-judge-natarajan', hair: 0x9a9a96, height: 1.72 });
  const pp = new Actor(scene, npc('sfCasual'), { name: PP, seed: 'pp-venkatesan', height: 1.74 });
  const lakshmi = new Actor(scene, lakshmiAsset(c.npcs), { name: LAKSHMI, seed: 'advocate-lakshmi', height: 1.62 });
  const me = new Actor(scene, c.hero, { name: HERO });
  const inspector = new Actor(scene, npc('police'), { name: INSPECTOR, seed: 'inspector-rajasekar', height: 1.76 });
  const guard = new Actor(scene, npc('police'), { name: 'Constable', seed: 'constable-murthy', height: 1.7 });
  const guard2 = new Actor(scene, npc('police'), { name: 'Constable', seed: 'constable-anbu', height: 1.72 });
  const chithappa = new Actor(scene, npc('sfPattern'), { name: 'Chithappa', seed: 'chithappa-velu', hair: 0x9a948c, height: 1.66, old: true });
  const wife = new Actor(scene, npc('sfWoman2'), { name: WIFE, seed: 'selvi-murugesan', height: 1.58 });
  const clerk = new Actor(scene, npc('sfTee'), { name: 'Bench clerk', seed: 'bench-clerk-ravi', height: 1.68 });
  const actors = [judge, pp, lakshmi, me, inspector, guard, guard2, chithappa, wife, clerk];
  judge.sit(scene, K(0, DAIS_H + 0.55, -7.0), 0, 'sit_idle');
  clerk.sit(scene, K(-1.6, 0.55, -4.4), 0, 'sit_idle');
  pp.place(K(-2.2, 0, 0.9), Math.PI);
  lakshmi.place(K(2.0, 0, 0.9), Math.PI);
  me.place(K(5.0, 0.3, -2.6), -Math.PI / 2 - 0.35);
  me.play('idle', { fade: 0 });
  inspector.place(K(-5.0, 0.15, -2.6), Math.PI / 2 + 0.3); // in the witness box
  guard.place(K(5.9, 0, -1.2), -Math.PI / 2 - 0.6);
  guard2.place(K(6.2, 0, 2.6), Math.PI);
  chithappa.sit(scene, K(2.6, 0.55, 3.2), Math.PI, 'sit_idle');
  chithappa.slump = 0.25;
  wife.sit(scene, K(-2.4, 0.55, 3.2), Math.PI, 'sit_idle');
  wife.slump = 0.3;

  let ended = false; // a skip ends the scene: delayed lines / clips must not land in the next one
  const later = (fn: () => void, ms: number) => window.setTimeout(() => { if (!ended) fn(); }, ms);
  const head = (a: Actor) => () => a.root.getObjectByName('Head')!.getWorldPosition(new THREE.Vector3());
  const talk = (a: Actor, s: number, seated = false) => {
    a.play(seated ? 'sit_talk' : 'talk', { fade: 0.3 });
    later(() => a.play(seated ? 'sit_idle' : 'idle', { fade: 0.5 }), s * 1000);
  };
  let words: LastWords = 'silent';
  const close = (a: Actor, from: THREE.Vector3, fov = 32): Shot['from'] => ({ pos: from, look: head(a), fov });
  const shots: Shot[] = [
    { at: 0, dur: 7.4, from: { pos: K(0, 3.6, 7.2), look: K(0, 1.8, -6), fov: 52 }, to: { pos: K(0, 3.1, 6.0), look: K(0, 1.8, -6), fov: 45 }, sway: 0.3 },
    { at: 7.4, dur: 5.8, from: close(pp, K(-4.4, 1.7, 3.0), 34), to: close(pp, K(-4.0, 1.7, 2.6), 30), focus: head(pp), focusRange: 1.5 },
    { at: 13.2, dur: 5.6, from: close(inspector, K(-2.4, 1.8, -1.4), 34), to: close(inspector, K(-2.7, 1.8, -1.6), 29), focus: head(inspector), focusRange: 1.4 },
    { at: 18.8, dur: 5.4, from: close(me, K(3.2, 1.9, -1.0)), to: close(me, K(3.4, 1.9, -1.4), 27), focus: head(me), focusRange: 1.0 },
    { at: 24.2, dur: 10.8, from: close(lakshmi, K(0.6, 1.7, -1.6), 34), to: close(lakshmi, K(0.8, 1.7, -1.2), 28), focus: head(lakshmi), focusRange: 1.2 },
    { at: 35.0, dur: 5.6, from: close(pp, K(-0.6, 1.7, -1.4), 34), to: close(pp, K(-0.8, 1.7, -1.1), 30), focus: head(pp), focusRange: 1.4 },
    { at: 40.6, dur: 5.0, from: close(lakshmi, K(0.6, 1.7, -1.6), 30), to: close(lakshmi, K(0.7, 1.7, -1.4), 27), focus: head(lakshmi), focusRange: 1.2 },
    { at: 45.6, dur: 7.0, from: { pos: K(0, DAIS_H + 1.4, -3.6), look: head(judge), fov: 34 }, to: { pos: K(0, DAIS_H + 1.35, -3.9), look: head(judge), fov: 30 }, focus: head(judge), focusRange: 1.2 },
    { at: 52.6, dur: 8.2, from: close(me, K(3.4, 1.85, -1.2), 30), to: close(me, K(3.6, 1.85, -1.6), 26), focus: head(me), focusRange: 1.0 },
    { at: 60.8, dur: 6.8, from: { pos: K(0, DAIS_H + 1.4, -3.4), look: head(judge), fov: 32 }, to: { pos: K(0, DAIS_H + 1.3, -3.9), look: head(judge), fov: 26 }, focus: head(judge), focusRange: 1.2 },
    { at: 67.6, dur: 5.2, from: close(lakshmi, K(3.6, 1.6, -0.6), 32), to: close(lakshmi, K(3.4, 1.6, -0.4), 28), focus: head(lakshmi), focusRange: 1.5 },
    { at: 72.8, dur: 3.6, from: close(chithappa, K(1.6, 1.3, 1.2), 34), to: close(chithappa, K(1.8, 1.3, 1.4), 30), focus: head(chithappa), focusRange: 1.2 },
    { at: 76.4, dur: 7.6, from: { pos: K(-5.5, 3.6, 6), look: K(4, 1.2, -1), fov: 48 }, to: { pos: K(-5.0, 3.4, 6.4), look: K(5, 1.2, 4), fov: 46 } },
  ];
  const cues: CutScene['cues'] = [
    { at: 0, run: () => { director.caption('SESSIONS COURT  ·  kaalai 10:30'); director.fadeTo(0, 1.6); sound.score(true); } },
    { at: 3.0, run: () => sound.hit('punch') },
    { at: 3.4, run: () => { director.caption(null); talk(judge, 3.2, true); } },
    { at: 7.6, run: () => talk(pp, 5) },
    { at: 13.4, run: () => talk(inspector, 4.8) },
    { at: 19.0, run: () => pp.play('point', { once: true, then: 'idle' }) },
    { at: 24.4, run: () => talk(lakshmi, 4.8) },
    { at: 29.8, run: () => talk(lakshmi, 4.8) },
    { at: 35.2, run: () => pp.play('argue', { fade: 0.3 }) },
    { at: 40.6, run: () => { pp.play('idle', { fade: 0.4 }); lakshmi.play('argue', { fade: 0.3 }); } },
    { at: 45.4, run: () => { lakshmi.play('idle', { fade: 0.4 }); talk(judge, 3.4, true); } },
    { at: 49.8, run: () => talk(judge, 2.8, true) },
    {
      at: 53.0, run: () => director.ask('Last words before the verdict. What does Dharma say?', [
        '"Selvi amma... ennai mannichidunga."  (Apologise to his wife)',
        '"Lorry dhaan adichadhu, ayya! Naan illa!"  (Blame the lorry)',
        '(Say nothing.)',
      ], (i) => {
        words = (['sorry', 'lorry', 'silent'] as const)[i];
        if (i === 0) {
          me.play('talk', { fade: 0.3 });
          later(() => me.play('idle', { fade: 0.5 }), 3400);
          director.say(HERO, 'Selvi amma... ennai mannichidunga. Naan bayandhutten.', 'Selvi amma... forgive me. I was afraid.', 3.6);
          later(() => { wife.play('sit_talk', { fade: 0.3 }); director.say(WIFE, '...En ponnu-ku appa illa ippo.', '...My daughter has no father now.', 3.0); }, 3800);
        } else if (i === 1) {
          me.play('argue', { fade: 0.3 });
          later(() => me.play('idle', { fade: 0.5 }), 3000);
          director.say(HERO, 'Lorry dhaan adichadhu, ayya! Naan illa!', 'It was the lorry, sir! Not me!', 3.0);
          later(() => director.say(PP, 'Appo yen pudhaicheenga?', 'Then why did you bury him?', 2.8), 3200);
        } else {
          director.say(LAKSHMI, '...', '(He says nothing. He looks at the floor.)', 3.0);
        }
      }),
    },
    { at: 60.6, run: () => { sound.hit('punch'); talk(judge, 6, true); } },
    { at: 64.0, run: () => { wife.play('sit_talk', { fade: 0.3 }); wife.slump = 0.6; } },
    { at: 66.0, run: () => sound.flute([[7, 2], [5, 1], [3, 1], [2, 2], [0, 4]], 0.7, 0.7) },
    { at: 68.0, run: () => { lakshmi.walkTo(K(4.0, 0, -1.4), -Math.PI / 2); later(() => talk(lakshmi, 4), 1500); } },
    { at: 73.0, run: () => { chithappa.slump = 0.6; } },
    {
      at: 76.6, run: () => {
        // Taken down: the two constables walk him out to the door.
        me.place(K(4.6, 0, -1.0), Math.PI);
        me.walkTo(K(4.6, 0, 7.4));
        guard.walkTo(K(5.4, 0, 7.0));
        guard2.walkTo(K(3.8, 0, 7.0));
      },
    },
    { at: 82.4, run: () => director.fadeTo(1, 1.4) },
  ];
  return {
    length: 84,
    shots,
    lines: [...TRIAL_LINES, ...VERDICT_LINES],
    cues,
    fadeIn: 0.01,
    tick: (dt) => {
      for (const a of actors) a.update(dt);
    },
    end: (skipped) => {
      ended = true;
      for (const a of actors) a.dispose();
      c.done(words, skipped);
    },
  };
}

/** The courtroom: a high hall, the magistrate's raised bench, the dock, the tables, the gallery. */
export function buildCourt(scene: THREE.Scene, world: RAPIER.World) {
  const kit = createKit(world, []);
  const C = (h: number) => new THREE.Color(h);
  const f = frame({ x0: COURT.x - W / 2, x1: COURT.x + W / 2, z0: COURT.z - D / 2, z1: COURT.z + D / 2, front: 'n' });
  const v = (z: number) => z + D / 2; // court z -> frame v
  const WOOD = C(0x5e3a1f);
  const DARK = C(0x3e2613);
  const WALL = C(0xe6dab0);
  // Shell: terrazzo floor, pale walls over wood panelling, white ceiling.
  kit.box(f, W + 0.4, 0.1, D, 0, -0.1, D / 2, C(0xc9c3b4), false);
  kit.box(f, W + 0.4, 0.15, D, 0, H, D / 2, C(0xf1efe8), false);
  kit.box(f, W, H, 0.2, 0, 0, 0, WALL, false);
  kit.box(f, W, H, 0.2, 0, 0, D, WALL, false);
  for (const s of [-1, 1]) {
    kit.box(f, 0.2, H, D, s * (W / 2 + 0.1), 0, D / 2, WALL, false);
    kit.box(f, 0.04, 1.6, D, s * (W / 2 - 0.02), 0, D / 2, WOOD, false); // panelling
    for (const z of [-4.5, 0, 4.5]) kit.box(f, 0.05, 2.6, 1.4, s * (W / 2 - 0.03), 2.2, v(z), C(0xdfeef4), false); // tall windows
  }
  kit.box(f, W, 1.6, 0.04, 0, 0, D - 0.1, WOOD, false);
  // The magistrate's bench: dais, desk, high-backed chair, a panel with the scales.
  kit.box(f, 8, DAIS_H, 2.6, 0, 0, v(-6.7), WOOD, false);
  kit.box(f, 6.2, 0.78, 0.6, 0, DAIS_H, v(-5.6), DARK, false); // the bench desk: low enough to see him over it
  kit.box(f, 6.4, 0.06, 0.8, 0, DAIS_H + 0.78, v(-5.65), WOOD, false);
  kit.box(f, 0.8, 0.5, 0.6, 0, DAIS_H, v(-7.0), C(0x7a1f1f), false); // chair seat (red leather)
  kit.box(f, 0.8, 1.6, 0.12, 0, DAIS_H + 0.5, v(-7.35), C(0x7a1f1f), false);
  kit.box(f, 4, 3, 0.06, 0, 1.6, 0.13, DARK, false); // panel behind
  const BRASS = C(0xc9a24a);
  kit.box(f, 0.06, 1.0, 0.04, 0, 3.0, 0.17, BRASS, false); // the scales
  kit.box(f, 1.2, 0.05, 0.04, 0, 3.95, 0.17, BRASS, false);
  for (const s of [-1, 1]) kit.shape(f, new THREE.CylinderGeometry(0.2, 0.12, 0.08, 14), s * 0.58, 3.55, 0.2, BRASS);
  // The bench clerk's table, files stacked.
  kit.box(f, 2.6, 0.78, 0.9, -1.2, 0, v(-4.2), WOOD, false);
  for (let i = 0; i < 4; i++) kit.box(f, 0.34, 0.06 + i * 0.03, 0.26, -2.0 + i * 0.4, 0.78, v(-4.2), C([0xc9b07a, 0xb8c4d6, 0xd8b6a0, 0xc9b07a][i]), false);
  kit.box(f, 0.45, 0.45, 0.45, -1.6, 0, v(-4.4) - 0.6, DARK, false);
  // The witness box (west) and the dock (east): rails on posts, the dock up a step.
  const pen = (x: number, z: number, y0: number) => {
    kit.box(f, 1.7, y0, 1.7, x, 0, v(z), WOOD, false);
    for (const [a, b, w, d] of [[0, -0.85, 1.7, 0.08], [0, 0.85, 1.7, 0.08], [-0.85, 0, 0.08, 1.7], [0.85, 0, 0.08, 1.7]] as const) kit.box(f, w, 1.05, d, x + a, y0, v(z) + b, DARK, false);
  };
  pen(-5, -2.6, 0.15);
  pen(5, -2.6, 0.3);
  // Counsel's tables facing the bench.
  for (const x of [-2.2, 2.0]) {
    kit.box(f, 2.2, 0.78, 0.9, x, 0, v(-0.1), WOOD, false);
    kit.box(f, 0.4, 0.08, 0.3, x + 0.4, 0.78, v(-0.1), C(0xe9e3d2), false);
  }
  // The gallery: benches with backs, an aisle.
  for (const z of [3.6, 5.0, 6.4]) {
    for (const x of [-3.2, 3.2]) {
      kit.box(f, 4.6, 0.45, 0.45, x, 0, v(z), WOOD, false);
      kit.box(f, 4.6, 0.55, 0.06, x, 0.45, v(z) + 0.22, WOOD, false);
    }
  }
  // Ceiling fans, still.
  for (const [x, z] of [[-3, -2], [3, -2], [-3, 4], [3, 4]] as const) {
    kit.box(f, 0.05, 1.2, 0.05, x, H - 1.2, v(z), C(0x444444), false);
    for (let b = 0; b < 3; b++) kit.box(f, 1.1, 0.02, 0.16, x + Math.cos((b * Math.PI * 2) / 3) * 0.55, H - 1.2, v(z) + Math.sin((b * Math.PI * 2) / 3) * 0.55, C(0x6b6b6b), false, (b * Math.PI * 2) / 3);
  }
  // Tube lights along the walls.
  for (const s of [-1, 1]) for (const z of [-2, 3]) kit.shape(f, new THREE.BoxGeometry(0.05, 0.05, 1.2), s * (W / 2 - 0.1), 4.4, v(z), C(0xf4fbff), 0, kit.bulbs);
  const setNight = kit.build(scene, true);
  setNight(1);
}
