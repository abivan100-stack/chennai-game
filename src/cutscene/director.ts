import * as THREE from 'three';
import type { Input } from '../core/input';

/**
 * Plays a cutscene: camera shots (eased moves with a little handheld sway), timed cues (actors,
 * sounds, focus), subtitles in Tanglish with an English line under them, letterbox bars, fades
 * and a title card. Hold Space to skip. When it ends the camera eases back into the game camera.
 *
 * A scene is data (see opening.ts): times are seconds from the start. The overlay is plain DOM
 * (#cine in index.html); while a scene plays the body has class `cinema`, which hides the HUD.
 */
const HANDHELD = 0.025; // m of slow camera sway
const HANDHELD_TURN = 0.004; // rad
const SKIP_HOLD = 1.1; // s holding Space to skip
const BLEND_OUT = 1.6; // s from the last shot into the game camera
const LETTERBOX = '11vh';

export type Ease = 'inOut' | 'out' | 'in' | 'linear';
export type Point = THREE.Vector3 | (() => THREE.Vector3);
export interface CamKey {
  pos: Point;
  look: Point;
  fov?: number;
}
export interface Shot {
  at: number;
  dur: number;
  from: CamKey;
  to: CamKey;
  ease?: Ease;
  /** Sway strength (1 = default handheld, 0 = locked off). */
  sway?: number;
  /** Shallow focus on this point (null / missing = everything sharp). */
  focus?: Point;
  focusRange?: number;
}
export interface Line {
  at: number;
  dur: number;
  who: string;
  /** What they say (Tanglish). */
  line: string;
  /** English under it, smaller. */
  en: string;
}
export interface Cue {
  at: number;
  run: () => void;
}
export interface CutScene {
  length: number;
  shots: Shot[];
  lines: Line[];
  cues: Cue[];
  /** Every frame while it plays (actors, props), with the scene time. */
  tick?: (dt: number, t: number) => void;
  /** Fade in from black over the first seconds. */
  fadeIn?: number;
  /** Called once when the scene is over (skipped = the player held Space). */
  end: (skipped: boolean) => void;
}

const ease = (e: Ease, t: number) => {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  if (e === 'linear') return c;
  if (e === 'in') return c * c * c;
  if (e === 'out') return 1 - Math.pow(1 - c, 3);
  return c * c * c * (c * (c * 6 - 15) + 10); // smootherstep: soft start and landing
};
const get = (p: Point, out: THREE.Vector3) => out.copy(typeof p === 'function' ? p() : p);

export interface DirectorHooks {
  /** Shallow focus (post-processing depth of field); null = off. */
  focus: (p: THREE.Vector3 | null, range?: number) => void;
}

export class Director {
  private scene: CutScene | null = null;
  private t = 0;
  private cueI = 0;
  private skipHeld = 0;
  private blendT = -1;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly hooks: DirectorHooks;
  private readonly baseFov: number;
  private readonly pos = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly focusAt = new THREE.Vector3();
  private readonly lastPos = new THREE.Vector3();
  private readonly lastQ = new THREE.Quaternion();
  private lastFov = 0;
  private readonly el = document.getElementById('cine')!;
  private readonly sub = document.getElementById('cine-sub')!;
  private readonly fade = document.getElementById('cine-fade')!;
  private readonly title = document.getElementById('cine-title')!;
  private readonly skip = document.getElementById('cine-skip')!;
  private line: Line | null = null;
  /** Slow motion: the game multiplies its frame time by this while a scene plays (1 = normal). */
  timeScale = 1;

  constructor(camera: THREE.PerspectiveCamera, hooks: DirectorHooks) {
    this.camera = camera;
    this.hooks = hooks;
    this.baseFov = camera.fov;
  }

  /** A scene is playing (input belongs to it). */
  get active() {
    return !!this.scene;
  }

  /** Easing back into the game camera after a scene. */
  get blending() {
    return this.blendT >= 0;
  }

