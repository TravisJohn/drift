/** The tour advances only on observed player actions or an explicit skip. */
export const FIRST_WATCH_STEPS = [
  { id: 'look', title: 'Take a look around', keys: 'HOLD RMB + DRAG', target: null },
  { id: 'move', title: 'Find your wings', keys: 'W A S D / SPACE / SHIFT', target: null },
  { id: 'deck', title: 'Meet the command deck', keys: 'FLY TO THE BLUE MARKER / E', target: null },
  {
    id: 'course',
    title: 'Choose your first course',
    keys: 'NAVIGATION / SELECT / ENGAGE',
    target: '#dashboard-tab-navigation',
  },
  {
    id: 'atmosphere',
    title: 'Make the ship comfortable',
    keys: 'COMMAND DECK / SHIP / ATMOSPHERE',
    target: '#dashboard-tab-ship',
  },
  {
    id: 'logbook',
    title: 'A record of your journey',
    keys: 'COMMAND DECK / LOGBOOK',
    target: '#dashboard-tab-logbook',
  },
  {
    id: 'training',
    title: 'Something new to discover',
    keys: 'COMMAND DECK / TRAINING / OPEN LAB',
    target: '#dashboard-tab-training',
  },
  { id: 'complete', title: 'The ship is yours', keys: 'EXPLORE AT YOUR OWN PACE', target: null },
] as const;
export type FirstWatchStep = (typeof FIRST_WATCH_STEPS)[number]['id'];
export interface FirstWatchObservation {
  readonly lookPixels?: number;
  readonly movedMetres?: number;
  readonly deckOpen?: boolean;
  readonly underway?: boolean;
  readonly atmosphereOpen?: boolean;
  readonly logbookOpen?: boolean;
  readonly learningOpen?: boolean;
}
export class FirstWatch {
  private index = -1;
  private look = 0;
  private movement = 0;
  get step(): (typeof FIRST_WATCH_STEPS)[number] | null {
    return FIRST_WATCH_STEPS[this.index] ?? null;
  }
  get ordinal(): number {
    return this.index + 1;
  }
  start(): void {
    this.index = 0;
    this.resetCounters();
  }
  close(): void {
    this.index = -1;
    this.resetCounters();
  }
  skipStep(): void {
    if (this.index >= 0 && this.index < FIRST_WATCH_STEPS.length - 1) {
      this.index++;
      this.resetCounters();
    }
  }
  observe(input: FirstWatchObservation): boolean {
    const before = this.index;
    this.look += Math.max(0, input.lookPixels ?? 0);
    this.movement += Math.max(0, input.movedMetres ?? 0);
    const done =
      this.step?.id === 'look'
        ? this.look >= 36
        : this.step?.id === 'move'
          ? this.movement >= 0.7
          : this.step?.id === 'deck'
            ? input.deckOpen
            : this.step?.id === 'course'
              ? input.underway
              : this.step?.id === 'atmosphere'
                ? input.atmosphereOpen
                : this.step?.id === 'logbook'
                  ? input.logbookOpen
                  : this.step?.id === 'training'
                    ? input.learningOpen
                    : false;
    if (done) this.skipStep();
    return this.index !== before;
  }
  private resetCounters(): void {
    this.look = 0;
    this.movement = 0;
  }
}
