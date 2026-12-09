import type { FirstWatchStep } from '../state/firstWatch';
/** Each paragraph is a separate activity-triggered recording, not a timed lecture. */
export const firstWatchVoice: Record<FirstWatchStep, string> = {
  look: 'Welcome to your first watch. Hold the right mouse button and gently look around. I will wait for you.',
  move: 'Now try moving your drone with W, A, S and D. Space lifts you up, and Shift brings you down. Take your time.',
  deck: 'The blue marker points to the command deck. Fly close to the holographic table, then press E to open it.',
  course:
    'This is navigation. Choose a destination, then press Engage to start your voyage. Autopilot will do the flying.',
  atmosphere:
    'Let us make the ship comfortable. Open the command deck, choose Ship, then Atmosphere. Your lighting and sound controls are here.',
  logbook:
    'Next, choose Logbook on the command deck. This is your private journal, saved on this device. You can write whenever you like.',
  training:
    'Now choose Training on the command deck. Open the Visual Learning Lab to explore one chart at a time, using fictional ship data.',
  complete:
    'Your first watch is complete. The radio, your journal and the learning lab are yours to explore. There is no hurry. Make yourself at home.',
};
