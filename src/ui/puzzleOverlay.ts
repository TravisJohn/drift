/**
 * PuzzleOverlay - the terminal's modal panel, hosting a PuzzleModule (M5).
 *
 * The overlay owns the chrome (panel, title, footer, Esc-to-close) and the
 * key listener while open, like DestinationMenu; the mounted module owns
 * everything inside the body. Closing always unmounts the module.
 */
import type { PuzzleModule } from '../learning/puzzleModule';
import { HologramSignal } from './learning/hologramSignal';
import { TerminalInstruments, type TerminalTelemetry } from './learning/terminalInstruments';

export interface PuzzleOverlayCallbacks {
  /** Player closed the overlay (Esc or the module asked). */
  onClose(): void;
  /** The module reported completion (fires before the overlay closes). */
  onComplete(): void;
  /** Read-only game values. The host refreshes these at two updates/second. */
  readTelemetry?(): TerminalTelemetry;
}

export class PuzzleOverlay {
  private root: HTMLDivElement | null = null;
  private module: PuzzleModule | null = null;
  private callbacks: PuzzleOverlayCallbacks | null = null;
  private previousFocus: HTMLElement | null = null;
  private signal: HologramSignal | null = null;
  private telemetryTimer: number | null = null;

  get isOpen(): boolean {
    return this.root !== null;
  }
  get guideHost(): HTMLElement | null {
    return this.root;
  }
  get activeModuleId(): string | null {
    return this.module?.id ?? null;
  }

  open(
    module: PuzzleModule,
    callbacks: PuzzleOverlayCallbacks,
    parent: HTMLElement = document.body,
  ): void {
    if (this.root) this.close();
    this.module = module;
    this.callbacks = callbacks;
    this.previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (module.presentation === 'coding') {
      this.openCoding(module, callbacks, parent);
      return;
    }

    this.root = document.createElement('div');
    this.root.id = 'puzzle';
    this.root.className = 'terminal';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'puzzle-title');
    const root = this.root;
    const masthead = document.createElement('div');
    masthead.className = 'terminal-masthead';
    const brand = document.createElement('div');
    brand.innerHTML =
      '<span class="terminal-brand">DRIFT</span><small>SHIPBOARD LEARNING ARCHIVE / DECK A</small>';
    const status = document.createElement('span');
    status.className = 'terminal-location';
    status.textContent = 'LOCAL LEARNING STATION';
    const stage = document.createElement('div');
    stage.className = 'terminal-stage';
    const instruments = new TerminalInstruments();

    const panel = document.createElement('div');
    panel.className = 'panel holo';
    for (const corner of ['tl', 'tr', 'bl', 'br']) {
      const mark = document.createElement('i');
      mark.className = `corner ${corner}`;
      mark.setAttribute('aria-hidden', 'true');
      panel.append(mark);
    }

    const header = document.createElement('div');
    header.className = 'holo-header';

    const title = document.createElement('h2');
    title.id = 'puzzle-title';
    title.textContent = module.title;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'holo-close';
    close.textContent = 'Close · Esc';
    close.setAttribute('aria-label', 'Close learning station');
    close.addEventListener('click', () => this.requestClose());
    masthead.append(brand, status, close);
    const channel = document.createElement('span');
    channel.className = 'terminal-channel';
    channel.textContent = 'PROJ-03 / PHOSPHOR ARRAY';
    header.append(title, channel);
    panel.append(header);

    const body = document.createElement('div');
    body.className = 'body';
    panel.appendChild(body);

    const footer = document.createElement('div');
    footer.className = 'footer';
    footer.textContent = 'SHIPBOARD LEARNING · Esc return to ship';
    panel.appendChild(footer);

    const desk = document.createElement('div');
    desk.className = 'terminal-desk';
    const nameplate = document.createElement('span');
    nameplate.className = 'terminal-nameplate';
    nameplate.innerHTML =
      '<i class="terminal-led"></i>PHOSPHOR / PROJ-03<small>PERSONAL LEARNING TERMINAL</small>';
    desk.append(nameplate);
    for (const [labelText, property, value, min, max] of [
      ['Projection', '--glass', 57, 25, 85],
      ['Screen age', '--wear', 40, 0, 80],
    ] as const) {
      const label = document.createElement('label');
      label.textContent = labelText;
      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.value = String(value);
      input.setAttribute(
        'aria-label',
        labelText === 'Projection' ? 'Projection contrast' : labelText,
      );
      input.addEventListener('input', () =>
        root.style.setProperty(property, String(Number(input.value) / 100)),
      );
      label.append(input);
      desk.append(label);
    }
    const testSignal = document.createElement('button');
    testSignal.type = 'button';
    testSignal.className = 'terminal-hardware';
    testSignal.textContent = 'Test signal';
    const roomView = document.createElement('button');
    roomView.type = 'button';
    roomView.className = 'terminal-hardware';
    roomView.textContent = 'Room view';
    roomView.setAttribute('aria-pressed', 'false');
    roomView.addEventListener('click', () => {
      const roomOnly = root.classList.toggle('terminal-room-only');
      stage.inert = roomOnly;
      stage.toggleAttribute('inert', roomOnly);
      roomView.textContent = roomOnly ? 'Restore projection' : 'Room view';
      roomView.setAttribute('aria-pressed', String(roomOnly));
    });
    desk.append(testSignal, roomView);
    stage.append(instruments.ship, panel, instruments.drone);
    root.append(masthead, stage, desk);
    parent.append(root);
    document.addEventListener('keydown', this.onKeyDown);

