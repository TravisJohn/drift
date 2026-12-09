/**
 * CombatOverlay - the tactical fight's screen: the hologram canvas, the
 * ship's readouts, the AI's lines, pause and results.
 *
 * Like the other overlays it owns its keys and mouse while open, so
 * nothing leaks into the drone. The game drives it: `update(dt)` once per
 * fixed step (the rules) and `render(now)` once per frame (the drawing).
 *
 * Three views of the same fight, stepped through with C at any time: the
 * tactical hologram (top-down), the cockpit (first person, always looking
 * forward) and the chase view (from just behind the pilot's fighter). The
 * choice is kept between fights. In all of them the mouse aims the
 * swivelling guns; the hull never turns.
 *
 * Controls in both: W / ↑ and S / ↓ step the forward speed (taps; each
 * setting stays until changed). In tactical, A / ← and D / → step the
 * sideways drift the same way; in the cockpit and chase views they drift only while held,
 * and the ship glides back to straight on release. Left click or Space fires; right click or R launches a
 * missile once locked; Shift boosts while held (hard toward the drift if
 * one is set, else forward; the boost bar runs down); Esc or P pauses (Q there
 * retreats). Play/Resume explicitly captures the mouse; Escape releases it.
 * Hiding the page or losing focus pauses and clears held inputs.
 */
import { gameConfig } from '../config/gameConfig';
import { ChaseRenderer } from '../combat/chaseRenderer';
import { CockpitRenderer } from '../combat/cockpitRenderer';
import { CombatRenderer } from '../combat/combatRenderer';
import {
  type CombatView,
  type CombatViewId,
  type PilotState,
  isFlightView,
  nextView,
} from '../combat/combatView';
import { CombatSim } from '../combat/combatSim';
import {
  type CombatEvent,
  type CombatInput,
  type CombatSnapshot,
  type DifficultyId,
  type PlayerShip,
} from '../combat/combatTypes';
import { type Vec2, vec2 } from '../combat/vec2';
import { CombatVoice, momentFor } from '../content/combatLines';
import { el } from './dashboard/panel';
import { CombatPreferences, COMBAT_DEFAULTS } from '../state/combatPreferences';
import { boundAim, moveAim } from '../combat/aimPointer';

export type CombatOutcome = 'won' | 'lost' | 'retreated';

export interface CombatCallbacks {
  /** The fight is over and the player chose to leave. The overlay has closed. */
  onEnd(outcome: CombatOutcome, score: number): void;
}

/** Whatever plays the fight's sounds (combat/combatSounds.ts in the game). */
export interface CombatAudio {
  play(events: readonly CombatEvent[]): void;
}

export interface CombatOverlayOptions {
  readonly audio: CombatAudio;
  /** Random source for each new fight (seeded in tests). */
  readonly random?: () => number;
  /** Seconds the last moment of a fight stays on screen before the results. */
  readonly resultsDelay?: number;
}

/** Seconds an AI line stays up. */
const LINE_SECONDS = 4;
/** Seconds between readout refreshes (the DOM need not change every step). */
const READOUT_SECONDS = 0.1;
/** Highest canvas pixel ratio: integrated graphics is the target. */
const MAX_PIXEL_RATIO = 1.5;

/**
 * Tap keys: each press steps a setting (throttle or drift) by one notch.
 * In the flight views the drift keys are read as held instead (see heldDrift).
 */
