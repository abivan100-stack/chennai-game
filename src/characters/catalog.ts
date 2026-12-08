import * as THREE from 'three';
import { loadModel } from '../core/assets';
import { QUATERNIUS_FROM_MIXAMO, retargetClip } from './retarget';
import { applyPoliceLook } from './chennaiLook';

/** Every character model is scaled to this height (metres) when loaded. */
export const CHARACTER_HEIGHT = 1.7;

/** A ready-to-clone character: scaled, feet at y = 0, facing +z, plus its animation clips. */
export interface CharacterAsset {
  scene: THREE.Object3D;
  clips: THREE.AnimationClip[];
  /** Ground speed (m/s) the walk / run cycles were made for (playback rate = speed / this). */
  clipSpeed?: { walk: number; run: number };
  /** Mixamo body (textured: hair + skin can be varied per person, see Npc). */
  mixamo?: boolean;
  /** For face details (moustache vs bindi), see npcs/look.ts. */
  female?: boolean;
  /** Photo-real face: look.ts adds no accessories. */
  realistic?: boolean;
  /** A story character made for her part (Lakshmi): shown exactly as authored, never varied. */
  authored?: boolean;
}
/** The hero's Mixamo walk / run cover this much ground per second at 1x (as controller.ts CLIP_SPEED). */
const MIXAMO_CLIP_SPEED = { walk: 1.63, run: 5.4 };

/** Hero (Mixamo): one model file + one file per clip (clip name = file name). */
const HERO = {
  model: 'hero.glb',
  clips: ['idle', 'idle_stick', 'walk', 'run', 'jump', 'talk', 'yell', 'sit_down', 'stand_up', 'drive', 'swing', 'punch', 'combo', 'kick', 'block', 'death', 'kneel', 'kneel_idle', 'hit_react', 'sit_idle', 'push', 'hook', 'sit_talk', 'fall', 'pistol_run', 'hit_react2', 'sit_cough', 'sad', 'point', 'dig', 'argue'].map((c) => `${c}.glb`),
};
/** Hero clips baked onto every NPC rig at load: seated / driving poses and the police jab + hook. */
const SHARED_WITH_NPCS = ['sit_down', 'drive', 'punch', 'sit_idle', 'sit_talk', 'hook'];

/**
 * Background NPCs (Quaternius, CC0). `rig` = skeleton family: models of the same rig share
 * clips, and only one file per rig ships them (see scripts/build-models.mjs).
 */
export const NPC_MODELS = {
  // The police: the suited Mixamo man (a separate load), dressed in khaki at load (applyPoliceLook).
  police: { file: 'npc-mx08.glb', rig: 'mixamo' },
  // Mixamo tracksuit joggers (same skeleton as the hero: they use the hero's clips, see MIXAMO_AS).
  mx09: { file: 'npc-mx09.glb', rig: 'mixamo' },
  mx10: { file: 'npc-mx10.glb', rig: 'mixamo' },
  // Realistic Indian people (Sketchfab, Nodeaxis Interactive, CC-BY; CREDITS.md), fitted onto the hero's
  // Mixamo skeleton at build time (scripts/blender/fit_to_hero_rig.py): same clips, one atlas each.
  sfTee: { file: 'npc-sf-indian-man-in-tshirt.glb', rig: 'mixamo' }, // printed full-sleeve tee, jeans
  sfCasual: { file: 'npc-sf-indian-man-in-casuals.glb', rig: 'mixamo' }, // polo, glasses
  sfPattern: { file: 'npc-sf-indian-man-in-pattern-shirt.glb', rig: 'mixamo' }, // printed half-sleeve shirt
  sfStriped: { file: 'npc-sf-indian-overweight-man-striped-shirt.glb', rig: 'mixamo' }, // heavier man, striped shirt
  sfSuit: { file: 'npc-sf-indian-man-in-suit.glb', rig: 'mixamo' }, // suit
  sfWoman: { file: 'npc-sf-modern-indian-woman.glb', rig: 'mixamo' }, // polka-dot top, jeans
  sfWoman2: { file: 'npc-sf-modern-indian-woman-2.glb', rig: 'mixamo' }, // bright top, printed trousers
  sfOffice: { file: 'npc-sf-indian-office-woman.glb', rig: 'mixamo' }, // denim dress
  sfHoodie: { file: 'npc-sf-indian-teenager-woman-in-hoodie.glb', rig: 'mixamo' }, // printed hoodie
  // Advocate Lakshmi (story): made in-house with MPFB2 (scripts/blender/make_lakshmi_mpfb.py), on the hero skeleton.
  lakshmi: { file: 'npc-lakshmi.glb', rig: 'mixamo' },
} as const;
/** NPCs who are women (the rest are men). */
const FEMALE: string[] = ['sfWoman', 'sfWoman2', 'sfOffice', 'sfHoodie', 'lakshmi'];
/** Photo-real faces: no added moustache / bindi / glasses (those suit the low-detail faces only). */
const REALISTIC = (id: string) => id.startsWith('sf') || id === 'lakshmi';
/** Mixamo NPCs: hero clip -> the name NPC code plays (plus every hero clip under its own name). */
const MIXAMO_AS: Record<string, string> = { hit_react: 'hit', death: 'fall', talk: 'wave', idle: 'idle2' };
export type NpcModelId = keyof typeof NPC_MODELS;