    try {
      module.mount(body, {
        close: () => this.requestClose(),
        complete: () => {
          this.callbacks?.onComplete();
          this.requestClose();
        },
      });
      if (callbacks.readTelemetry) {
        const refresh = (): void => {
          const data = callbacks.readTelemetry!();
          instruments.update(data);
          const label = `${data.phase.toUpperCase()} / ${data.location.toUpperCase()}`;
          if (status.textContent !== label) status.textContent = label;
        };
        refresh();
        this.telemetryTimer = window.setInterval(() => {
          if (!document.hidden) refresh();
        }, 500);
      }
      this.signal = new HologramSignal(root, testSignal);
    } catch (error) {
      this.close();
      throw error;
    }
    close.focus();
  }

  /** Tear down DOM, listener and the mounted module. Safe when closed. */
  close(): void {
    document.removeEventListener('keydown', this.onKeyDown);
    this.signal?.dispose();
    this.signal = null;
    if (this.telemetryTimer !== null) window.clearInterval(this.telemetryTimer);
    this.telemetryTimer = null;
    this.module?.unmount();
    this.module = null;
    this.root?.remove();
    this.root = null;
    this.callbacks = null;
    if (this.previousFocus?.isConnected) this.previousFocus.focus();
    this.previousFocus = null;
  }

  /** Close via the player/module (notifies the game), not via dispose. */
  private requestClose(): void {
    const callbacks = this.callbacks;
    this.close();
    callbacks?.onClose();
  }

  private openCoding(
    module: PuzzleModule,
    callbacks: PuzzleOverlayCallbacks,
    parent: HTMLElement,
  ): void {
    const root = document.createElement('div');
    root.id = 'puzzle';
    root.className = 'coding-terminal';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'puzzle-title');
    this.root = root;
    const panel = document.createElement('section');
    panel.className = 'coding-panel';
    const header = document.createElement('header');
    header.className = 'coding-header';
    const heading = document.createElement('div');
    const brand = document.createElement('p');
    brand.className = 'coding-brand';
    brand.textContent = 'DRIFT / LEARNING LAB';
    const title = document.createElement('h2');
    title.id = 'puzzle-title';
    title.textContent = module.title;
    heading.append(brand, title);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'coding-close';
    close.textContent = 'Return to ship ×';
    close.addEventListener('click', () => this.requestClose());
    header.append(heading, close);
    const body = document.createElement('div');
    body.className = 'coding-body';
    panel.append(header, body);
    const location = document.createElement('p');
    location.className = 'coding-location';
    location.textContent = 'ABOARD RV DRIFT';
    root.append(panel, location);
    parent.append(root);
    document.addEventListener('keydown', this.onKeyDown);
    try {
      module.mount(body, {
        close: () => this.requestClose(),
        complete: () => {
          this.callbacks?.onComplete();
          this.requestClose();
        },
      });
      if (callbacks.readTelemetry) {
        const refresh = (): void => {
          const data = callbacks.readTelemetry!();
          location.textContent = `ABOARD RV DRIFT · ${data.location.toUpperCase()} · ${data.phase.toUpperCase()}`;
        };
        refresh();
        this.telemetryTimer = window.setInterval(() => {
          if (!document.hidden) refresh();
        }, 500);
      }
      close.focus();
    } catch (error) {
      this.close();
      throw error;
    }
  }

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    // Keep space, arrows and movement keys inside the holographic activity.
    event.stopPropagation();
    if (event.code === 'Escape') {
      event.preventDefault();
      this.requestClose();
    }
    if (event.key === 'Tab' && this.root) {
      const focusable = [
        ...this.root.querySelectorAll<HTMLElement>(
          'button:not(:disabled):not([hidden]), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex="0"]',
        ),
      ].filter((node) => !node.closest('[inert], [hidden]'));
      const first = focusable[0],
        last = focusable.at(-1);
      if (
        event.shiftKey &&
        (document.activeElement === first || !this.root.contains(document.activeElement))
      ) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
  };
}
