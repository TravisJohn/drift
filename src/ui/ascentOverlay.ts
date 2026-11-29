/**
 * AscentOverlay - the Hadal ascent's screen: the climb itself (drawn into
 * the game's WebGL canvas), the HUD over it, pause and results.
 *
 * Like the Vesper overlay it owns its keys while open, so nothing leaks
 * into the ship's drone. The game drives it: `update(dt)` once per fixed
 * step (rules and camera) and `render(renderer, alpha)` once per frame,
 * which draws between the last two steps so motion stays smooth at any
 * frame rate (D8).
 *
 * Controls: A/D or arrows move; Space, W or Up jumps off a platform, and
 * each tap in open water is a swim stroke (a few per charge, refilled on a
 * platform); R winches back to the last checkpoint; Esc or P pauses
 * (from the pause, Q returns to the ship). After surfacing, Enter returns.
 * Hiding the page pauses; losing focus lets go of held keys.
 */
import type * as THREE from 'three';
import { AscentCamera } from '../ascent/ascentCamera';
import { type AscentFrame, AscentRenderer } from '../ascent/ascentRenderer';
import { type AscentEvent, AscentRun } from '../ascent/ascentRun';
import { gameConfig } from '../config/gameConfig';
import { el } from './dashboard/panel';

/** surfaced: the robot reached the pickup. abandoned: the player went back early. */
export type AscentOutcome = 'surfaced' | 'abandoned';

export interface AscentCallbacks {
  /** The player left the climb. The overlay has closed. */
  onEnd(outcome: AscentOutcome, seconds: number): void;
}

/** Whatever draws the climb (stubbed in tests, where there is no WebGL). */
export interface AscentDrawer {
  render(renderer: THREE.WebGLRenderer, frame: AscentFrame): void;
  dispose(): void;
}

export interface AscentOverlayOptions {
  readonly makeDrawer?: (run: AscentRun) => AscentDrawer;
  /** Viewport width / height, for the camera's edge clamping. */
  readonly aspect?: () => number;
}

const LEFT = new Set(['KeyA', 'ArrowLeft']);
const RIGHT = new Set(['KeyD', 'ArrowRight']);
const JUMP = new Set(['Space', 'KeyW', 'ArrowUp']);
/** Keys the browser would otherwise act on (scrolling). */
const SWALLOW = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

interface Hud {
  depth: HTMLElement;
  strokes: HTMLElement;
  pips: HTMLElement[];
  marker: HTMLElement;
  notice: HTMLElement;
  pause: HTMLElement;
  results: HTMLElement;
  resultsTime: HTMLElement;
}

interface Pose {
  x: number;
  y: number;
  camX: number;
  camY: number;
}

/** Seconds the thruster glows after a stroke. */
const THRUST_GLOW_SECONDS = 0.35;

/** How bright the thruster is, 1 at a stroke fading to 0. */
export function thrustGlow(sinceStroke: number): number {
  return Math.max(0, 1 - sinceStroke / THRUST_GLOW_SECONDS);
}