const NOTCH_KEYS: Record<string, { readonly throttle: number; readonly strafe: number }> = {
  KeyW: { throttle: 1, strafe: 0 },
  ArrowUp: { throttle: 1, strafe: 0 },
  KeyS: { throttle: -1, strafe: 0 },
  ArrowDown: { throttle: -1, strafe: 0 },
  KeyA: { throttle: 0, strafe: -1 },
  ArrowLeft: { throttle: 0, strafe: -1 },
  KeyD: { throttle: 0, strafe: 1 },
  ArrowRight: { throttle: 0, strafe: 1 },
};
const BOOST = ['ShiftLeft', 'ShiftRight'];
const DRIFT_LEFT = ['KeyA', 'ArrowLeft'];
const DRIFT_RIGHT = ['KeyD', 'ArrowRight'];
/** Keys the browser would otherwise act on (scrolling, page down). */
const SWALLOW = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const HINTS: Record<CombatViewId, string> = {
  tactical:
    'Mouse aims guns · W/S speed · A/D drift · Click/Space fire · R/right-click missile · Shift boost (toward drift) · C cockpit · Esc pause',
  cockpit:
    'Mouse aims guns · W/S speed · Hold A/D drift · Click/Space fire · R/right-click missile · Shift boost (toward drift) · C chase view · Esc pause',
  chase:
    'Mouse aims guns · W/S speed · Hold A/D drift · Click/Space fire · R/right-click missile · Shift boost (toward drift) · C tactical · Esc pause',
};

interface Readouts {
  status: HTMLDivElement;
  shield: HTMLDivElement;
  hull: HTMLDivElement;
  heat: HTMLDivElement;
  heatLabel: HTMLSpanElement;
  boost: HTMLDivElement;
  missiles: HTMLDivElement;
  line: HTMLDivElement;
}

/**
 * The pilot's settings in words: "Cruise · Drift left 2", "Fast · No drift".
 * The boost shows on whichever it is adding to: the drift if one is set.
 */
function flightSettings(p: Readonly<PlayerShip>): string {
  const ship = gameConfig.combat.ship;
  const boost = p.boosting ? ' + boost' : '';
  const speed = ship.throttleNames[p.throttle] ?? `Notch ${p.throttle}`;
  if (p.strafe === 0) return `${speed}${boost} · No drift`;
  return `${speed} · Drift ${p.strafe < 0 ? 'left' : 'right'} ${Math.abs(p.strafe)}${boost}`;
}

export class CombatOverlay {
  private root: HTMLDivElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private tacticalView: CombatRenderer | null = null;
  private cockpitView: CockpitRenderer | null = null;
  private chaseView: ChaseRenderer | null = null;
  /** Which view is showing; kept between fights. */
  private viewId: CombatViewId = 'tactical';
  private hint: HTMLDivElement | null = null;
  private sim: CombatSim | null = null;
  private callbacks: CombatCallbacks | null = null;
  private readouts: Readouts | null = null;
  private dialog: HTMLDivElement | null = null;
  private voice = new CombatVoice();
  private difficulty: DifficultyId = 'rookie';

  private readonly keys = new Set<string>();
  private mouseFire = false;
  private missileQueued = false;
  /** Notch taps since the last step (W/S throttle, A/D drift). */
  private throttleSteps = 0;
  private strafeSteps = 0;
  /** Mouse position (CSS px); null until it moves. */
  private pointer: Vec2 | null = null;
  private paused = false;
  private overFor = 0;
  private resultsShown = false;
  private lineLeft = 0;
  private readoutTimer = 0;
  private pendingEvents: CombatEvent[] = [];
  private lastFrameAt: number | null = null;
  private readonly preferences = new CombatPreferences();
  private inputMode: 'locked' | 'free' | null = null;
  private aimReady = false;
  private viewport = { width: 1, height: 1 };
  private capturePending = false;
  private captureEpoch = 0;
  private captureTimer: number | undefined;
  private fullscreenWasOurs = false;
  private hasPlayed = false;
  private inputStatus: HTMLDivElement | null = null;

  constructor(private readonly options: CombatOverlayOptions) {}

  get isOpen(): boolean {
    return this.root !== null;
  }