  /** Black screen with a message, before the scene starts (e.g. waiting for the first click). */
  hold(message: string) {
    document.body.classList.add('cinema');
    this.fadeTo(1, 0);
    this.el.style.setProperty('--bar', LETTERBOX);
    this.title.replaceChildren(Object.assign(document.createElement('small'), { textContent: message }));
    this.title.classList.add('show');
  }

  play(scene: CutScene) {
    scene.cues.sort((a, b) => a.at - b.at);
    this.scene = scene;
    this.t = 0;
    this.cueI = 0;
    this.skipHeld = 0;
    this.blendT = -1;
    document.body.classList.add('cinema');
    this.el.style.setProperty('--bar', LETTERBOX);
    this.title.classList.remove('show');
    this.fadeTo(1, 0);
    this.fadeTo(0, scene.fadeIn ?? 2.5);
  }

  /** Fade the screen to black (1) or back (0) over `seconds`. */
  fadeTo(black: number, seconds: number) {
    this.fade.style.transition = `opacity ${seconds}s ease-in-out`;
    this.fade.style.opacity = String(black);
  }

  /** Big centred title (null hides it). */
  showTitle(main: string | null, ta = '', small = '') {
    if (!main) return void this.title.classList.remove('show');
    const div = (cls: string, text: string) => Object.assign(document.createElement('div'), { className: cls, textContent: text });
    this.title.replaceChildren(div('t-main', main), ...(ta ? [div('t-ta', ta)] : []), ...(small ? [div('t-small', small)] : []));
    this.title.classList.add('show');
  }

  private asking: { n: number; pick: (i: number) => void } | null = null;
  private wall = 0; // real seconds while asking (the scene clock is paused)

  /**
   * A choice for the player: the scene clock stops, the options show (keys 1..n), and pick(i)
   * runs with the chosen index; then the scene goes on. Reactions can be shown with say().
   */
  ask(question: string, options: string[], pick: (i: number) => void) {
    const el = document.getElementById('cine-ask')!;
    const div = (cls: string, text: string) => Object.assign(document.createElement('div'), { className: cls, textContent: text });
    el.replaceChildren(div('a-q', question), ...options.map((o, i) => div('a-o', `${i + 1}   ${o}`)), div('a-k', `Press 1-${options.length}`));
    el.classList.add('show');
    this.showLine(null);
    this.asking = { n: options.length, pick };
  }

  /** A line of dialogue now (on top of the scene's own), for `dur` seconds of scene time. */
  say(who: string, line: string, en: string, dur = 3.5) {
    this.scene?.lines.push({ at: this.t, dur, who, line, en });
  }

  /** Small caption at the top left ("Mylapore, Chennai · kaalai 6:20"). */
  caption(text: string | null) {
    const el = document.getElementById('cine-cap')!;
    el.textContent = text ?? '';
    el.classList.toggle('show', !!text);
  }

