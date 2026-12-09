import { FirstWatch, type FirstWatchObservation } from '../state/firstWatch';
import { firstWatchVoice } from '../content/firstWatchVoice';
import { firstWatchRecordings } from '../audio/firstWatchRecordings';
import type { WelcomeMedia } from './titleScreen';
import { el } from './dashboard/panel';

export interface TourContext {
  readonly suspended: boolean;
  readonly blocked: boolean;
  readonly level: number;
  readonly dashboardOpen: boolean;
  readonly host?: HTMLElement;
}
/** Small persistent guide over the world; it never owns movement or engages a course. */
export class FirstWatchTour {
  readonly state = new FirstWatch();
  private root: HTMLDivElement | null = null;
  private media: WelcomeMedia | null = null;
  private heading = el('h2');
  private caption = el('p');
  private stepLabel = el('span');
  private status = el('span');
  private keys = el('p');
  private mute = el('button');
  private next = el('button');
  private exit = el('button');
  private highlight: Element | null = null;
  private collapse = el('button');
  private restoreCompact: boolean | null = null;
  private voiceEnabled = true;
  private finished = false;
  private voiceError = false;
  private allowed = false;
  private playing = false;
  private attempt = 0;
  private sizeObserver: ResizeObserver | null = null;
  private context: TourContext = {
    suspended: false,
    blocked: false,
    level: 1,
    dashboardOpen: false,
  };
  constructor(
    private readonly factory: (url: string) => WelcomeMedia = (url) => new Audio(url),
    private readonly returnFocus: () => void = () => undefined,
    private readonly onFocus: () => void = () => undefined,
    private readonly beforeVoice: () => void = () => undefined,
  ) {}
  get isActive(): boolean {
    return this.root !== null;
  }
  get isSpeaking(): boolean {
    return this.playing;
  }
  /** Includes pending playback so low-priority cabin speech waits too. */
  get hasVoice(): boolean {
    return this.isActive && this.allowed && !this.finished && !this.voiceError;
  }
  start(
    parent: HTMLElement = document.body,
    context: TourContext = {
      suspended: false,
      blocked: false,
      level: 1,
      dashboardOpen: false,
    },
  ): void {
    this.close();
    context = { ...context, host: context.host ?? parent };
    this.context = context;
    this.state.start();
    this.root = el('div', 'first-watch');
    this.root.id = 'first-watch';
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', 'First Watch guide');
    this.root.addEventListener('keydown', (event) => {
      const modal = this.context.host && this.context.host !== document.body;
      // Button activation must not lift the drone. Other flight keys still work
      // in the world; a modal host keeps its own focus/navigation boundary.
      if (
        ['Space', 'Enter'].includes(event.code) ||
        (modal && event.code !== 'Escape' && event.code !== 'Tab')
      )
        event.stopPropagation();
    });
    this.root.addEventListener('focusin', () => this.onFocus());
    const channel = el('div', 'tour-channel');
    this.stepLabel = el('span');
    this.collapse = this.button('Minimise guide', () => {
      this.setCompact(!this.root?.classList.contains('tour-compact'));
      this.measure();
    });
    this.setCompact(false);
    channel.append(el('span', 'tour-intercom', '◉ INTERCOM / DRIFT'), this.collapse);
    this.heading = el('h2');
    this.heading.id = 'tour-heading';
    this.caption = el('p', 'tour-caption');
    const copy = el('div', 'tour-copy');
    copy.setAttribute('aria-live', 'polite');
    copy.append(this.stepLabel, this.heading);
    this.keys = el('p', 'tour-keys');
    this.status = el('span', 'tour-status');
    this.status.setAttribute('role', 'status');
    const controls = el('div', 'tour-actions');
    this.mute = this.button(this.voiceEnabled ? 'Voice on' : 'Voice off', () => {
      this.voiceEnabled = !this.voiceEnabled;
      this.mute.textContent = this.voiceEnabled ? 'Voice on' : 'Voice off';
      this.mute.setAttribute('aria-pressed', String(this.voiceEnabled));
      this.syncPlayback();
    });
    this.mute.setAttribute('aria-pressed', String(this.voiceEnabled));
    this.next = this.button('Skip step', () => {
      this.state.skipStep();
      this.present();
      this.returnFocus();
    });
    this.exit = this.button('Skip guide', () => {
      const complete = this.state.step?.id === 'complete';
      if (complete) {
        try {
          localStorage.setItem('drift.first-watch.v1', 'completed');
        } catch {
          /* Session still works without storage. */
        }
      }
      this.close();
      this.returnFocus();
    });
    controls.append(
      this.button('Replay voice', () => this.replay()),
      this.mute,
      this.next,
      this.exit,
    );
    this.root.append(channel, copy, this.caption, this.keys, this.status, controls);
    parent.append(this.root);
    if (typeof ResizeObserver !== 'undefined') {
      this.sizeObserver = new ResizeObserver(() => this.measure());
      this.sizeObserver.observe(this.root);
    }
    document.addEventListener('visibilitychange', this.onVisibility);
    document.documentElement.classList.add('on-first-watch');
    this.present();
    this.update({}, context);
  }
  update(observation: FirstWatchObservation, context: TourContext): void {
    this.context = context;
    if (!this.root) return;
    const host = context.host ?? document.body;
    const moved = this.root.parentElement !== host;
    const resized = this.root.classList.contains('tour-at-dashboard') !== context.dashboardOpen;
    if (resized && context.dashboardOpen && window.innerWidth <= 1000) {
      this.restoreCompact = this.root.classList.contains('tour-compact');
      this.setCompact(true);
    } else if (!context.dashboardOpen && this.restoreCompact !== null) {
      this.setCompact(this.restoreCompact);
      this.restoreCompact = null;
    }
    if (moved) host.append(this.root);
    this.root.hidden = context.suspended;
    this.root.classList.toggle('tour-at-dashboard', context.dashboardOpen);
    if (!context.suspended && this.state.observe(observation)) this.present();
    this.updateHighlight();
    this.syncPlayback();
    if (moved || resized) this.measure();
  }
  suspend(): void {
    this.context = { ...this.context, suspended: true };
    if (this.root) this.root.hidden = true;
    this.updateHighlight();
    this.syncPlayback();
  }
  /** Operational speech preempts the guide before requesting audio playback. */
  interrupt(): void {
    this.context = { ...this.context, blocked: true };
    this.syncPlayback();
  }
  close(): void {
    this.releaseMedia();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.sizeObserver?.disconnect();
    this.sizeObserver = null;
    document.documentElement.style.removeProperty('--first-watch-height');
    this.state.close();
    this.highlight?.classList.remove('first-watch-target');
    this.highlight = null;
    this.root?.remove();
    this.root = null;
    this.restoreCompact = null;
    document.documentElement.classList.remove('on-first-watch');
    this.allowed = false;
  }
  private button(text: string, action: () => void): HTMLButtonElement {
    const b = el('button', '', text);
    b.type = 'button';
    b.addEventListener('click', action);
    return b;
  }
  private present(): void {
    const step = this.state.step;
    if (!step || !this.root) return;
    this.releaseMedia();
    this.finished = false;
    this.voiceError = false;
    this.allowed = false;
    this.heading.textContent = step.title;
    this.caption.textContent = firstWatchVoice[step.id];
    this.keys.textContent = step.keys;
    this.stepLabel.textContent =
      step.id === 'complete'
        ? 'FIRST WATCH / TOUR COMPLETE'
        : `FIRST WATCH / ${String(this.state.ordinal).padStart(2, '0')} OF 07`;
    this.next.hidden = step.id === 'complete';
    this.exit.textContent = step.id === 'complete' ? 'Explore the ship' : 'Skip guide';
    if (this.next.hidden && document.activeElement === this.next) this.exit.focus();
    this.root.dataset.step = step.id;
    this.root.classList.toggle('tour-complete', step.id === 'complete');
    this.updateHighlight();
    this.syncPlayback();
    this.measure();
  }
  private replay(): void {
    if (!this.root) return;
    this.finished = false;
    this.voiceError = false;
    if (this.media) this.media.currentTime = 0;
    this.allowed = false;
    this.syncPlayback();
  }
  private syncPlayback(): void {
    if (!this.root) return;
    const allowed =
      this.voiceEnabled &&
      !this.context.suspended &&
      !document.hidden &&
      !this.context.blocked &&
      this.context.level > 0;
    if (this.media) this.media.volume = Math.max(0, Math.min(1, this.context.level)) * 0.85;
    if (allowed !== this.allowed) {
      this.allowed = allowed;
      if (!allowed) {
        this.attempt++;
        this.media?.pause();
        this.playing = false;
      } else if (!this.finished && !this.voiceError) this.play();
    }
    this.root.classList.toggle('tour-speaking', this.playing);
    this.status.textContent = this.context.blocked
      ? 'Ship announcement / Guidance will resume'
      : this.voiceError
        ? 'Voice unavailable / Follow the written instruction'
        : !this.voiceEnabled || this.context.level <= 0
          ? 'Voice off / Follow the written instruction'
          : this.playing
            ? 'Transmitting…'
            : this.state.step?.id === 'complete'
              ? 'Ready when you are'
              : 'Waiting for you…';
  }
  private play(): void {
    const step = this.state.step;
    if (!step || !this.root) return;
    try {
      if (!this.media) {
        this.media = this.factory(firstWatchRecordings[step.id]);
        this.media.preload = 'auto';
        this.media.volume = this.context.level * 0.85;
        this.media.addEventListener('ended', this.onEnded);
        this.media.addEventListener('error', this.onError);
      }
      const media = this.media,
        attempt = ++this.attempt;
      this.beforeVoice();
      void media
        .play()
        .then(() => {
          if (this.media !== media || !this.allowed) {
            media.pause();
            return;
          }
          if (attempt !== this.attempt) return;
          if (!this.allowed) {
            media.pause();
            return;
          }
          this.playing = true;
          this.syncPlayback();
        })
        .catch(() => {
          if (attempt === this.attempt && this.root) this.onError();
        });
    } catch {
      this.onError();
    }
  }
  private readonly onEnded = (): void => {
    this.attempt++;
    this.finished = true;
    this.playing = false;
    this.syncPlayback();
  };
  private readonly onError = (): void => {
    this.attempt++;
    this.voiceError = true;
    this.playing = false;
    this.media?.pause();
    this.syncPlayback();
  };
  private releaseMedia(): void {
    this.attempt++;
    if (this.media) {
      this.media.pause();
      this.media.removeEventListener('ended', this.onEnded);
      this.media.removeEventListener('error', this.onError);
    }
    this.media = null;
    this.playing = false;
  }
  private updateHighlight(): void {
    const target = this.state.step?.target;
    const node =
      target && this.context.dashboardOpen && !this.context.suspended
        ? document.querySelector(target)
        : null;
    if (node !== this.highlight) {
      this.highlight?.classList.remove('first-watch-target');
      this.highlight = node;
      node?.classList.add('first-watch-target');
    }
  }
  private setCompact(compact: boolean): void {
    this.root?.classList.toggle('tour-compact', compact);
    this.collapse.textContent = compact ? 'Expand guide' : 'Minimise guide';
    this.collapse.setAttribute('aria-expanded', String(!compact));
  }
  private measure(): void {
    if (!this.root) return;
    document.documentElement.style.setProperty(
      '--first-watch-height',
      `${this.root.getBoundingClientRect().height}px`,
    );
  }
  private readonly onVisibility = (): void => {
    if (document.hidden) this.suspend();
  };
}