  get view(): CombatViewId {
    return this.viewId;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** The fight in progress, for the game's debug snapshot and tests. */
  get snapshot(): CombatSnapshot | null {
    return this.sim?.snapshot ?? null;
  }

  open(
    difficulty: DifficultyId,
    callbacks: CombatCallbacks,
    parent: HTMLElement = document.body,
  ): void {
    if (this.root) this.close();
    this.callbacks = callbacks;
    this.difficulty = difficulty;

    this.root = el('div');
    this.root.id = 'combat';
    this.canvas = el('canvas', 'scope');
    this.canvas.tabIndex = -1;
    this.canvas.setAttribute('aria-label', 'Combat play area');
    const context = this.canvas.getContext('2d');
    if (!context) {
      this.root = null;
      throw new Error('CombatOverlay: this browser cannot draw a 2D canvas');
    }
    this.tacticalView = new CombatRenderer(context);
    this.cockpitView = new CockpitRenderer(context);
    this.chaseView = new ChaseRenderer(context);
    this.readouts = this.buildReadouts();
    this.hint = el('div', 'hint');
    this.inputStatus = el('div', 'input-status');
    this.inputStatus.setAttribute('role', 'status');
    this.root.append(
      this.canvas,
      this.readouts.status,
      this.buildMeters(),
      this.readouts.line,
      this.hint,
      this.inputStatus,
    );
    this.showView(this.viewId);
    parent.appendChild(this.root);

    document.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('resize', this.onResize);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('pointerlockerror', this.onPointerLockError);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
    this.canvas.addEventListener('mouseleave', this.onMouseLeave);
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    this.onResize();
    this.startFight();
  }

  /** Tear everything down without telling anyone (the caller knows). */
  close(): void {
    this.releaseCapture();
    const root = this.root;
    this.fullscreenWasOurs = false;
    if (root && document.fullscreenElement === root && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => undefined);
    }
    document.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('pointerlockerror', this.onPointerLockError);
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    this.canvas?.removeEventListener('mouseleave', this.onMouseLeave);
    this.canvas?.removeEventListener('mousedown', this.onMouseDown);
    this.canvas?.removeEventListener('contextmenu', this.onContextMenu);
    this.root?.remove();
    this.root = null;
    this.canvas = null;
    this.tacticalView = null;
    this.cockpitView = null;
    this.chaseView = null;
    this.hint = null;
    this.sim = null;
    this.callbacks = null;
    this.readouts = null;
    this.dialog = null;
    this.inputStatus = null;
    this.clearInput();
  }

  /** One fixed step of the fight. */
  update(dt: number): void {
    if (!this.sim || this.paused) return;
    const events = this.sim.step(dt, this.sampleInput());
    this.missileQueued = false;
    this.throttleSteps = 0;
    this.strafeSteps = 0;
    this.handle(events);

    if (this.sim.isOver && (this.inputMode || this.capturePending)) this.releaseCapture();

    if (this.sim.isOver && !this.resultsShown) {
      this.overFor += dt;
      const delay =
        this.options.resultsDelay ?? (this.sim.snapshot.lossReason === 'collision' ? 0.35 : 1.6);
      if (this.overFor >= delay) this.showResults();
    }
    this.lineLeft = Math.max(0, this.lineLeft - dt);
    if (this.lineLeft === 0 && this.readouts) this.readouts.line.classList.remove('show');
    this.readoutTimer -= dt;
    if (this.readoutTimer <= 0) {
      this.readoutTimer = READOUT_SECONDS;
      this.refreshReadouts();
    }
  }

  /** Draw a frame. `now` is a performance.now() timestamp. */
  render(now: number): void {
    const view = this.activeView();
    if (!this.sim || !view) return;
    const dt = this.lastFrameAt === null ? 0 : Math.min(0.1, (now - this.lastFrameAt) / 1000);
    this.lastFrameAt = now;
    view.react(this.pendingEvents);
    this.pendingEvents = [];
    view.draw(this.sim.snapshot, this.paused ? 0 : dt, this.pilot());
  }

  /** Switch to another view of the fight. */
  private showView(id: CombatViewId): void {
    this.viewId = id;
    this.root?.classList.toggle('cockpit', id === 'cockpit');
    this.root?.classList.toggle('chase', id === 'chase');
    if (this.hint) this.hint.textContent = HINTS[id];
    // Effects already in flight belong to the old view.
    this.pendingEvents = [];
    this.reframePointer();
  }