  /**
   * Once per frame, after the game camera has been placed. Positions the camera for the current
   * shot (or blends from the last shot into the game camera after the scene).
   */
  update(dt: number, input: Input) {
    const s = this.scene;
    if (!s) return this.blendOut(dt);
    if (this.asking) {
      // Waiting on the player: the scene clock holds (actors keep breathing, the camera stays on
      // its shot), no skipping past a choice.
      this.wall += dt;
      const a = this.asking;
      for (let i = 0; i < a.n; i++) {
        if (!input.wasPressed(`Digit${i + 1}`)) continue;
        this.asking = null;
        document.getElementById('cine-ask')!.classList.remove('show');
        a.pick(i);
        break;
      }
      s.tick?.(dt, this.t);
    } else {
      this.t += dt;
      while (this.cueI < s.cues.length && s.cues[this.cueI].at <= this.t) s.cues[this.cueI++].run();
      if (this.scene !== s) return; // a cue ended it
      s.tick?.(dt, this.t);
      this.showLine(s.lines.find((l) => this.t >= l.at && this.t < l.at + l.dur) ?? null);

      // Hold Space to skip (a tap does nothing: no accidental skips).
      this.skipHeld = input.isDown('Space') ? this.skipHeld + dt : Math.max(0, this.skipHeld - dt * 2);
      this.skip.style.setProperty('--p', String(Math.min(1, this.skipHeld / SKIP_HOLD)));
      if (this.skipHeld >= SKIP_HOLD) return this.finish(true);
    }

    let shot = s.shots[0]; // the last shot that has started (no copy of the list every frame)
    for (let i = s.shots.length - 1; i >= 0; i--) {
      if (this.t >= s.shots[i].at) {
        shot = s.shots[i];
        break;
      }
    }
    const k = ease(shot.ease ?? 'inOut', (this.t - shot.at) / shot.dur);
    this.pos.lerpVectors(get(shot.from.pos, this.a), get(shot.to.pos, this.b), k);
    this.look.lerpVectors(get(shot.from.look, this.a), get(shot.to.look, this.b), k);
    const fov = THREE.MathUtils.lerp(shot.from.fov ?? this.baseFov, shot.to.fov ?? shot.from.fov ?? this.baseFov, k);
    // Handheld: a few slow, unrelated sines (never a perfectly locked frame, never shaky).
    const sway = HANDHELD * (shot.sway ?? 1);
    const t = this.t + this.wall; // the handheld drift goes on while a choice waits
    this.pos.x += Math.sin(t * 0.61 + 1.3) * sway + Math.sin(t * 1.37) * sway * 0.35;
    this.pos.y += Math.sin(t * 0.83 + 0.4) * sway * 0.7;
    this.pos.z += Math.sin(t * 0.47 + 2.1) * sway;
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    this.camera.rotateZ(Math.sin(t * 0.53) * HANDHELD_TURN * (shot.sway ?? 1));
    if (this.camera.fov !== fov) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    this.hooks.focus(shot.focus ? get(shot.focus, this.focusAt) : null, shot.focusRange);
    this.lastPos.copy(this.camera.position);
    this.lastQ.copy(this.camera.quaternion);
    this.lastFov = fov;
    if (this.t >= s.length) this.finish(false);
  }

  /** End the scene now (the scene's last cue calls this, or a skip). */
  finish(skipped: boolean) {
    const s = this.scene;
    if (!s) return;
    this.scene = null;
    this.timeScale = 1;
    this.showLine(null);
    this.showTitle(null);
    this.caption(null);
    this.hooks.focus(null);
    this.skip.style.setProperty('--p', '0');
    this.el.style.setProperty('--bar', '0px');
    document.body.classList.remove('cinema');
    this.blendT = 0;
    if (skipped) {
      // Cut through black: the end state can be set up under it.
      this.fadeTo(1, 0);
      this.fadeTo(0, 1.2);
      this.blendT = BLEND_OUT; // no camera blend after a cut
    }
    s.end(skipped);
  }

  /** After the scene: ease from the last cinematic frame into wherever the game camera is now. */
  private blendOut(dt: number) {
    if (this.blendT < 0) return;
    this.blendT += dt;
    const k = ease('inOut', this.blendT / BLEND_OUT);
    if (k >= 1) {
      this.blendT = -1;
      if (this.camera.fov !== this.baseFov) {
        this.camera.fov = this.baseFov;
        this.camera.updateProjectionMatrix();
      }
      return;
    }
    this.camera.position.lerpVectors(this.lastPos, this.camera.position, k);
    this.camera.quaternion.slerpQuaternions(this.lastQ, this.camera.quaternion, k);
    this.camera.fov = THREE.MathUtils.lerp(this.lastFov, this.baseFov, k);
    this.camera.updateProjectionMatrix();
  }

  private showLine(l: Line | null) {
    if (l === this.line) return;
    this.line = l;
    if (!l) return void this.sub.classList.remove('show');
    const who = Object.assign(document.createElement('div'), { className: 's-who', textContent: l.who });
    const line = Object.assign(document.createElement('div'), { className: 's-line', textContent: l.line });
    const en = Object.assign(document.createElement('div'), { className: 's-en', textContent: l.en });
    this.sub.replaceChildren(who, line, en);
    this.sub.classList.add('show');
  }
}
