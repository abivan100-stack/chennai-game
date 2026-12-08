import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Animator, type PlayOptions } from '../characters/animator';
import { CHARACTER_HEIGHT, type CharacterAsset } from '../characters/catalog';
import { reachCCD } from '../characters/ik';
import { varyLook } from '../npcs/look';

const WALK_SPEED = 1.15; // m/s: unhurried; the clip is matched to it
const OLD_WALK_SPEED = 0.75;
const TURN_RATE = 5;
const ARRIVE = 0.12;
const SKIN_SHADOW = true;

const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export interface ActorOptions {
  name: string;
  /** Look seed (same name = same skin / hair / clothes as varyLook would give a pedestrian). */
  seed?: string;
  height?: number;
  /** Recolour the hair (grey for the old man). */
  hair?: THREE.ColorRepresentation;
  old?: boolean; // walks slower, a little stooped
}

/**
 * A character a cutscene moves by hand: no physics, no AI. Walks to points, plays clips, can
 * sit with its hips pinned to a seat on a moving thing (the auto's back bench) and reach a hand
 * towards a point (IK). Removed with dispose() when the scene ends.
 */
export class Actor {
  readonly root = new THREE.Group();
  readonly animator: Animator;
  readonly name: string;
  private readonly body: THREE.Object3D;
  private readonly hips: THREE.Object3D;
  readonly hand: THREE.Object3D;
  private readonly arm: [THREE.Object3D, THREE.Object3D, THREE.Object3D];
  private readonly clipSpeed: number;
  private readonly speed: number;
  private goal: THREE.Vector3 | null = null;
  private faceYaw: number | null = null;
  private seat: { on: THREE.Object3D; hips: THREE.Vector3; yaw: number } | null = null;
  private reach: { to: THREE.Vector3; w: number; goal: number } | null = null;
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();
  private stoop = 0;
  /** Radians the head (and a little of the spine) hangs forward: a body that can't hold itself up. */
  slump = 0;