  private activeView(): CombatView | null {
    if (this.viewId === 'cockpit') return this.cockpitView;
    if (this.viewId === 'chase') return this.chaseView;
    return this.tacticalView;
  }

  /** What the pilot's hands are doing, for the views to show. */
  private pilot(): PilotState {
    return { pointer: this.pointer, reticleScale: this.preferences.snapshot.reticleScale };
  }

  // --- The fight ---

  private startFight(): void {
    this.releaseCapture();
    this.sim = new CombatSim(this.difficulty, this.options.random ?? Math.random);
    this.voice = new CombatVoice();
    this.paused = true;
    this.hasPlayed = false;
    this.overFor = 0;
    this.resultsShown = false;
    this.lastFrameAt = null;
    this.pendingEvents = [];
    this.hideDialog();
    this.clearInput();
    this.handle(this.sim.begin());
    this.refreshReadouts();
    this.reframePointer();
    this.showPlayDialog();
  }

  private handle(events: readonly CombatEvent[]): void {
    if (events.length === 0 || !this.sim) return;
    this.options.audio.play(events);
    this.pendingEvents.push(...events);
    const { kills, wave, score } = this.sim.snapshot;
    for (const event of events) {
      const moment = momentFor(event, kills);
      if (moment) this.say(this.voice.say(moment, { wave, score }));
    }
  }

  private say(text: string): void {
    if (!this.readouts) return;
    this.readouts.line.textContent = text;
    this.readouts.line.classList.add('show');
    this.lineLeft = LINE_SECONDS;
  }

  private sampleInput(): CombatInput {
    return {
      throttle: this.throttleSteps,
      strafe: this.strafeSteps,
      strafeHold: isFlightView(this.viewId) ? this.heldDrift() : null,
      aimAngle: this.aimAngle(),
      fire: this.mouseFire || this.keys.has('Space'),
      boost: BOOST.some((code) => this.keys.has(code)),
      missile: this.missileQueued,
    };
  }

  /** The drift keys as held: −1 left, 1 right, 0 neither (or both). */
  private heldDrift(): number {
    const held = (codes: readonly string[]) => codes.some((code) => this.keys.has(code));
    return (held(DRIFT_RIGHT) ? 1 : 0) - (held(DRIFT_LEFT) ? 1 : 0);
  }

  /** Where the pointer asks the guns to point, as the active view reads it. */
  private aimAngle(): number | null {
    const view = this.activeView();
    if (!this.aimReady || !this.pointer || !this.sim || !view) return null;
    return view.aimAt(this.pointer, this.sim.snapshot);
  }

  // --- Pause and results ---

  private togglePause(): void {
    if (!this.sim || this.sim.isOver) return;
    if (this.paused && !this.capturePending) return;
    this.paused = true;
    this.releaseCapture();
    this.clearInput();
    this.lastFrameAt = null;
    if (this.inputStatus) this.inputStatus.textContent = 'Paused / Choose Resume to play again';
    this.showPlayDialog();
  }

  /** A deliberate Play/Resume action is required after release. */
  private showPlayDialog(detail?: string): void {
    const lockAvailable = typeof this.canvas?.requestPointerLock === 'function';
    const actions: [string, string, () => void][] = [];
    if (lockAvailable)
      actions.push([
        this.hasPlayed ? 'Resume' : 'Play',
        'Lock mouse',
        () => this.requestPlay(false),
      ]);
    if (typeof this.root?.requestFullscreen === 'function')
      actions.push([
        'Play fullscreen',
        '',
        () => {
          if (lockAvailable) this.requestPlay(true);
          else {
            this.playFree();
            this.requestFullscreen();
          }
        },
      ]);
    actions.push(
      ['Play with free cursor', '', () => this.playFree()],
      ['Retreat to the deck', 'Q', () => this.leave('retreated')],
    );
    this.showDialog(
      this.hasPlayed ? 'Paused' : 'Ready to fly',
      detail ??
        (lockAvailable
          ? 'Play locks the mouse inside the game. Esc pauses and releases it.'
          : 'Mouse lock is unavailable here. Free-cursor play pauses when the mouse leaves the view.'),
      actions,
    );
    this.buildControlSettings();
    this.dialog?.append(
      el(
        'p',
        '',
        'Avoid the solid asteroids. Hull contact ends this drill, even with full shields. Dim distant debris is scenery.',
      ),
    );
    this.dialog?.querySelector<HTMLButtonElement>('button')?.focus();
  }

