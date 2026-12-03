/**
 * Entry point: bootstraps the Game into the #app container.
 */
import { Game } from './game';
import './ui/styles.css';
import './ui/learning/terminal.css';
import './ui/dashboard/logbook.css';
import './ui/dashboard/deck.css';

function bootstrap(): void {
  const container = document.getElementById('app');
  if (!container) {
    // Explicit failure beats a silent black page.
    throw new Error('Drift: #app container not found in index.html');
  }
  const game = new Game(container);
  game.start();
  // Replacing the entry module must not leave an old soundtrack playing.
  import.meta.hot?.dispose(() => game.dispose());

  if (import.meta.env.DEV) {
    // Dev-only handle so tooling can inspect live state from the console.
    (window as unknown as Record<string, unknown>).__drift = game;
  }
}

bootstrap();