export function formatClimbTime(seconds: number): string {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

export class AscentOverlay {
  private root: HTMLDivElement | null = null;
  private hud: Hud | null = null;
  private run: AscentRun | null = null;
  private camera: AscentCamera | null = null;
  private drawer: AscentDrawer | null = null;
  private callbacks: AscentCallbacks | null = null;
  private readonly keys = new Set<string>();
  /**
   * A jump key went down since the last step. Swimming is tapping, and a
   * quick tap can go down and up between two steps when frames drop; the
   * latch makes sure every tap still reaches the rules once.
   */
  private tapped = false;
  private paused = false;
  private noticeLeft = 0;
  private previous: Pose = { x: 0, y: 0, camX: 0, camY: 0 };

  constructor(private readonly options: AscentOverlayOptions = {}) {}

  get isOpen(): boolean {
    return this.root !== null;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** The climb in progress, for tests and the game's debug snapshot. */
  get state(): AscentRun | null {
    return this.run;
  }

  open(callbacks: AscentCallbacks, parent: HTMLElement = document.body): void {
    if (this.root) this.close();
    this.callbacks = callbacks;
    this.run = new AscentRun();
    this.paused = false;
    this.noticeLeft = 0;
    this.camera = new AscentCamera(this.run.level.width, this.target(this.run));
    this.camera.snap(this.target(this.run), this.aspect());
    this.previous = this.pose();
    this.drawer = (this.options.makeDrawer ?? ((run) => new AscentRenderer(run.level)))(this.run);

    this.root = el('div');
    this.root.id = 'ascent';
    this.hud = this.buildHud(this.root);
    parent.appendChild(this.root);
    this.refreshHud();

    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  /** Tear everything down without telling anyone (the caller knows). */
  close(): void {
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.drawer?.dispose();
    this.root?.remove();
    this.root = null;
    this.hud = null;
    this.run = null;
    this.camera = null;
    this.drawer = null;
    this.callbacks = null;
    this.releaseKeys();
    this.paused = false;
  }

  /** One fixed step of the climb. */
  update(dt: number): void {
    const run = this.run;
    const camera = this.camera;
    if (!run || !camera || this.paused) return;
    this.previous = this.pose();
    const events = run.step(dt, this.input());
    this.tapped = false;
    this.react(events);
    camera.update(dt, this.target(run), this.aspect());
    if (this.noticeLeft > 0) {
      this.noticeLeft -= dt;
      if (this.noticeLeft <= 0 && this.hud) this.hud.notice.hidden = true;
    }
    this.refreshHud();
  }

  /** Draw the climb between the last two steps (`alpha` 0..1). */
  render(renderer: THREE.WebGLRenderer, alpha: number): void {
    const run = this.run;
    if (!run || !this.drawer) return;
    const now = this.pose();
    const a = this.paused ? 1 : Math.min(1, Math.max(0, alpha));
    const mix = (from: number, to: number): number => from + (to - from) * a;
    this.drawer.render(renderer, {
      robotX: mix(this.previous.x, now.x),
      robotY: mix(this.previous.y, now.y),
      facing: run.robot.facing,
      thrust: thrustGlow(run.robot.sinceStroke),
      checkpoint: run.checkpoint.index,
      cameraX: mix(this.previous.camX, now.camX),
      cameraY: mix(this.previous.camY, now.camY),
    });
  }

  // --- Rules to screen ---

  private react(events: readonly AscentEvent[]): void {
    for (const event of events) {
      switch (event.type) {
        case 'checkpoint':
          this.notify(`Marker ${event.index} logged`);
          break;
        case 'caught':
          this.snapView();
          this.notify(`Tether caught you - back to marker ${event.checkpoint}`);
          break;
        case 'recalled':
          this.snapView();
          this.notify(`Winched back to marker ${event.checkpoint}`);
          break;
        case 'strokesEmpty':
          this.notify('Out of strokes - find a platform to recharge');
          break;
        case 'surfaced':
          this.showResults(event.seconds);
          break;
        default:
          break;
      }
    }
  }

  /** After a teleport, draw from the new spot instead of sweeping to it. */
  private snapView(): void {
    if (!this.run || !this.camera) return;
    this.camera.snap(this.target(this.run), this.aspect());
    this.previous = this.pose();
  }

  private notify(text: string): void {
    if (!this.hud) return;
    this.hud.notice.textContent = text;
    this.hud.notice.hidden = false;
    this.noticeLeft = gameConfig.ascent.noticeSeconds;
  }

  private showResults(seconds: number): void {
    if (!this.hud) return;
    this.hud.resultsTime.textContent = formatClimbTime(seconds);
    this.hud.results.hidden = false;
    this.hud.notice.hidden = true;
    this.releaseKeys();
  }

  private refreshHud(): void {
    const run = this.run;
    const hud = this.hud;
    if (!run || !hud) return;
    const metres = run.depth * gameConfig.ascent.metresPerTile;
    hud.depth.textContent = `${metres.toFixed(1)} m`;
    const left = run.robot.strokes;
    hud.pips.forEach((pip, i) => pip.classList.toggle('spent', i >= left));
    hud.strokes.setAttribute('aria-valuenow', String(left));
    hud.strokes.classList.toggle('low', left <= 1);
    const total = run.level.checkpoints.length - 1;
    hud.marker.textContent = `Marker ${run.checkpoint.index} / ${total}`;
  }

  // --- Helpers ---

  private target(run: AscentRun): { x: number; y: number; facing: number } {
    return { x: run.robot.body.x, y: run.robot.body.y, facing: run.robot.facing };
  }

  private pose(): Pose {
    return {
      x: this.run?.robot.body.x ?? 0,
      y: this.run?.robot.body.y ?? 0,
      camX: this.camera?.x ?? 0,
      camY: this.camera?.y ?? 0,
    };
  }

  private aspect(): number {
    const read = this.options.aspect ?? (() => window.innerWidth / Math.max(1, window.innerHeight));
    return read();
  }

  private input(): { move: number; jump: boolean } {
    const has = (set: Set<string>): boolean => [...set].some((code) => this.keys.has(code));
    return { move: (has(RIGHT) ? 1 : 0) - (has(LEFT) ? 1 : 0), jump: has(JUMP) || this.tapped };
  }

  /** Let go of everything held, and forget a tap not yet used. */
  private releaseKeys(): void {
    this.keys.clear();
    this.tapped = false;
  }

  private setPaused(paused: boolean): void {
    this.paused = paused;
    this.releaseKeys();
    if (this.hud) this.hud.pause.hidden = !paused;
  }

  private leave(outcome: AscentOutcome): void {
    const callbacks = this.callbacks;
    const seconds = this.run?.time ?? 0;
    this.close();
    callbacks?.onEnd(outcome, seconds);
  }

  // --- DOM ---

  private buildHud(root: HTMLDivElement): Hud {
    const gauge = el('div', 'gauge');
    const depthLabel = el('span', 'label', 'Depth');
    const depth = el('strong', 'depth');
    const total = gameConfig.ascent.swim.strokes;
    const strokes = el('div', 'strokes');
    strokes.setAttribute('role', 'meter');
    strokes.setAttribute('aria-label', 'Swim strokes left');
    strokes.setAttribute('aria-valuemin', '0');
    strokes.setAttribute('aria-valuemax', String(total));
    const pips = Array.from({ length: total }, () => el('i'));
    strokes.append(...pips);
    const marker = el('span', 'marker');
    gauge.append(depthLabel, depth, el('span', 'label', 'Strokes'), strokes, marker);

    const title = el('div', 'title', 'Hadal ascent - diving unit feed');
    const notice = el('div', 'notice');
    notice.setAttribute('role', 'status');
    notice.hidden = true;
    const hint = el(
      'div',
      'hint',
      'A / D move · Space jump · tap Space in water to swim up · land to recharge · R recall · Esc pause',
    );

    const pause = el('div', 'panel');
    pause.hidden = true;
    pause.append(
      el('h2', '', 'Paused'),
      el('p', '', 'Enter or Esc to resume · Q to return to the ship'),
    );

    const results = el('div', 'panel');
    results.hidden = true;
    const resultsTime = el('strong', 'time');
    results.append(
      el('h2', '', 'Surfaced'),
      el('p', '', 'The pickup has the diving unit. Climb time'),
      resultsTime,
      el('p', '', 'Enter to return to the ship'),
    );

    root.append(title, gauge, notice, hint, pause, results);
    return { depth, strokes, pips, marker, notice, pause, results, resultsTime };
  }

  // --- Input ---

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (SWALLOW.has(event.code)) event.preventDefault();
    const run = this.run;
    if (!run) return;
    const code = event.code;

    if (run.mode === 'surfaced') {
      if (code === 'Enter' && !event.repeat) this.leave('surfaced');
      return;
    }
    if (event.repeat) {
      return;
    }
    if (this.paused) {
      if (code === 'KeyQ') this.leave('abandoned');
      else if (code === 'Enter' || code === 'Escape' || code === 'KeyP') this.setPaused(false);
      event.preventDefault();
      return;
    }
    if (code === 'Escape' || code === 'KeyP') {
      event.preventDefault();
      this.setPaused(true);
      return;
    }
    if (code === 'KeyR') {
      this.react(run.recall());
      this.refreshHud();
      return;
    }
    if (JUMP.has(code)) this.tapped = true;
    if (LEFT.has(code) || RIGHT.has(code) || JUMP.has(code)) this.keys.add(code);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly onBlur = (): void => {
    this.releaseKeys();
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden && this.run?.mode === 'climbing' && !this.paused) this.setPaused(true);
  };
}
