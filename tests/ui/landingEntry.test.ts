import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rig = vi.hoisted(() => ({
  start: vi.fn(),
  dispose: vi.fn(),
  close: vi.fn(),
  showCabin: vi.fn(),
  launch: null as null | ((entry: 'guided' | 'free') => void),
}));
const game = vi.hoisted(() =>
  vi.fn(function () {
    return { start: rig.start, dispose: rig.dispose };
  }),
);
vi.mock('../../src/game', () => ({ Game: game }));
vi.mock('../../src/ui/cabinMenu', () => ({ showCabinMenu: rig.showCabin }));

describe('production landing entry', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    document.body.innerHTML = '<div id="app"></div>';
    window.history.replaceState(null, '', '/');
    rig.showCabin.mockImplementation((launch: (entry: 'guided' | 'free') => void) => {
      rig.launch = launch;
      return rig.close;
    });
  });
  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });
  it.each(['free', 'guided'] as const)(
    'opens the cabin at the root URL and starts %s only on entry',
    async (entry) => {
      await import('../../src/main');
      await vi.waitFor(() => expect(rig.showCabin).toHaveBeenCalledOnce());
      expect(game).not.toHaveBeenCalled();
      rig.launch!(entry);
      expect(game).toHaveBeenCalledExactlyOnceWith(document.getElementById('app'));
      expect(rig.start).toHaveBeenCalledExactlyOnceWith(entry);
    },
  );
});