  private buildControlSettings(): void {
    if (!this.dialog) return;
    const field = el('fieldset', 'combat-control-settings');
    field.append(el('legend', '', 'Aim controls'));
    const controls: {
      input: HTMLInputElement;
      output: HTMLOutputElement;
      key: 'sensitivity' | 'reticleScale';
    }[] = [];
    for (const [key, label, min, max] of [
      ['sensitivity', 'Locked mouse sensitivity', 0.2, 1.5],
      ['reticleScale', 'Reticle size', 0.8, 1.8],
    ] as const) {
      const row = el('label');
      row.htmlFor = `combat-${key}`;
      const input = el('input');
      input.id = `combat-${key}`;
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = '.05';
      input.value = String(this.preferences.snapshot[key]);
      const output = el('output');
      output.setAttribute('for', input.id);
      output.value = `${Math.round(this.preferences.snapshot[key] * 100)}%`;
      input.addEventListener('input', () => {
        this.preferences.change({ [key]: input.valueAsNumber });
        output.value = `${Math.round(this.preferences.snapshot[key] * 100)}%`;
      });
      row.append(el('span', '', label), input, output);
      field.append(row);
      controls.push({ input, output, key });
    }
    const reset = el('button', 'reset-controls', 'Restore defaults');
    reset.type = 'button';
    reset.addEventListener('click', () => {
      this.preferences.reset();
      for (const c of controls) {
        c.input.value = String(COMBAT_DEFAULTS[c.key]);
        c.output.value = `${Math.round(COMBAT_DEFAULTS[c.key] * 100)}%`;
      }
    });
    field.append(reset);
    this.dialog.append(field);
  }

  private requestPlay(fullscreen: boolean): void {
    const canvas = this.canvas;
    if (
      !canvas ||
      !this.sim ||
      this.sim.isOver ||
      this.capturePending ||
      document.visibilityState === 'hidden'
    )
      return;
    this.clearInput();
    this.capturePending = true;
    const epoch = ++this.captureEpoch;
    if (this.inputStatus) this.inputStatus.textContent = 'Requesting mouse lock…';
    this.captureTimer = window.setTimeout(() => {
      if (this.capturePending && epoch === this.captureEpoch) this.captureFailed();
    }, 6000);
    try {
      // Request both synchronously from the gesture; old pointer-lock APIs return void.
      const request: Promise<void> | void = canvas.requestPointerLock();
      void Promise.resolve(request)
        .then(() => {
          if (epoch !== this.captureEpoch || this.canvas !== canvas) {
            if (
              document.pointerLockElement === canvas &&
              (this.canvas !== canvas || (!this.capturePending && this.inputMode !== 'locked'))
            )
              document.exitPointerLock();
            return;
          }
          if (document.pointerLockElement === canvas && this.capturePending) this.finishCapture();
        })
        .catch(() => {
          if (epoch === this.captureEpoch && this.capturePending) this.captureFailed();
        });
      if (fullscreen) this.requestFullscreen();
    } catch {
      this.captureFailed();
    }
  }

  private requestFullscreen(): void {
    const root = this.root;
    if (!root || !root.requestFullscreen || document.fullscreenElement === root) return;
    try {
      void root
        .requestFullscreen()
        .then(() => {
          if (this.root !== root && document.fullscreenElement === root)
            void document.exitFullscreen().catch(() => undefined);
        })
        .catch(() => {
          if (this.root === root && this.inputStatus)
            this.inputStatus.textContent =
              'Fullscreen unavailable. The game remains in this window.';
        });
    } catch {
      if (this.inputStatus)
        this.inputStatus.textContent = 'Fullscreen unavailable. The game remains in this window.';
    }
  }

