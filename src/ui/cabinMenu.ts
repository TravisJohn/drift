import { mulberry32 } from '../core/random';
import { GameProgress } from '../state/gameProgress';
import { getLocation } from '../content/destinations';
import { TitleScreen } from './titleScreen';
import './cabinMenu.css';

type WindowView = 'stars' | 'nebula' | 'planet';
function isWindowView(value: unknown): value is WindowView {
  return value === 'stars' || value === 'nebula' || value === 'planet';
}
function initialWindowView(): WindowView {
  const requested = new URLSearchParams(window.location.search).get('view');
  if (isWindowView(requested)) return requested;
  // Sample once per opening. A previous manual choice must not pin future visits.
  const views: readonly WindowView[] = ['stars', 'nebula', 'planet'];
  return views[Math.floor(Math.random() * views.length)]!;
}

/** The main front door: a warm cabin with a randomly chosen view through its transparent windows. */
export function showCabinMenu(launch: (entry: 'guided' | 'free') => void): () => void {
  const root = document.createElement('div');
  root.className = 'cabin-menu';
  root.innerHTML = `
    <div class="cabin-scene" aria-hidden="true">
      <div class="cabin-sky"><div class="cabin-nebula"></div><div class="cabin-stars"></div><div class="cabin-horizon"></div></div>
      <div class="cabin-interior"></div><div class="cabin-glass"></div>
    </div>`;
  document.body.append(root);
  const stars = root.querySelector<HTMLElement>('.cabin-stars')!;
  const random = mulberry32(12010);
  for (let i = 0; i < 190; i++) {
    const star = document.createElement('i');
    star.style.left = `${random() * 100}%`;
    star.style.top = `${random() * 100}%`;
    star.style.opacity = String(0.16 + random() * 0.56);
    star.style.width = star.style.height = `${i % 11 === 0 ? 1.7 : 1}px`;
    stars.append(star);
  }
  const screen = new TitleScreen();
  const progress = new GameProgress();
  let closed = false;
  let boarding = false;
  let frame = 0;
  let last = 0;
  let elapsed = 0;
  let paused = false;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const tools = document.createElement('div');
  tools.className = 'cabin-tools';
  const views = document.createElement('div');
  views.className = 'cabin-views';
  views.setAttribute('role', 'group');
  views.setAttribute('aria-label', 'Window view');
  const viewLabel = document.createElement('span');
  viewLabel.textContent = 'Window';
  views.append(viewLabel);
  const viewButtons = new Map<WindowView, HTMLButtonElement>();
  function selectView(view: WindowView): void {
    root.dataset.windowView = view;
    for (const [value, button] of viewButtons)
      button.setAttribute('aria-pressed', String(value === view));
  }
  for (const view of ['stars', 'nebula', 'planet'] as const) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = view.charAt(0).toUpperCase() + view.slice(1);
    button.dataset.view = view;
    viewButtons.set(view, button);
    button.addEventListener(
      'click',
      () => {
        selectView(view);
      },
      options,
    );
    views.append(button);
  }
  selectView(initialWindowView());
  const motion = document.createElement('button');
  motion.type = 'button';
  motion.className = 'cabin-motion';
  tools.append(views, motion);

  function close(): void {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(frame);
    listeners.abort();
    screen.close();
    root.remove();
  }
  function enter(entry: 'guided' | 'free'): void {
    if (closed || boarding) return;
    boarding = true;
    // TitleScreen invokes this synchronously from the entry gesture, preserving audio unlock.
    try {
      launch(entry);
      close();
    } catch (error) {
      boarding = false;
      mountControls('The ship could not start. Check that WebGL is enabled and try again.');
      console.error('DRIFT cabin boarding failed', error);
    }
  }
  function mountControls(notice?: string): void {
    screen.show(
      {
        onBegin: () => enter('free'),
        onFirstWatch: () => enter('guided'),
        dockedAt: progress.canContinue ? getLocation(progress.snapshot.locationId).name : undefined,
        notice,
      },
      root,
    );
    root.querySelector<HTMLElement>('.welcome-kicker')!.textContent =
      'RV DRIFT / HOME BETWEEN STARS';
    root.querySelector<HTMLElement>('.welcome-purpose')!.textContent =
      'A quiet ship. A little learning. A place to unwind.';
    root.querySelector<HTMLElement>('.welcome-controls span')!.textContent =
      'THE CREW SLEEPS. TAKE YOUR TIME.';
    root.querySelector('.welcome-panel')!.append(tools);
  }
  mountControls();

  function paint(): void {
    const { x, y } = screen.parallax;
    const time = reduced.matches ? 0 : elapsed;
    root.style.setProperty('--cabin-x', `${-x * 8 + Math.sin(time * 0.07) * 1.3}px`);
    root.style.setProperty('--cabin-y', `${-y * 5 + Math.sin(time * 0.09) * 0.9}px`);
    root.style.setProperty('--sky-x', `${-x * 2 + Math.sin(time * 0.025) * 3}px`);
    root.style.setProperty('--sky-y', `${-y * 1.5}px`);
    root.style.setProperty('--horizon-x', `${-x * 4}px`);
    root.style.setProperty('--horizon-y', `${-y * 3}px`);
  }
  function tick(now: number): void {
    const dt = last ? Math.min((now - last) / 1000, 0.1) : 0;
    last = now;
    elapsed += dt;
    screen.updateMotion(dt, false);
    paint();
    frame = requestAnimationFrame(tick);
  }
  function sync(): void {
    cancelAnimationFrame(frame);
    last = 0;
    motion.textContent = reduced.matches
      ? 'Motion reduced'
      : paused
        ? 'Resume motion'
        : 'Pause motion';
    motion.disabled = reduced.matches;
    motion.setAttribute('aria-pressed', String(paused || reduced.matches));
    if (reduced.matches) screen.updateMotion(0, true);
    paint();
    if (!closed && !paused && !reduced.matches && !document.hidden) {
      frame = requestAnimationFrame(tick);
    }
  }
  motion.addEventListener(
    'click',
    () => {
      paused = !paused;
      sync();
    },
    options,
  );
  reduced.addEventListener('change', sync, options);
  document.addEventListener('visibilitychange', sync, options);
  sync();
  return close;
}
