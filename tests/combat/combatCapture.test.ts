import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CombatOverlay } from '../../src/ui/combatOverlay';
import { mulberry32 } from '../../src/core/random';
import { FORWARD, type Rock } from '../../src/combat/combatTypes';
import { vec2 } from '../../src/combat/vec2';
import { rockCollisionTime } from '../../src/combat/rockCollision';
import { COMBAT_DEFAULTS, COMBAT_PREFERENCES_KEY } from '../../src/state/combatPreferences';

function context(): CanvasRenderingContext2D {
  const gradient = { addColorStop: () => undefined };
  return new Proxy({} as CanvasRenderingContext2D, {
    get: (_t, key) =>
      key === 'createLinearGradient' || key === 'createRadialGradient'
        ? () => gradient
        : () => undefined,
    set: () => true,
  });
}
const click = (label: string): void => {
  const node = Array.from(
    document.querySelectorAll<HTMLButtonElement>('#combat .actions button'),
  ).find((b) => b.textContent?.endsWith(label));
  expect(node, label).toBeDefined();
  node!.click();
};
const key = (code: string): void => {
  document.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }));
  document.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
};
const flush = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

describe('combat capture and control settings', () => {
  let overlay: CombatOverlay;
  let owner: Element | null;
  let fullscreen: Element | null;
  let request: ReturnType<typeof vi.fn<() => Promise<void> | void>>;
  let exit: ReturnType<typeof vi.fn>;
  let fullRequest: ReturnType<typeof vi.fn>;
  let fullExit: ReturnType<typeof vi.fn>;
  const restorations: (() => void)[] = [];
  const define = (target: object, name: string, descriptor: PropertyDescriptor): void => {
    const old = Object.getOwnPropertyDescriptor(target, name);
    Object.defineProperty(target, name, { configurable: true, ...descriptor });
    restorations.push(() => {
      if (old) Object.defineProperty(target, name, old);
      else Reflect.deleteProperty(target, name);
    });
  };
  const canvas = (): HTMLCanvasElement => document.querySelector('#combat canvas')!;
  const grant = (): void => {
    owner = canvas();
    document.dispatchEvent(new Event('pointerlockchange'));
  };
  const start = (): void => {
    click('Play');
    grant();
  };
  const move = (dx: number, dy: number): void => {
    const event = new MouseEvent('mousemove', { bubbles: true, clientX: 0, clientY: 0 });
    Object.defineProperties(event, { movementX: { value: dx }, movementY: { value: dy } });
    document.dispatchEvent(event);
  };

  beforeEach(() => {
    document.body.innerHTML = '';
    localStorage.removeItem(COMBAT_PREFERENCES_KEY);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(context);
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    owner = null;
    fullscreen = null;
    request = vi.fn<() => Promise<void> | void>(() => undefined);
    exit = vi.fn(() => {
      owner = null;
      document.dispatchEvent(new Event('pointerlockchange'));
    });
    fullRequest = vi.fn(() => {
      fullscreen = document.querySelector('#combat');
      document.dispatchEvent(new Event('fullscreenchange'));
      return Promise.resolve();
    });
    fullExit = vi.fn(() => {
      fullscreen = null;
      document.dispatchEvent(new Event('fullscreenchange'));
      return Promise.resolve();
    });
    define(document, 'pointerLockElement', { get: () => owner });
    define(document, 'fullscreenElement', { get: () => fullscreen });
    define(document, 'exitPointerLock', { value: exit });
    define(document, 'exitFullscreen', { value: fullExit });
    define(HTMLCanvasElement.prototype, 'requestPointerLock', { value: request });
    define(HTMLElement.prototype, 'requestFullscreen', { value: fullRequest });
    overlay = new CombatOverlay({
      audio: { play: vi.fn() },
      random: mulberry32(3),
      resultsDelay: 0,
    });
    overlay.open('rookie', { onEnd: vi.fn() });
  });
  afterEach(() => {
    overlay.close();
    while (restorations.length) restorations.pop()!();
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.removeItem(COMBAT_PREFERENCES_KEY);
  });

  it('waits for Play and a confirmed lock; legacy void return does not imply success', async () => {
    expect(overlay.isPaused).toBe(true);
    overlay.update(1);
    expect(overlay.snapshot?.time).toBe(0);
    expect(request).not.toHaveBeenCalled();
    click('Play');
    await flush();
    expect(request).toHaveBeenCalledOnce();
    expect(overlay.isPaused).toBe(true);
    grant();
    expect(overlay.isPaused).toBe(false);
    expect(document.querySelector('#combat')?.classList.contains('mouse-locked')).toBe(true);
    overlay.update(1 / 60);
    expect(overlay.snapshot?.time).toBeGreaterThan(0);
  });

  it('uses relative movement instead of the desktop position and does not aim merely on capture', () => {
    start();
    overlay.update(1 / 60);
    expect(overlay.snapshot?.player.aim).toBe(FORWARD);
    move(80, 0);
    overlay.update(1 / 60);
    expect(overlay.snapshot!.player.aim).toBeGreaterThan(FORWARD);
  });

  it('Escape releases and pauses, repeated Escape never recaptures; Resume is explicit', () => {
    start();
    key('Escape');
    expect(overlay.isPaused).toBe(true);
    expect(exit).toHaveBeenCalledOnce();
    const time = overlay.snapshot?.time;
    overlay.update(2);
    expect(overlay.snapshot?.time).toBe(time);
    key('Escape');
    expect(request).toHaveBeenCalledOnce();
    expect(overlay.isPaused).toBe(true);
    click('Resume');
    expect(request).toHaveBeenCalledTimes(2);
    grant();
    expect(overlay.isPaused).toBe(false);
  });

  it.each(['blur', 'hidden', 'unlock'])(
    'pauses on %s and never automatically recaptures',
    (cause) => {
      start();
      if (cause === 'blur') window.dispatchEvent(new Event('blur'));
      else if (cause === 'hidden') {
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        document.dispatchEvent(new Event('visibilitychange'));
      } else {
        owner = null;
        document.dispatchEvent(new Event('pointerlockchange'));
      }
      expect(overlay.isPaused).toBe(true);
      expect(owner).toBeNull();
      document.dispatchEvent(new Event('visibilitychange'));
      expect(request).toHaveBeenCalledOnce();
    },
  );

  it('cancels pending capture when hidden, even if permission completes after returning', async () => {
    let resolve!: () => void;
    request.mockImplementationOnce(
      () =>
        new Promise<void>((done) => {
          resolve = done;
        }),
    );
    click('Play');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    owner = canvas();
    resolve();
    await flush();
    expect(overlay.isPaused).toBe(true);
    expect(owner).toBeNull();
    expect(request).toHaveBeenCalledOnce();
  });

  it('keeps the retreat shortcut usable while a pause button has keyboard focus', () => {
    const button = document.querySelector<HTMLButtonElement>('#combat .actions button')!;
    button.focus();
    button.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ', bubbles: true }));
    expect(overlay.isOpen).toBe(false);
  });

  it('handles a rejected lock without starting or leaving an unhandled rejection', async () => {
    request.mockRejectedValueOnce(new Error('not allowed'));
    click('Play');
    await flush();
    expect(overlay.isPaused).toBe(true);
    expect(document.querySelector('.dialog')?.textContent).toContain('not granted');
    click('Play with free cursor');
    expect(overlay.isPaused).toBe(false);
    canvas().dispatchEvent(new MouseEvent('mouseleave'));
    expect(overlay.isPaused).toBe(true);
  });

  it('handles legacy pointerlockerror and a non-responsive request', () => {
    vi.useFakeTimers();
    click('Play');
    document.dispatchEvent(new Event('pointerlockerror'));
    expect(overlay.isPaused).toBe(true);
    vi.advanceTimersByTime(0); // Flush the browser's focus/selection notification task.
    expect(vi.getTimerCount()).toBe(0);
    click('Play');
    vi.advanceTimersByTime(6000);
    expect(overlay.isPaused).toBe(true);
    expect(document.querySelector('.dialog')?.textContent).toContain('not granted');
    vi.advanceTimersByTime(1); // Focus task scheduled inside a timer runs on the next tick.
    expect(vi.getTimerCount()).toBe(0);
  });

  it('supports promise-based capture without requiring a second change notification', async () => {
    request.mockImplementationOnce(() => {
      owner = canvas();
      return Promise.resolve();
    });
    click('Play');
    await flush();
    expect(overlay.isPaused).toBe(false);
  });

  it('ignores late completion after Escape and releases a late granted lock', async () => {
    let resolve!: () => void;
    request.mockImplementationOnce(
      () =>
        new Promise<void>((r) => {
          resolve = r;
        }),
    );
    click('Play');
    key('Escape');
    owner = canvas();
    resolve();
    await flush();
    expect(owner).toBeNull();
    expect(overlay.isPaused).toBe(true);
  });

  it('does not release a newer legitimate lock when an older promise settles', async () => {
    let resolve!: () => void;
    request.mockImplementationOnce(
      () =>
        new Promise<void>((r) => {
          resolve = r;
        }),
    );
    click('Play');
    key('Escape');
    click('Play');
    grant();
    resolve();
    await flush();
    expect(owner).toBe(canvas());
    expect(overlay.isPaused).toBe(false);
  });

  it('releases a pending lock after close and cleans up its timeout', async () => {
    vi.useFakeTimers();
    let resolve!: () => void;
    request.mockImplementationOnce(
      () =>
        new Promise<void>((r) => {
          resolve = r;
        }),
    );
    click('Play');
    const oldCanvas = canvas();
    overlay.close();
    expect(vi.getTimerCount()).toBe(0);
    owner = oldCanvas;
    resolve();
    await flush();
    expect(owner).toBeNull();
    expect(document.getElementById('combat')).toBeNull();
  });

  it('requests fullscreen and capture from the same click; fullscreen exit pauses', async () => {
    click('Play fullscreen');
    expect(request).toHaveBeenCalledOnce();
    expect(fullRequest).toHaveBeenCalledOnce();
    expect(request.mock.invocationCallOrder[0]).toBeLessThan(
      fullRequest.mock.invocationCallOrder[0]!,
    );
    grant();
    await flush();
    expect(overlay.isPaused).toBe(false);
    fullscreen = null;
    document.dispatchEvent(new Event('fullscreenchange'));
    expect(overlay.isPaused).toBe(true);
    expect(owner).toBeNull();
  });

  it('fullscreen denial keeps a granted lock playable in the window', async () => {
    fullRequest.mockRejectedValueOnce(new Error('not available'));
    click('Play fullscreen');
    grant();
    await flush();
    expect(overlay.isPaused).toBe(false);
    expect(document.querySelector('.input-status')?.textContent).toContain(
      'Fullscreen unavailable',
    );
  });

  it('exits only its own fullscreen when leaving combat', () => {
    click('Play fullscreen');
    grant();
    overlay.close();
    expect(fullExit).toHaveBeenCalledOnce();
    overlay.open('rookie', { onEnd: vi.fn() });
    fullscreen = document.body;
    overlay.close();
    expect(fullExit).toHaveBeenCalledOnce();
  });

  it('keeps the same gun direction on switching view and resizing without mouse movement', () => {
    start();
    move(100, 0);
    overlay.update(0.2);
    const aim = overlay.snapshot!.player.aim;
    key('KeyC');
    overlay.render(1000);
    overlay.update(1 / 60);
    expect(overlay.snapshot!.player.aim).toBeCloseTo(aim);
    key('KeyC');
    overlay.render(1016);
    window.dispatchEvent(new Event('resize'));
    overlay.update(1 / 60);
    expect(overlay.snapshot!.player.aim).toBeCloseTo(aim);
    key('KeyC');
    overlay.update(1 / 60);
    expect(overlay.snapshot!.player.aim).toBeCloseTo(aim);
  });

  it('offers persistent gentle sensitivity and reticle size, native slider keys and reset', () => {
    const sensitivity = document.querySelector<HTMLInputElement>('#combat-sensitivity')!;
    const size = document.querySelector<HTMLInputElement>('#combat-reticleScale')!;
    expect(sensitivity.valueAsNumber).toBe(COMBAT_DEFAULTS.sensitivity);
    sensitivity.value = '.25';
    sensitivity.dispatchEvent(new Event('input'));
    size.value = '1.6';
    size.dispatchEvent(new Event('input'));
    const event = new KeyboardEvent('keydown', {
      code: 'ArrowLeft',
      bubbles: true,
      cancelable: true,
    });
    sensitivity.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    overlay.close();
    overlay = new CombatOverlay({ audio: { play: vi.fn() } });
    overlay.open('rookie', { onEnd: vi.fn() });
    expect(document.querySelector<HTMLInputElement>('#combat-sensitivity')!.valueAsNumber).toBe(
      0.25,
    );
    expect(document.querySelector<HTMLInputElement>('#combat-reticleScale')!.valueAsNumber).toBe(
      1.6,
    );
    document.querySelector<HTMLButtonElement>('.reset-controls')!.click();
    expect(document.querySelector<HTMLInputElement>('#combat-sensitivity')!.valueAsNumber).toBe(
      COMBAT_DEFAULTS.sensitivity,
    );
  });

  it.each([0, 1, 2])('shows collision loss and a clean Retry in combat view %i', (view) => {
    start();
    for (let i = 0; i < view; i++) key('KeyC');
    const collide = (): void => {
      const value = overlay.snapshot!.rocks[0] as Rock;
      value.pos = { ...overlay.snapshot!.player.pos };
      value.vel = vec2();
      overlay.update(1 / 60);
    };
    collide();
    expect(owner).toBeNull();
    expect(overlay.snapshot?.lossReason).toBe('collision');
    expect(document.querySelector('.dialog h2')?.textContent).toBe('Collision — Ship lost');
    expect(document.querySelector('.dialog')?.textContent).toContain('Asteroid contact');
    click('Retry');
    expect(overlay.isPaused).toBe(true);
    expect(overlay.snapshot?.lossReason).toBeNull();
    expect(overlay.snapshot?.player.hull).toBe(100);
    for (const value of overlay.snapshot!.rocks) {
      expect(rockCollisionTime(vec2(), vec2(), 26, value, 1 / 60)).toBeNull();
    }
    click('Play');
    grant();
    collide();
    click('Return to deck');
    expect(overlay.isOpen).toBe(false);
  });

  it('releases the mouse immediately on collision before a delayed results screen', () => {
    overlay.close();
    overlay = new CombatOverlay({ audio: { play: vi.fn() }, resultsDelay: 1 });
    overlay.open('rookie', { onEnd: vi.fn() });
    start();
    const value = overlay.snapshot!.rocks[0] as Rock;
    value.pos = vec2();
    overlay.update(1 / 60);
    expect(owner).toBeNull();
    expect(overlay.snapshot?.phase).toBe('lost');
    expect(document.querySelector('.dialog')).toBeNull();
    overlay.update(1);
    expect(document.querySelector('.dialog h2')?.textContent).toBe('Collision — Ship lost');
  });

  it('clears held fire/boost when pausing, and releases capture immediately on loss', () => {
    start();
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    key('Escape');
    click('Resume');
    grant();
    overlay.update(0.1);
    expect(overlay.snapshot?.player.heat).toBe(0);
    const player = overlay.snapshot!.player as { hull: number };
    player.hull = 0;
    overlay.update(0.01);
    expect(owner).toBeNull();
    expect(document.querySelector('.dialog')?.textContent).toContain('Ship lost');
  });
});