  constructor(scene: THREE.Scene, asset: CharacterAsset, opts: ActorOptions) {
    this.name = opts.name;
    this.body = cloneSkinned(asset.scene);
    const build = asset.mixamo && !asset.authored ? varyLook(this.body, asset, opts.seed ?? opts.name, !!asset.female) : 1;
    if (opts.hair !== undefined) {
      this.body.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if ((o as THREE.Mesh).isMesh && m && /hair|brow|beard/i.test(m.name)) m.color.set(opts.hair!);
      });
    }
    const s = (opts.height ?? CHARACTER_HEIGHT) / CHARACTER_HEIGHT;
    this.root.add(this.body);
    this.root.scale.set(s * build, s, s * build);
    this.body.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      o.castShadow = SKIN_SHADOW;
      o.frustumCulled = false; // posed far from the bind pose (lying, kneeling): its bounds would cull it in close-ups
    });
    scene.add(this.root);
    this.animator = new Animator(this.body, asset.clips);
    this.animator.play('idle', { fade: 0 });
    const b = (n: string) => this.body.getObjectByName(n)!;
    this.hips = b('Hips');
    this.hand = b('RightHand');
    this.arm = [b('RightArm'), b('RightForeArm'), b('RightHand')];
    this.clipSpeed = asset.clipSpeed?.walk ?? 1.3;
    this.speed = opts.old ? OLD_WALK_SPEED : WALK_SPEED;
    this.stoop = opts.old ? 0.12 : 0;
  }

  get position() {
    return this.root.position;
  }

  /** Stand here facing yaw (feet on y). */
  place(p: THREE.Vector3, yaw: number) {
    this.seat = null;
    this.root.position.copy(p);
    this.root.rotation.set(0, yaw, 0);
    this.faceYaw = yaw;
    this.goal = null;
  }

  /** Walk to p, then stand facing `yaw` (or keep facing the way they walked). */
  walkTo(p: THREE.Vector3, yaw?: number) {
    this.goal = p.clone();
    this.faceYaw = yaw ?? null;
    this.animator.play('walk', { fade: 0.35 });
    this.animator.setSpeed(this.speed / this.clipSpeed);
  }

  get walking() {
    return !!this.goal;
  }

  /** Turn (smoothly) to face a point. */
  lookAt(p: THREE.Vector3) {
    this.faceYaw = Math.atan2(p.x - this.root.position.x, p.z - this.root.position.z);
  }

  play(clip: string, opts: PlayOptions = {}) {
    if (this.disposed) return; // a scene's delayed cue can land after it was skipped
    this.animator.play(clip, { fade: 0.4, ...opts });
    this.animator.setSpeed(1);
  }

  /**
   * Sit on a seat that belongs to `on` (e.g. the auto group): hips at `hips` (in `on`'s space),
   * facing `yaw` (in `on`'s space). The clip should be a seated one.
   */
  sit(on: THREE.Object3D, hips: THREE.Vector3, yaw: number, clip = 'sit_idle') {
    on.attach(this.root);
    this.seat = { on, hips: hips.clone(), yaw };
    this.goal = null;
    this.play(clip, { fade: 0.5 });
  }

  /** Off the seat and back into the world, feet at p. */
  standAt(scene: THREE.Scene, p: THREE.Vector3, yaw: number) {
    scene.attach(this.root);
    this.place(p, yaw);
    this.play('idle', { fade: 0.5 });
  }

  /** Reach the right hand towards a world point (weight eases in); null lowers it. */
  reachTo(p: THREE.Vector3 | null) {
    if (p) this.reach = { to: p, w: this.reach?.w ?? 0, goal: 1 };
    else if (this.reach) this.reach.goal = 0;
  }

  update(dt: number) {
    const r = this.root;
    if (this.goal && !this.seat) {
      const dx = this.goal.x - r.position.x;
      const dz = this.goal.z - r.position.z;
      const d = Math.hypot(dx, dz);
      if (d < ARRIVE) {
        this.goal = null;
        this.play('idle', { fade: 0.45 });
      } else {
        const step = Math.min(d, this.speed * dt);
        r.position.x += (dx / d) * step;
        r.position.z += (dz / d) * step;
        r.position.y += (this.goal.y - r.position.y) * Math.min(1, dt * 6);
        const yaw = Math.atan2(dx, dz);
        r.rotation.y += angleDelta(r.rotation.y, yaw) * (1 - Math.exp(-TURN_RATE * dt));
      }
    } else if (this.faceYaw !== null && !this.seat) {
      r.rotation.y += angleDelta(r.rotation.y, this.faceYaw) * (1 - Math.exp(-TURN_RATE * dt));
    }
    this.animator.update(dt);
    if (this.stoop) {
      // An old man's walk: a little forward bend at the top of the spine.
      const spine = this.body.getObjectByName('Spine2');
      if (spine) spine.rotation.x += this.stoop;
    }
    if (this.slump) {
      // Limp: head dropped forward and to one side, shoulders sagging (someone who isn't sitting up by himself).
      const head = this.body.getObjectByName('Head');
      const spine = this.body.getObjectByName('Spine1');
      if (head) {
        head.rotation.x += this.slump;
        head.rotation.z += this.slump * 0.5;
      }
      if (spine) spine.rotation.x += this.slump * 0.4;
    }
    if (this.seat) {
      // Pin the hips onto the seat (the clip's own hip height doesn't match the bench).
      const { on, hips, yaw } = this.seat;
      r.rotation.set(0, yaw, 0);
      on.updateMatrixWorld();
      r.updateMatrixWorld(true);
      const now = on.worldToLocal(this.hips.getWorldPosition(this.tmp));
      r.position.add(this.tmp2.copy(hips).sub(now));
    }
    if (this.reach) {
      const k = this.reach;
      k.w += (k.goal - k.w) * (1 - Math.exp(-3.2 * dt));
      if (k.goal === 0 && k.w < 0.01) this.reach = null;
      else {
        r.updateMatrixWorld(true);
        // Blend from where the clip holds the hand to the target.
        const from = this.arm[2].getWorldPosition(this.tmp);
        reachCCD(this.arm[0], this.arm[1], this.arm[2], from.lerp(k.to, k.w), 3);
      }
    }
  }

  private disposed = false;
  dispose() {
    this.disposed = true;
    this.animator.dispose();
    this.root.removeFromParent();
  }
}
