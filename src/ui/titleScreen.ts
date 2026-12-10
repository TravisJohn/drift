import recording from '../audio/announcements/drift-welcome.mp3';
import { welcomeBriefing, welcomeCaptionAt } from '../content/welcomeBriefing';

export interface TitleScreenCallbacks {
  readonly dockedAt?: string | undefined;
  readonly notice?: string | null | undefined;
  readonly previewFirstTime?: boolean;
  onBegin(): void;
  onFirstWatch?(): void;
}
export type WelcomeMedia = Pick<
  HTMLAudioElement,
  | 'volume'
  | 'preload'
  | 'currentTime'
  | 'play'
  | 'pause'
  | 'addEventListener'
  | 'removeEventListener'
>;
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
/** A cinematic main menu. First Watch and free play both require explicit gestures. */
export class TitleScreen {
  private root: HTMLDivElement | null = null;
  private main: HTMLDivElement | null = null;
  private readonly pointer = { x: 0, y: 0 };
  private readonly easedPointer = { x: 0, y: 0 };
  private media: WelcomeMedia | null = null;
  private callbacks: TitleScreenCallbacks | null = null;
  private wantsPlayback = false;
  private attempt = 0;
  private started = false;
  private enterLabel = 'Explore freely';
  private begin = el('button');
  private guided = el('button');
  private preview = el('button');
  private checkpoint = el('p');
  private brief = el('button');
  private pause = el('button');
  private about = el('details');
  private player = el('section');
  private caption = el('p');
  private status = el('span');
  private time = el('span');
  private progress = el('progress');
  private transcript = el('details');
  constructor(
    private readonly createMedia: (url: string) => WelcomeMedia = (url) => new Audio(url),
  ) {}
  get isOpen(): boolean {
    return this.root !== null;
  }
  get parallax(): Readonly<{ x: number; y: number }> {
    return this.easedPointer;
  }
  /** Use the game's clock, so there is no extra animation loop to leave running after boarding. */
  updateMotion(dt: number, reducedMotion: boolean): void {
    const ease = 1 - Math.exp(-Math.max(0, Math.min(dt, 0.1)) * 3.2);
    for (const axis of ['x', 'y'] as const) {
      this.easedPointer[axis] = reducedMotion
        ? 0
        : this.easedPointer[axis] + (this.pointer[axis] - this.easedPointer[axis]) * ease;
    }
    if (this.main) {
      this.main.style.setProperty('--opening-x', `${-this.easedPointer.x * 5}px`);
      this.main.style.setProperty('--opening-y', `${-this.easedPointer.y * 3.5}px`);
    }
  }
  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return; // Leave mobile scrolling and controls native.
    this.pointer.x = Math.max(
      -1,
      Math.min(1, (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1),
    );
    this.pointer.y = Math.max(
      -1,
      Math.min(1, (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1),
    );
  };
  private readonly resetPointer = (): void => {
    this.pointer.x = this.pointer.y = 0;
  };
  show(callbacks: TitleScreenCallbacks, parent: HTMLElement = document.body): void {
    this.close();
    this.callbacks = callbacks;
    this.root = el('div');
    this.root.id = 'title';
    const panel = el('section', 'panel welcome-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'welcome-name');
    const main = el('div', 'welcome-main');
    this.main = main;
    const name = el('h1', '', 'DRIFT');
    name.id = 'welcome-name';
    main.append(
      el('p', 'welcome-kicker', 'RV DRIFT / THE LONG VOYAGE'),
      name,
      el('p', 'tagline', 'The crew sleeps.\nYour watch begins.'),
      el(
        'p',
        'welcome-purpose',
        'Explore a quiet ship. Learn a chart. Keep a journal. Unwind with the radio.',
      ),
    );
    this.guided = el('button', 'welcome-guided');
    this.guided.type = 'button';
    this.guided.hidden = !callbacks.onFirstWatch;
    this.guided.append(
      el('span', 'welcome-menu-label', 'Begin first watch'),
      el('span', 'welcome-menu-detail', 'Guided introduction / Voice or text'),
    );
    this.guided.addEventListener('click', () => {
      const cb = this.callbacks;
      if (!cb?.onFirstWatch) return;
      this.close();
      cb.onFirstWatch();
    });
    this.enterLabel = callbacks.dockedAt ? 'Continue voyage' : 'Explore freely';
    this.begin = el('button', 'begin', this.enterLabel);
    this.begin.type = 'button';
    this.begin.addEventListener('click', this.requestBegin);
    this.checkpoint = el(
      'p',
      'welcome-checkpoint',
      callbacks.dockedAt
        ? `Saved voyage / ${callbacks.dockedAt}`
        : 'Free exploration / No guidance',
    );
    const actions = el('div', 'welcome-actions');
    actions.append(this.guided, this.begin, this.checkpoint);
    if (callbacks.dockedAt && callbacks.onFirstWatch) {
      this.preview = el('button', 'welcome-preview', 'Preview newcomer view');
      this.preview.type = 'button';
      let preview = callbacks.previewFirstTime ?? false;
      const apply = (): void => {
        this.root?.classList.toggle('newcomer-preview', preview);
        this.enterLabel = preview ? 'Explore freely' : 'Continue voyage';
        this.begin.textContent = this.enterLabel;
        this.checkpoint.textContent = preview
          ? 'Preview only / Your saved voyage is kept'
          : `Saved voyage / ${callbacks.dockedAt}`;
        this.preview.textContent = preview
          ? 'Return to saved voyage view'
          : 'Preview newcomer view';
        this.preview.setAttribute('aria-pressed', String(preview));
      };
      this.preview.addEventListener('click', () => {
        preview = !preview;
        apply();
      });
      apply();
      actions.append(this.preview);
    }
    this.about = el('details', 'welcome-about');
    this.about.append(el('summary', '', 'About your voyage'));
    this.about.append(
      el(
        'p',
        'welcome-description',
        'You are a maintenance drone aboard a research vessel whose crew is in cryosleep. Set a course on autopilot, explore the learning lab, keep a journal, or settle in with the radio.' +
          (callbacks.onFirstWatch
            ? ' First Watch teaches you the controls and shows you around, one action at a time.'
            : ''),
      ),
    );
    this.about.addEventListener('toggle', this.onAboutToggle);
    this.player = el('section', 'welcome-player');
    this.player.hidden = true;
    const channel = el('div', 'welcome-channel', 'INTERCOM / DRIFT');
    const wave = el('span', 'welcome-wave');
    wave.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 12; i++) wave.append(el('i'));
    channel.append(wave);
    this.caption = el('p', 'welcome-caption', welcomeCaptionAt(0));
    this.progress = el('progress', 'welcome-progress');
    this.progress.max = welcomeBriefing.duration;
    this.progress.value = 0;
    this.progress.setAttribute('aria-label', 'Briefing progress');
    this.status = el('span', 'welcome-status');
    this.status.setAttribute('role', 'status');
    this.time = el('span', 'welcome-time', '00 / 22 SEC');
    const playback = el('div', 'welcome-playback');
    playback.append(this.status, this.time);
    this.player.append(channel, this.caption, this.progress, playback);
    this.brief = el('button', 'welcome-brief', 'Hear the welcome');
    this.pause = el('button', 'welcome-pause', 'Pause briefing');
    this.pause.hidden = true;
    for (const button of [this.brief, this.pause]) button.type = 'button';
    this.brief.addEventListener('click', this.startBriefing);
    this.pause.addEventListener('click', this.togglePause);
    this.transcript = el('details', 'welcome-transcript');
    this.transcript.append(el('summary', '', 'Read the welcome'));
    for (const cue of welcomeBriefing.captions) this.transcript.append(el('p', '', cue.text));
    this.about.append(
      this.brief,
      this.pause,
      this.player,
      this.transcript,
      el(
        'p',
        'welcome-audio-note',
        'Audio starts only when you choose it. Enter the ship whenever you are ready.',
      ),
    );
    main.append(actions, this.about);
    if (callbacks.notice) {
      const notice = el('p', 'notice', callbacks.notice);
      notice.setAttribute('role', 'alert');
      main.append(notice);
    }
    const footer = el('footer', 'welcome-controls');
    footer.append(
      el('span', '', '4 CREW IN CRYO / HULL SEALED'),
      el('span', '', `${callbacks.dockedAt ?? 'RV DRIFT'} / INTERCOM READY`),
    );
    panel.append(main, footer);
    this.root.append(panel);
    parent.append(this.root);
    document.documentElement.classList.add('at-opening');
    document.addEventListener('visibilitychange', this.onVisibility);
    document.addEventListener('keydown', this.onKeyDown, true);
    this.root.addEventListener('pointermove', this.onPointerMove, { passive: true });
    this.root.addEventListener('pointerleave', this.resetPointer);
    window.addEventListener('blur', this.resetPointer);
    window.addEventListener('resize', this.resetPointer);
    (callbacks.onFirstWatch ? this.guided : this.begin).focus();
  }
  close(): void {
    this.root?.removeEventListener('pointermove', this.onPointerMove);
    this.root?.removeEventListener('pointerleave', this.resetPointer);
    window.removeEventListener('blur', this.resetPointer);
    window.removeEventListener('resize', this.resetPointer);
    this.resetPointer();
    this.easedPointer.x = this.easedPointer.y = 0;
    this.main = null;
    this.about.removeEventListener('toggle', this.onAboutToggle);
    this.attempt++;
    this.wantsPlayback = false;
    this.started = false;
    document.removeEventListener('visibilitychange', this.onVisibility);
    document.removeEventListener('keydown', this.onKeyDown, true);
    if (this.media) {
      this.media.pause();
      this.media.removeEventListener('timeupdate', this.onTime);
      this.media.removeEventListener('ended', this.onEnded);
      this.media.removeEventListener('error', this.onError);
      this.media = null;
    }
    this.root?.remove();
    this.root = null;
    this.callbacks = null;
    document.documentElement.classList.remove('at-opening');
  }
  private readonly requestBegin = (): void => {
    const cb = this.callbacks;
    if (!cb || !this.root) return;
    this.close();
    cb.onBegin();
  };
  private readonly startBriefing = (): void => {
    this.started = true;
    this.about.open = true;
    this.player.hidden = false;
    this.brief.hidden = true;
    this.pause.hidden = false;
    this.begin.textContent = this.enterLabel;
    try {
      if (!this.media) {
        this.media = this.createMedia(recording);
        this.media.preload = 'auto';
        this.media.volume = 0.85;
        this.media.addEventListener('timeupdate', this.onTime);
        this.media.addEventListener('ended', this.onEnded);
        this.media.addEventListener('error', this.onError);
      }
      this.media.currentTime = 0;
      this.wantsPlayback = true;
      this.onTime();
      this.play();
      this.pause.focus();
    } catch {
      this.onError();
    }
  };
  private play(): void {
    const media = this.media;
    if (!media || !this.wantsPlayback || document.hidden) return;
    const attempt = ++this.attempt;
    this.status.textContent = 'Connecting to intercom…';
    this.pause.textContent = 'Pause briefing';
    void media
      .play()
      .then(() => {
        if (this.media !== media) {
          media.pause();
          return;
        }
        if (attempt !== this.attempt) return;
        if (!this.wantsPlayback || document.hidden) {
          media.pause();
          return;
        }
        this.status.textContent = 'Welcome transmission';
        this.root?.classList.add('briefing-playing');
      })
      .catch(() => {
        if (attempt === this.attempt && this.root) this.onError();
      });
  }
  private readonly togglePause = (): void => {
    this.wantsPlayback = !this.wantsPlayback;
    if (this.wantsPlayback) this.play();
    else {
      this.attempt++;
      this.media?.pause();
      this.root?.classList.remove('briefing-playing');
      this.pause.textContent = 'Resume briefing';
      this.status.textContent = 'Transmission paused';
    }
  };
  private readonly onTime = (): void => {
    const seconds = Math.max(0, Math.min(welcomeBriefing.duration, this.media?.currentTime ?? 0));
    this.caption.textContent = welcomeCaptionAt(seconds);
    this.progress.value = seconds;
    this.time.textContent = `${Math.floor(seconds).toString().padStart(2, '0')} / 22 SEC`;
  };
  private readonly onEnded = (): void => {
    if (!this.root) return;
    this.attempt++;
    this.wantsPlayback = false;
    this.root.classList.remove('briefing-playing');
    this.onTime();
    this.progress.value = this.progress.max;
    this.time.textContent = '22 / 22 SEC';
    this.status.textContent = 'Briefing complete. Ready when you are.';
    this.begin.textContent = this.enterLabel;
    this.pause.hidden = true;
    this.brief.hidden = false;
    this.brief.textContent = 'Replay welcome';
    this.begin.focus();
  };
  private readonly onError = (): void => {
    this.attempt++;
    this.wantsPlayback = false;
    this.media?.pause();
    this.root?.classList.remove('briefing-playing');
    this.status.textContent = 'Voice unavailable. Read the welcome or enter the ship.';
    this.about.open = true;
    this.transcript.open = true;
    this.begin.textContent = this.enterLabel;
    this.pause.hidden = true;
    this.brief.hidden = false;
    this.brief.textContent = 'Try briefing again';
    this.begin.focus();
  };
  private readonly onVisibility = (): void => {
    if (document.hidden) {
      this.attempt++;
      this.media?.pause();
      this.root?.classList.remove('briefing-playing');
    } else if (this.wantsPlayback) this.play();
  };
  private readonly onAboutToggle = (): void => {
    if (!this.about.open && this.wantsPlayback) this.togglePause();
  };
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    event.stopPropagation();
    if (event.key === 'Tab' && this.root) {
      const controls = Array.from(
        this.root.querySelectorAll<HTMLElement>('button:not([hidden]), summary'),
      ).filter((node) => {
        // A closed details exposes its own summary, but hides all descendants.
        for (
          let ancestor = node.parentElement;
          ancestor && ancestor !== this.root;
          ancestor = ancestor.parentElement
        ) {
          if (
            ancestor instanceof HTMLDetailsElement &&
            !ancestor.open &&
            ancestor.querySelector(':scope > summary') !== node
          )
            return false;
        }
        return true;
      });
      const first = controls[0],
        last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
    if (event.key === 'Escape' && this.started) {
      event.preventDefault();
      this.requestBegin();
    }
  };
}
