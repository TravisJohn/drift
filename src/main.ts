/**
 * Entry point: bootstraps the Game into the #app container.
 */
import { Game } from './game';
import './ui/styles.css';
import './ui/welcome.css';
import './ui/learning/terminal.css';
import './ui/learning/dbtLab.css';
import './ui/dashboard/logbook.css';
import './ui/dashboard/deck.css';
import './ui/dashboard/atmosphere.css';
import './ui/firstWatch.css';
import './ui/dashboard/shipConsole.css';

async function bootstrap(): Promise<void> {
  const container = document.getElementById('app');
  if (!container) {
    // Explicit failure beats a silent black page.
    throw new Error('Drift: #app container not found in index.html');
  }
  let game: Game | undefined;
  let closePreview: (() => void) | undefined;
  const launch = (entry?: 'guided' | 'free'): void => {
    game = new Game(container);
    game.start(entry);
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__drift = game;
    }
  };
  // Replacing the entry module must not leave an old soundtrack playing.
  import.meta.hot?.dispose(() => {
    closePreview?.();
    game?.dispose();
  });

  const landing = new URLSearchParams(location.search).get('landing');
  if (landing === null || landing === 'cabin') {
    const { showCabinMenu } = await import('./ui/cabinMenu');
    closePreview = showCabinMenu(launch);
  } else if (landing === 'nebula' || landing === 'orbit') {
    const { showNebulaMenu } = await import('./ui/nebulaMenu');
    const orbit = landing === 'orbit' ? await import('./ui/orbitalScene') : undefined;
    closePreview = showNebulaMenu(launch, orbit?.mountOrbitalScene);
  } else {
    launch();
  }
}

void bootstrap();
