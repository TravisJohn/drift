/**
 * PauseMenu - Esc while roaming (M7). The simulation freezes underneath.
 *
 * Owns its key listener while open, like the other overlays: Esc resumes.
 * A small controls reminder lives here so the HUD can stay empty.
 */
import type { BridgeThemeId } from '../config/interiorThemes';

export interface PauseMenuCallbacks {
  onResume(): void;
  onFirstWatch?(): void;
  readonly bridgeStudy?: {
    readonly theme: BridgeThemeId;
    onChange(theme: BridgeThemeId): void;
  };
}

const CONTROLS: readonly (readonly [string, string])[] = [
  ['WASD', 'move'],
  ['Space / Shift', 'up & down'],
  ['Right mouse + drag', 'look around'],
  ['E', 'interact'],
  ['V', 'exterior view'],
  ['Esc', 'pause / resume'],
  ['F2', 'performance readout'],
];

export class PauseMenu {
  private root: HTMLDivElement | null = null;
  private callbacks: PauseMenuCallbacks | null = null;

  get isOpen(): boolean {
    return this.root !== null;
  }

  open(callbacks: PauseMenuCallbacks, parent: HTMLElement = document.body): void {
    if (this.root) this.close();
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.id = 'pause';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Paused');

    const panel = document.createElement('div');
    panel.className = 'panel';

    const title = document.createElement('h2');
    title.textContent = 'Paused';
    panel.appendChild(title);

    const list = document.createElement('div');
    list.className = 'controls';
    for (const [keys, action] of CONTROLS) {
      const row = document.createElement('div');
      row.className = 'row';
      const k = document.createElement('span');
      k.className = 'keys';
      k.textContent = keys;
      const a = document.createElement('span');
      a.className = 'action';
      a.textContent = action;
      row.append(k, a);
      list.appendChild(row);
    }
    panel.appendChild(list);

    if (callbacks.bridgeStudy) {
      const study = document.createElement('fieldset');
      study.className = 'bridge-study';
      const legend = document.createElement('legend');
      legend.textContent = 'Ship interior study';
      const note = document.createElement('p');
      note.setAttribute('role', 'status');
      note.textContent =
        'Choose a look, then explore the bridge, hallway and learning lab. Your choice is temporary.';
      study.append(legend, note);
      const buttons: HTMLButtonElement[] = [];
      for (const [id, label] of [
        ['classic', 'Classic'],
        ['warm-retro', 'Warm Retro'],
      ] as const) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.theme = id;
        button.textContent = label;
        button.setAttribute('aria-pressed', String(id === callbacks.bridgeStudy.theme));
        button.addEventListener('click', () => {
          try {
            callbacks.bridgeStudy!.onChange(id);
            for (const other of buttons)
              other.setAttribute('aria-pressed', String(other === button));
            note.textContent = `${label} applied. Resume to explore; your position stays the same.`;
          } catch {
            note.textContent = 'Could not apply this look. The previous style is still active.';
          }
        });
        buttons.push(button);
        study.append(button);
      }
      panel.append(study);
    }

    const resume = document.createElement('button');
    resume.className = 'resume';
    resume.type = 'button';
    resume.textContent = 'Resume';
    resume.addEventListener('click', () => this.requestResume());
    panel.appendChild(resume);

    if (callbacks.onFirstWatch) {
      const tour = document.createElement('button');
      tour.type = 'button';
      tour.className = 'replay-first-watch';
      tour.textContent = 'Replay First Watch tour';
      tour.addEventListener('click', () => {
        this.close();
        callbacks.onResume();
        callbacks.onFirstWatch?.();
      });
      panel.append(tour);
    }

    this.root.appendChild(panel);
    parent.appendChild(this.root);
    document.addEventListener('keydown', this.onKeyDown);
    resume.focus();
  }

  /** Tear down without notifying (dispose path). Safe when closed. */
  close(): void {
    document.removeEventListener('keydown', this.onKeyDown);
    this.root?.remove();
    this.root = null;
    this.callbacks = null;
  }

  private requestResume(): void {
    const callbacks = this.callbacks;
    this.close();
    callbacks?.onResume();
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    event.stopPropagation();
    if (event.code === 'Tab' && this.root) {
      const controls = Array.from(this.root.querySelectorAll<HTMLButtonElement>('button'));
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
    if (event.code === 'Escape') {
      event.preventDefault();
      this.requestResume();
    }
  };
}
