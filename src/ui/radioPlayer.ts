import { OnboardRadio } from '../audio/onboardRadio';
import { el } from './dashboard/panel';

/** Brief new-song transmission, then a quiet transport that travels with the drone. */
export class RadioPlayer {
  readonly element = el('aside', 'onboard-radio-player');
  private readonly toast = el('aside', 'radio-transmission');
  private readonly title = el('div', 'radio-song');
  private readonly artist = el('div', 'radio-artist');
  private readonly play = el('button');
  private readonly unsubscribe: () => void;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private broadcast = 0;
  constructor(radio: OnboardRadio, parent: HTMLElement = document.body) {
    const identity = el('div', 'radio-identity');
    this.element.addEventListener('keydown', (event) => {
      if (event.code !== 'Escape') event.stopPropagation();
    });
    identity.append(
      el('span', 'radio-frequency', 'DRIFT FM / ONBOARD RADIO'),
      this.title,
      this.artist,
    );
    for (const [node, label, action] of [
      [el('button', '', '‹'), 'Previous song', () => radio.skip(-1)],
      [this.play, 'Play radio', () => radio.toggle()],
      [el('button', '', '›'), 'Next song', () => radio.skip(1)],
    ] as const) {
      node.type = 'button';
      node.setAttribute('aria-label', label);
      node.addEventListener('click', action);
      this.element.append(node);
    }
    this.element.prepend(identity);
    this.toast.setAttribute('role', 'status');
    this.toast.setAttribute('aria-live', 'polite');
    this.toast.setAttribute('aria-atomic', 'true');
    this.toast.hidden = true;
    this.element.hidden = true;
    parent.append(this.element, this.toast);
    this.unsubscribe = radio.subscribe(() => {
      const s = radio.snapshot;
      for (const control of this.element.querySelectorAll('button'))
        control.disabled = s.tracks.length === 0;
      this.element.hidden = s.broadcast === 0;
      this.title.textContent = s.track?.title ?? 'Receiver on standby';
      this.artist.textContent = s.status === 'playing' ? (s.track?.artist ?? '') : s.message;
      const playing = s.status === 'playing' || s.status === 'connecting';
      this.play.textContent = playing ? 'Ⅱ' : '▶';
      this.play.setAttribute('aria-label', playing ? 'Pause radio' : 'Play radio');
      if (s.broadcast === this.broadcast) return;
      this.broadcast = s.broadcast;
      if (this.timer !== null) clearTimeout(this.timer);
      this.toast.replaceChildren(
        el('div', 'radio-frequency', `${s.station} / NOW PLAYING`),
        el('div', 'radio-song', s.track?.title ?? ''),
        el('div', 'radio-artist', s.track?.artist ?? ''),
      );
      this.toast.hidden = false;
      this.timer = setTimeout(() => {
        this.toast.hidden = true;
        this.timer = null;
      }, 6500);
    });
  }
  dispose(): void {
    this.unsubscribe();
    if (this.timer !== null) clearTimeout(this.timer);
    this.element.remove();
    this.toast.remove();
  }
}
