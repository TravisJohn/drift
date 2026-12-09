import { GameProgress } from '../state/gameProgress';
import { welcomeBriefing, welcomeCaptionAt } from '../content/welcomeBriefing';
import welcomeAudio from '../audio/announcements/drift-welcome.mp3';
import './nebulaMenu.css';

export function showNebulaMenu(
  launch: (entry: 'guided' | 'free') => void,
  mountScene?: (root: HTMLElement) => () => void,
): () => void {
  const root = document.createElement('main');
  root.className = 'nebula-menu';
  root.setAttribute('aria-labelledby', 'nebula-title');
  root.innerHTML = `
    <div class="nebula-scene" aria-hidden="true"></div>
    <div class="nebula-shade" aria-hidden="true"></div>
    <header class="nebula-header">
      <span class="nebula-identity"><i class="nebula-insignia" aria-hidden="true"></i>RV DRIFT <b>/</b> RESEARCH VESSEL</span>
      <span class="nebula-status">SYSTEM ONLINE</span>
    </header>
    <section class="nebula-content">
      <p class="nebula-kicker">Deep space exploration</p>
      <h1 id="nebula-title">DRIFT</h1>
      <p class="nebula-tagline">The crew sleeps. Your watch begins.</p>
      <nav aria-label="Main menu">
        <button data-entry="guided">Begin first watch</button>
        <button data-entry="free"></button>
        <button data-controls>Flight controls</button>
      </nav>
      <p class="nebula-message" role="status"></p>
    </section>
    <button class="nebula-transmission">
      <span class="nebula-channel"><i aria-hidden="true"></i> Ship intercom <b>/</b> 00:22</span>
      <span class="nebula-recording">Welcome aboard <i class="nebula-play" aria-hidden="true"></i></span>
    </button>
    <footer class="nebula-footer"><span class="nebula-keys"><kbd>↑</kbd><kbd>↓</kbd> Navigate <kbd>↵</kbd> Select</span><span>DRIFT <b>//</b> BUILD 0.1.0</span></footer>
    <dialog aria-labelledby="nebula-dialog-title">
      <form method="dialog"><button class="nebula-close" aria-label="Close panel">×</button></form>
      <p class="nebula-kicker">RV Drift</p>
      <h2 id="nebula-dialog-title"></h2>
      <section class="nebula-controls">
        <dl><dt>Look around</dt><dd>Right mouse + drag</dd><dt>Move</dt><dd>W A S D</dd><dt>Ascend / descend</dt><dd>Space / Shift</dd><dt>Interact</dt><dd>E</dd><dt>Exterior view</dt><dd>V</dd><dt>Pause</dt><dd>Esc</dd></dl>
      </section>
      <section class="nebula-briefing">
        <p class="nebula-caption"></p>
        <audio controls preload="none" aria-label="Ship welcome recording"></audio>
        <details><summary>Read transmission</summary><p></p></details>
      </section>
    </dialog>`;
  const get = <T extends HTMLElement>(selector: string): T => root.querySelector<T>(selector)!;
  const nav = get<HTMLElement>('nav');
  if (mountScene) {
    root.classList.add('orbit-menu');
    get('.nebula-header').remove();
    get('.nebula-kicker').textContent = 'Research vessel / The long voyage';
    const intercom = get<HTMLButtonElement>('.nebula-transmission');
    intercom.className = 'orbit-intercom';
    intercom.textContent = 'Ship intercom';
    nav.append(intercom);
    const motion = document.createElement('button');
    motion.type = 'button';
    motion.className = 'orbit-motion';
    get('footer').append(motion);
  }
  const buttons = Array.from(nav.querySelectorAll('button'));
  const free = get<HTMLButtonElement>('[data-entry="free"]');
  free.textContent = new GameProgress().canContinue ? 'Continue voyage' : 'Explore freely';
  const dialog = get<HTMLDialogElement>('dialog');
  const controls = get<HTMLElement>('.nebula-controls');
  const briefing = get<HTMLElement>('.nebula-briefing');
  const caption = get<HTMLElement>('.nebula-caption');
  const audio = get<HTMLAudioElement>('audio');
  audio.src = welcomeAudio;
  caption.textContent = welcomeCaptionAt(0);
  get('details p').textContent = welcomeBriefing.captions.map((cue) => cue.text).join(' ');
  audio.ontimeupdate = () => {
    caption.textContent = welcomeCaptionAt(audio.currentTime);
  };
  audio.onerror = () => {
    caption.textContent = 'Audio unavailable. Read the transmission below.';
  };
  dialog.onclose = () => audio.pause();
  document.body.append(root);
  const disposeScene = mountScene?.(root);
  const close = (): void => {
    disposeScene?.();
    audio.pause();
    if (dialog.open) dialog.close();
    root.remove();
    document.removeEventListener('visibilitychange', onVisibility);
  };
  function onVisibility(): void {
    if (document.hidden) audio.pause();
  }
  document.addEventListener('visibilitychange', onVisibility);
  function openPanel(isBriefing: boolean): void {
    controls.hidden = isBriefing;
    briefing.hidden = !isBriefing;
    get('h2').textContent = isBriefing ? 'Welcome aboard' : 'Flight controls';
    dialog.showModal();
    if (isBriefing)
      void audio.play().catch(() => {
        /* Native controls allow retry. */
      });
  }
  get('[data-controls]').onclick = () => openPanel(false);
  get('.nebula-transmission, .orbit-intercom').onclick = () => openPanel(true);
  nav.onkeydown = (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    const actions = Array.from(nav.querySelectorAll('button'));
    const index = actions.indexOf(document.activeElement as HTMLButtonElement);
    actions[(index + direction + actions.length) % actions.length]?.focus();
  };
  let boarding = false;
  for (const button of buttons) {
    const entry = button.dataset.entry;
    if (entry !== 'free' && entry !== 'guided') continue;
    button.onclick = async () => {
      if (boarding) return;
      boarding = true;
      const message = get('.nebula-message');
      message.textContent = 'Boarding RV Drift…';
      root.setAttribute('aria-busy', 'true');
      // Paint the acknowledgement before constructing the Three.js scene.
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      if (!root.isConnected) return;
      try {
        launch(entry);
        close();
      } catch (error) {
        boarding = false;
        root.removeAttribute('aria-busy');
        message.textContent =
          'The ship could not start. Check that WebGL is enabled and try again.';
        console.error('DRIFT boarding failed', error);
      }
    };
  }
  buttons[0]?.focus();
  return close;
}