  private finishCapture(): void {
    if (!this.capturePending || document.visibilityState === 'hidden') {
      this.releaseCapture();
      return;
    }
    window.clearTimeout(this.captureTimer);
    this.captureTimer = undefined;
    this.capturePending = false;
    this.inputMode = 'locked';
    this.paused = false;
    this.hasPlayed = true;
    this.clearInput();
    this.aimReady = false;
    this.lastFrameAt = null;
    this.root?.classList.add('mouse-locked');
    this.hideDialog();
    this.canvas?.focus();
    if (this.inputStatus)
      this.inputStatus.textContent = 'Mouse locked / Esc releases and pauses / P settings';
  }

  private playFree(): void {
    if (!this.sim || this.sim.isOver || document.visibilityState === 'hidden') return;
    this.releaseCapture();
    this.inputMode = 'free';
    this.paused = false;
    this.hasPlayed = true;
    this.clearInput();
    this.aimReady = false;
    this.lastFrameAt = null;
    this.hideDialog();
    this.canvas?.focus();
    if (this.inputStatus)
      this.inputStatus.textContent = 'Free cursor / Leaving the view pauses play / Esc pause';
  }

  private captureFailed(): void {
    this.releaseCapture();
    this.paused = true;
    this.clearInput();
    if (this.inputStatus) this.inputStatus.textContent = 'Mouse lock was not granted.';
    this.showPlayDialog('Mouse lock was not granted. Try Play again, or choose free-cursor play.');
  }

  private releaseCapture(): void {
    this.captureEpoch++;
    this.capturePending = false;
    window.clearTimeout(this.captureTimer);
    this.captureTimer = undefined;
    this.inputMode = null;
    this.clearInput();
    this.root?.classList.remove('mouse-locked');
    if (this.canvas && document.pointerLockElement === this.canvas && document.exitPointerLock)
      document.exitPointerLock();
  }

  private reframePointer(): void {
    const view = this.activeView();
    if (this.sim && view) {
      view.draw(this.sim.snapshot, 0, this.pilot());
      this.pointer = boundAim(
        view.pointerForAim?.(this.sim.snapshot) ??
          vec2(this.viewport.width / 2, this.viewport.height * 0.3),
        this.viewport.width,
        this.viewport.height,
      );
    }
    this.aimReady = false;
  }

  private readonly onPointerLockChange = (): void => {
    if (this.canvas && document.pointerLockElement === this.canvas) {
      if (this.capturePending) this.finishCapture();
      else if (this.inputMode !== 'locked' || this.paused) this.releaseCapture();
    } else if (this.inputMode === 'locked' || this.capturePending) this.togglePause();
  };
  private readonly onPointerLockError = (): void => {
    if (this.capturePending) this.captureFailed();
  };
  private readonly onFullscreenChange = (): void => {
    const ours = this.root !== null && document.fullscreenElement === this.root;
    const lost = this.fullscreenWasOurs && !ours;
    this.fullscreenWasOurs = ours;
    if (lost) this.togglePause();
    this.onResize();
  };
  private readonly onMouseLeave = (): void => {
    if (this.inputMode === 'free') this.togglePause();
  };

  private showResults(): void {
    if (!this.sim) return;
    this.releaseCapture();
    this.resultsShown = true;
    const { phase, score, kills, lossReason } = this.sim.snapshot;
    const won = phase === 'won';
    const collision = lossReason === 'collision';
    this.showDialog(
      won ? 'Sector clear' : collision ? 'Collision — Ship lost' : 'Ship lost',
      `${collision ? 'Asteroid contact ended the drill. ' : ''}${kills} raiders destroyed · score ${score}`,
      [
        [collision ? 'Retry' : 'Fight again', 'Enter', () => this.startFight()],
        ['Return to deck', 'Esc', () => this.leave(won ? 'won' : 'lost')],
      ],
    );
    this.dialog?.querySelector<HTMLButtonElement>('button')?.focus();
  }

