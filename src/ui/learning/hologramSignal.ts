/** Presentation-only, owned by one open terminal. Never touches lesson state. */
export class HologramSignal {
  private readonly motion = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  private timer: number | null = null;
  private end: number | null = null;
  private panel: HTMLElement | null = null;
  private disposed = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly button: HTMLButtonElement,
  ) {
    this.motion?.addEventListener('change', this.onPreference);
    document.addEventListener('visibilitychange', this.onVisibility);
    button.addEventListener('click', this.preview);
    this.onPreference();
  }

  readonly preview = (): void => {
    this.burst(this.root.querySelector<HTMLElement>('.panel.holo'));
    this.schedule();
  };

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.motion?.removeEventListener('change', this.onPreference);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.button.removeEventListener('click', this.preview);
  }

  private clearBurst(): void {
    if (this.end !== null) window.clearTimeout(this.end);
    this.end = null;
    this.panel?.classList.remove('signal-glitch');
    this.panel = null;
  }

  private stop(): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    this.clearBurst();
  }

  private burst(panel: HTMLElement | null): void {
    if (
      !panel ||
      this.disposed ||
      this.motion?.matches ||
      document.hidden ||
      this.root.classList.contains('terminal-room-only')
    )
      return;
    this.clearBurst();
    this.panel = panel;
    panel.classList.add('signal-glitch');
    this.end = window.setTimeout(() => this.clearBurst(), 340);
  }

  private schedule(delay = 11000 + Math.random() * 12000): void {
    if (this.timer !== null) window.clearTimeout(this.timer);
    this.timer = null;
    if (this.disposed || this.motion?.matches || document.hidden) return;
    this.timer = window.setTimeout(() => {
      const operating = this.root.querySelector(
        'button:hover, input:hover, select:hover, [role="button"]:hover, button:focus-visible, input:focus-visible, select:focus-visible, [role="button"]:focus-visible',
      );
      if (!operating) {
        const panels = [...this.root.querySelectorAll<HTMLElement>('.holo')].filter(
          (panel) => panel.getClientRects().length,
        );
        this.burst(
          Math.random() < 0.65
            ? this.root.querySelector<HTMLElement>('.panel.holo')
            : (panels[Math.floor(Math.random() * panels.length)] ?? null),
        );
      }
      this.schedule();
    }, delay);
  }

  private readonly onPreference = (): void => {
    this.stop();
    this.button.disabled = !!this.motion?.matches;
    this.button.textContent = this.motion?.matches ? 'Steady signal' : 'Test signal';
    this.schedule(4500);
  };

  private readonly onVisibility = (): void => {
    this.stop();
    if (!document.hidden) this.schedule(6000 + Math.random() * 5000);
  };
}
