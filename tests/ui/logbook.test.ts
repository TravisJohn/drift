import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { DashboardOverlay, type DashboardCallbacks } from '../../src/ui/dashboardOverlay';
import { buildDashboardData } from '../../src/ui/dashboardModel';
import { locations } from '../../src/content/destinations';
import { shipLayout } from '../../src/content/shipLayout';
import { TravellerLog } from '../../src/state/travellerLog';

const data = () =>
  buildDashboardData({
    companions: [],
    power: { automatic: true, voice: true, busy: false, status: 'Cooldown in 120s' },
    rooms: shipLayout.rooms,
    podCount: 4,
    phase: 'docked',
    progress: 0,
    places: locations,
    locationId: 'anchorage',
    destinationId: null,
    cruiseScale: 1,
    training: [{ id: 'visual-pareto', title: 'Visual Learning Lab' }],
    salvageRecovered: false,
  });

describe('holographic traveller logbook', () => {
  let overlay: DashboardOverlay;
  let callbacks: { [K in keyof DashboardCallbacks]: Mock<DashboardCallbacks[K]> };
  const panel = () => document.querySelector<HTMLElement>('.logbook-panel')!;
  const button = (text: string) =>
    [...panel().querySelectorAll<HTMLButtonElement>('button')].find((n) => n.textContent === text)!;
  const field = (selector: string, value: string) => {
    const node = panel().querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    node.value = value;
    node.dispatchEvent(new Event('input', { bubbles: true }));
    return node;
  };
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    overlay = new DashboardOverlay(new TravellerLog(localStorage, () => 1700000000000));
    callbacks = {
      onPowerCommand: vi.fn(),
      onRoomSelected: vi.fn(),
      onSetCourse: vi.fn(),
      onExteriorView: vi.fn(),
      onCombat: vi.fn(),
      onSalvage: vi.fn(),
      onTraining: vi.fn(),
      onClose: vi.fn(),
    };
    overlay.open(data(), callbacks, document.body, 'logbook');
  });
  afterEach(() => {
    overlay.close();
    localStorage.clear();
    vi.useRealTimers();
  });
  it('opens a sixth archive tab without leaving the ship dashboard', () => {
    expect(overlay.activeTab).toBe('logbook');
    expect(document.querySelector('#dashboard')!.classList.contains('logbook-active')).toBe(true);
    expect(panel().querySelector('.logbook-page')!.textContent).toContain(
      'The instruments keep a record',
    );
    expect(panel().querySelector('.logbook-page')!.textContent).toContain('SHIP ARCHIVE');
    expect(callbacks.onClose).not.toHaveBeenCalled();
    expect(callbacks.onRoomSelected).toHaveBeenLastCalledWith(null);
  });
  it('keeps game shortcuts and Enter out of the text fields while typing', () => {
    button('New entry').click();
    const text = field('textarea', 'A quiet watch.');
    text.focus();
    const escaped = vi.fn();
    window.addEventListener('keydown', escaped);
    for (const code of [
      'KeyE',
      'KeyT',
      'KeyA',
      'KeyD',
      'KeyW',
      'KeyS',
      'Digit1',
      'Digit6',
      'Enter',
      'ArrowLeft',
    ]) {
      const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true });
      text.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(overlay.activeTab).toBe('logbook');
    expect(overlay.isOpen).toBe(true);
    expect(callbacks.onTraining).not.toHaveBeenCalled();
    expect(callbacks.onClose).not.toHaveBeenCalled();
    expect(escaped).not.toHaveBeenCalled();
    window.removeEventListener('keydown', escaped);
  });
  it('retains a draft even when closed before its debounce expires, and reopens it', () => {
    button('New entry').click();
    field('input', 'Unfinished');
    const text = field('textarea', 'Will finish this tomorrow.');
    text.dispatchEvent(
      new KeyboardEvent('keydown', { code: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(callbacks.onClose).toHaveBeenCalledOnce(); // Game normally calls close after this callback.
    overlay.close();
    vi.advanceTimersByTime(0);
    expect(vi.getTimerCount()).toBe(0);
    overlay = new DashboardOverlay(new TravellerLog(localStorage));
    overlay.open(data(), callbacks, document.body, 'logbook');
    button('New entry').click();
    expect(panel().querySelector('input')!.value).toBe('Unfinished');
    expect(panel().querySelector('textarea')!.value).toBe('Will finish this tomorrow.');
  });
  it('flushes the final draft on page exit before its debounce fires', () => {
    button('New entry').click();
    field('textarea', 'The last few words before leaving.');
    window.dispatchEvent(new Event('pagehide'));
    expect(new TravellerLog(localStorage).draft.body).toBe('The last few words before leaving.');
  });

  it('seals and restores a plain-text personal note, preserving its location and line breaks', () => {
    button('New entry').click();
    field('input', 'Small discovery');
    field('textarea', '<script>not executable</script>\nI finally understood the chart.');
    panel()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(panel().querySelector('.logbook-page')!.textContent).toContain('Small discovery');
    expect(panel().querySelector('.logbook-page')!.textContent).toContain('Anchorage Point');
    expect(panel().querySelector('.logbook-text')!.textContent).toContain('\nI finally');
    expect(panel().querySelector('script')).toBeNull();
    expect(panel().querySelector('.logbook-editor')!.hasAttribute('hidden')).toBe(true);
    overlay.close();
    overlay = new DashboardOverlay(new TravellerLog(localStorage));
    overlay.open(data(), callbacks, document.body, 'logbook');
    expect(panel().querySelector('.logbook-page')!.textContent).toContain('Small discovery');
    button('New entry').click();
    expect(panel().querySelector('textarea')!.value).toBe('');
  });
  it('refreshes ship readings without replacing an in-progress draft or adding false entries', () => {
    button('New entry').click();
    const text = field('textarea', 'Still writing');
    text.focus();
    overlay.update(data());
    overlay.update(data());
    vi.advanceTimersByTime(400);
    expect(panel().querySelector('textarea')).toBe(text);
    expect(text.value).toBe('Still writing');
    expect(document.activeElement).toBe(text);
    expect(panel().querySelectorAll('.logbook-record')).toHaveLength(1);
    expect(panel().querySelector('.logbook-feedback')!.textContent).toContain('Draft retained');
  });
});