  private showDialog(
    title: string,
    detail: string,
    actions: readonly (readonly [string, string, () => void])[],
  ): void {
    this.hideDialog();
    if (!this.root) return;
    this.dialog = el('div', 'dialog');
    this.dialog.setAttribute('role', 'dialog');
    this.dialog.setAttribute('aria-modal', 'true');
    const heading = el('h2', '', title);
    heading.id = 'combat-dialog-title';
    this.dialog.setAttribute('aria-labelledby', heading.id);
    this.dialog.append(heading, el('p', '', detail));
    const row = el('div', 'actions');
    for (const [label, key, action] of actions) {
      const button = el('button', '', label);
      button.type = 'button';
      button.prepend(el('span', 'key', key));
      button.addEventListener('click', action);
      row.appendChild(button);
    }
    this.dialog.appendChild(row);
    this.root.appendChild(this.dialog);
  }

  private hideDialog(): void {
    this.dialog?.remove();
    this.dialog = null;
  }

  private leave(outcome: CombatOutcome): void {
    const callbacks = this.callbacks;
    const score = this.sim?.snapshot.score ?? 0;
    this.close();
    callbacks?.onEnd(outcome, score);
  }

  // --- Readouts ---

  private buildReadouts(): Readouts {
    const bar = (cls: string) => el('div', `fill ${cls}`);
    return {
      status: el('div', 'status'),
      shield: bar('shield'),
      hull: bar('hull'),
      heat: bar('heat'),
      heatLabel: el('span', 'label', 'Heat'),
      boost: bar('boost'),
      missiles: el('div', 'missiles'),
      line: el('div', 'line'),
    };
  }

  private buildMeters(): HTMLDivElement {
    const r = this.readouts;
    if (!r) throw new Error('CombatOverlay: readouts must exist before meters');
    const meters = el('div', 'meters');
    const meter = (label: HTMLElement | string, fill: HTMLDivElement) => {
      const row = el('div', 'meter');
      const track = el('div', 'track');
      track.appendChild(fill);
      row.append(typeof label === 'string' ? el('span', 'label', label) : label, track);
      return row;
    };
    const missiles = el('div', 'meter');
    missiles.append(el('span', 'label', 'Missiles'), r.missiles);
    meters.append(
      meter('Shield', r.shield),
      meter('Hull', r.hull),
      meter(r.heatLabel, r.heat),
      meter('Boost', r.boost),
      missiles,
    );
    return meters;
  }

  private refreshReadouts(): void {
    if (!this.sim || !this.readouts) return;
    const view = this.sim.snapshot;
    const p = view.player;
    const r = this.readouts;
    const left = view.raiders.filter((x) => !x.dead).length;
    const level = this.difficulty === 'ace' ? 'Ace' : 'Rookie';
    r.status.textContent = `Tactical · ${level} · Wave ${view.wave}/${view.waveCount} · Raiders ${left} · Score ${view.score} · ${flightSettings(p)}`;
    r.shield.style.width = `${p.shield}%`;
    r.hull.style.width = `${p.hull}%`;
    r.hull.classList.toggle('low', p.hull < 30);
    r.heat.style.width = `${p.heat}%`;
    r.heat.classList.toggle('over', p.overheated);
    r.heatLabel.textContent = p.overheated ? 'Overheat' : 'Heat';
    r.boost.style.width = `${p.energy}%`;
    r.missiles.textContent =
      '▮'.repeat(p.missiles) +
      '▯'.repeat(Math.max(0, gameConfig.combat.missiles.count - p.missiles));
  }

  // --- Input ---

