import { el } from './panel';

const PROGRAM = [
  '# RV DRIFT / night-watch routine',
  'from vessel import telemetry',
  '',
  'def keep_watch():',
  '    for packet in telemetry.listen():',
  '        position = packet.coordinates',
  '        archive.append(position)',
  '        yield packet.signal',
  '',
  'for signal in keep_watch():',
  '    beacon.pulse(signal)',
  '    await_next_transmission()',
];

/** Decorative, silent Python playback. No code is evaluated or telemetry invented. */
export class DeckInstruments {
  readonly element = el('div', 'deck-instruments');
  private readonly code = el('div', 'deck-code-lines');
  private readonly motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  private timer: number | null = null;
  private line = 0;
  private character = 0;
  private hold = 0;
  private active = false;

  constructor(vessel: string) {
    this.element.setAttribute('aria-hidden', 'true');
    const projection = el('div', 'deck-projection-label');
    projection.append(
      el('span', '', 'VESSEL RECONSTRUCTION / 01'),
      el('strong', '', vessel),
      el('small', '', 'EXTERIOR GEOMETRY · ROTATIONAL SURVEY'),
    );
    const reticle = el('div', 'deck-projection-reticle');
    reticle.append(el('i'), el('i'), el('span', '', 'HOLO / MODEL LINK'));
    const console = el('div', 'deck-code');
    const mast = el('div', 'deck-code-mast');
    mast.append(el('span', '', 'WATCHKEEPER.PY'), el('span', '', 'PLAYBACK'));
    const signal = el('div', 'deck-signal');
    for (let i = 0; i < 28; i++) {
      const bar = el('i');
      bar.style.setProperty('--bar', String(18 + ((i * 17 + 9) % 70)));
      bar.style.setProperty('--delay', `${i * -0.13}s`);
      signal.append(bar);
    }
    console.append(mast, this.code, signal, el('small', '', 'ARCHIVE BUS / ROUTINE SIMULATION'));
    this.element.append(projection, reticle, console);
    this.motion?.addEventListener('change', this.onMotionChange);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.render();
  }

  setActive(active: boolean): void {
    this.active = active;
    this.sync();
  }

  dispose(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.motion?.removeEventListener('change', this.onMotionChange);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private readonly onMotionChange = (): void => {
    this.render();
    this.sync();
  };
  private readonly onVisibilityChange = (): void => this.sync();

  private sync(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    if (!this.active || document.hidden || this.motion?.matches) return;
    this.timer = window.setInterval(() => this.tick(), 90);
  }

  private tick(): void {
    if (this.hold > 0) {
      this.hold--;
      return;
    }
    this.character += 2;
    if (this.character > PROGRAM[this.line]!.length) {
      this.character = 0;
      this.line++;
      if (this.line === PROGRAM.length) {
        this.line = 0;
        this.hold = 24;
      }
    }
    this.render();
  }

  private render(): void {
    const end = this.motion?.matches ? 8 : this.line;
    const rows = PROGRAM.slice(Math.max(0, end - 5), end + 1).map((text, index, lines) => {
      const current = index === lines.length - 1;
      const row = el('div', current ? 'typing' : '');
      const number = Math.max(0, end - 5) + index + 1;
      row.append(
        el('span', 'deck-code-number', String(number).padStart(2, '0')),
        el(
          'span',
          '',
          current && !this.motion?.matches ? text.slice(0, this.character) : text || ' ',
        ),
      );
      return row;
    });
    this.code.replaceChildren(...rows);
  }
}