/** Scale to CHARACTER_HEIGHT, stand on y = 0, cast shadows, precompute bounds for culling. */
function fit(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  root.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    o.castShadow = true;
    o.skeleton.update(); // bone matrices start zeroed; bounds need the bind pose
    o.computeBoundingBox();
    o.computeBoundingSphere(); // clones copy this, so they never cull against an empty sphere
    box.union(o.boundingBox!.clone().applyMatrix4(o.matrixWorld));
  });
  const scale = CHARACTER_HEIGHT / (box.max.y - box.min.y);
  root.scale.multiplyScalar(scale);
  root.position.y -= box.min.y * scale;
  return root;
}

/**
 * The hero's clips move the Hips to the hero's hip height. On a body with longer / shorter legs
 * that sinks it into the ground / lifts it off. Scale each clip's Hips position track by the
 * ratio of rest hip heights (other tracks are shared, not copied).
 */
function fitHipsTo(clips: THREE.AnimationClip[], from: THREE.Object3D, to: THREE.Object3D) {
  const a = from.getObjectByName('Hips');
  const b = to.getObjectByName('Hips');
  if (!a || !b || !a.position.lengthSq()) return clips;
  const k = b.position.length() / a.position.length(); // rest offsets point "up" in the armature's own axes
  if (Math.abs(k - 1) < 0.01) return clips;
  return clips.map((c) => {
    const tracks = c.tracks.map((t) => {
      if (t.name !== 'Hips.position') return t;
      const scaled = t.clone();
      for (let i = 0; i < scaled.values.length; i++) scaled.values[i] *= k;
      return scaled;
    });
    return new THREE.AnimationClip(c.name, c.duration, tracks);
  });
}

/** No shine: Mixamo materials come out glossy (they mirrored the town's lights); make cloth and skin matte. */
function matte(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m || !(o as THREE.Mesh).isMesh) return;
    m.roughness = 1;
    m.metalness = 0;
    m.roughnessMap = null;
    m.metalnessMap = null;
    m.envMapIntensity = 0.5;
    m.needsUpdate = true;
  });
}

export async function loadCharacters() {
  const heroFiles = [HERO.model, ...HERO.clips].map(loadModel);
  const npcIds = Object.keys(NPC_MODELS) as NpcModelId[];
  const npcFiles = npcIds.map((id) => loadModel(NPC_MODELS[id].file));
  const [heroModel, ...heroClips] = await Promise.all(heroFiles);
  const npcGltfs = await Promise.all(npcFiles);

  const hero: CharacterAsset = { scene: fit(heroModel.scene), clips: heroClips.flatMap((g) => g.animations) };

  const npcs = new Map<NpcModelId, CharacterAsset>();
  npcIds.forEach((id, i) => npcs.set(id, { scene: fit(npcGltfs[i].scene), clips: [] }));

  // Clips per rig: the rig's own (from the one file that ships them) + hero clips retargeted once per rig.
  const rigClips = new Map<string, THREE.AnimationClip[]>();
  const renamed = hero.clips.filter((c) => MIXAMO_AS[c.name]).map((c) => Object.assign(c.clone(), { name: MIXAMO_AS[c.name] }));
  rigClips.set('mixamo', [...hero.clips, ...renamed]);
  npcIds.forEach((id, i) => {
    const rig = NPC_MODELS[id].rig;
    if (rig === 'mixamo' || !npcGltfs[i].animations.length) return;
    const extra = hero.clips
      .filter((c) => SHARED_WITH_NPCS.includes(c.name))
      .map((c) => retargetClip(hero.scene, npcs.get(id)!.scene, c, QUATERNIUS_FROM_MIXAMO));
    rigClips.set(rig, [...npcGltfs[i].animations, ...extra]);
  });
  for (const id of npcIds) {
    const a = npcs.get(id)!;
    a.clips = rigClips.get(NPC_MODELS[id].rig) ?? [];
    if (NPC_MODELS[id].rig === 'mixamo') {
      a.clips = fitHipsTo(a.clips, hero.scene, a.scene);
      matte(a.scene);
      if (id === 'police') applyPoliceLook(a.scene);
      Object.assign(a, { clipSpeed: MIXAMO_CLIP_SPEED, mixamo: true, female: FEMALE.includes(id), realistic: REALISTIC(id), authored: id === 'lakshmi' });
    }
  }
  return { hero, npcs };
}