  private clearInput(): void {
    this.keys.clear();
    this.mouseFire = false;
    this.missileQueued = false;
    this.throttleSteps = 0;
    this.strafeSteps = 0;
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    event.stopPropagation();
    if (this.dialog && event.code === 'Tab') {
      const controls = Array.from(this.dialog.querySelectorAll<HTMLElement>('button, input'));
      const first = controls[0],
        last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
      return;
    }
    if (
      event.code !== 'Escape' &&
      event.target instanceof HTMLElement &&
      (event.target.closest('input, select, textarea') ||
        (event.target.closest('button') && ['Space', 'Enter'].includes(event.code)))
    )
      return;
    if (SWALLOW.has(event.code)) event.preventDefault();
    if (event.repeat) return;
    if (this.resultsShown) {
      if (event.code === 'Enter') this.startFight();
      else if (event.code === 'Escape')
        this.leave(this.sim?.snapshot.phase === 'won' ? 'won' : 'lost');
      return;
    }
    if (event.code === 'Escape' || event.code === 'KeyP') {
      // Escape must retain the browser's own fullscreen/pointer-lock escape route.
      if (event.code !== 'Escape') event.preventDefault();
      this.togglePause();
      return;
    }
    if (this.paused) {
      if (event.code === 'KeyQ') this.leave('retreated');
      return;
    }
    if (event.code === 'KeyC') {
      this.showView(nextView(this.viewId));
      return;
    }
    if (event.code === 'KeyR') this.missileQueued = true;
    const notch = NOTCH_KEYS[event.code];
    if (notch) {
      this.throttleSteps += notch.throttle;
      this.strafeSteps += notch.strafe;
    }
    this.keys.add(event.code);
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    event.stopPropagation();
    this.keys.delete(event.code);
  };

  private readonly onMouseMove = (event: MouseEvent): void => {
    if (this.paused || this.sim?.isOver || !this.inputMode) return;
    if (this.inputMode === 'locked') {
      if (document.pointerLockElement !== this.canvas) {
        this.togglePause();
        return;
      }
      const dx = event.movementX,
        dy = event.movementY;
      if ((!Number.isFinite(dx) || dx === 0) && (!Number.isFinite(dy) || dy === 0)) return;
      this.pointer = moveAim(
        this.pointer ?? vec2(this.viewport.width / 2, this.viewport.height * 0.3),
        dx,
        isFlightView(this.viewId) ? 0 : dy,
        this.viewport.width,
        this.viewport.height,
        this.preferences.snapshot.sensitivity,
      );
      this.aimReady = true;
      return;
    }
    if (event.target !== this.canvas) return;
    const rect = this.canvas?.getBoundingClientRect();
    this.pointer = boundAim(
      vec2(event.clientX - (rect?.left ?? 0), event.clientY - (rect?.top ?? 0)),
      this.viewport.width,
      this.viewport.height,
    );
    this.aimReady = true;
  };

  private readonly onMouseDown = (event: MouseEvent): void => {
    if (this.paused || this.resultsShown) return;
    if (event.button === 0) this.mouseFire = true;
    else if (event.button === 2) this.missileQueued = true;
  };

  private readonly onMouseUp = (event: MouseEvent): void => {
    if (event.button === 0) this.mouseFire = false;
  };

  /** Right click launches missiles; it must not open the browser's menu. */
  private readonly onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  /** Focus loss pauses before stray held controls can affect the fight. */
  private readonly onBlur = (): void => {
    this.clearInput();
    this.togglePause();
  };

  /** The page actually going out of sight (minimised, another tab) pauses. */
  private readonly onVisibilityChange = (): void => {
    if (document.visibilityState !== 'hidden') return;
    if ((!this.paused || this.capturePending) && this.sim && !this.sim.isOver) this.togglePause();
    this.clearInput();
  };

  private readonly onResize = (): void => {
    if (!this.canvas) return;
    const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.viewport = { width, height };
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    for (const view of [this.tacticalView, this.cockpitView, this.chaseView]) {
      view?.resize(width, height, ratio);
    }
    this.reframePointer();
  };
}
