import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TitleScreen } from '../../src/ui/titleScreen';

describe('TitleScreen', () => {
  let screen: TitleScreen;

  beforeEach(() => {
    document.body.innerHTML = '';
    screen = new TitleScreen();
  });

  it('shows the name, the fiction line and a Begin button', () => {
    screen.show({ onBegin: () => undefined });
    expect(screen.isOpen).toBe(true);
    expect(document.querySelector('#title h1')?.textContent).toBe('DRIFT');
    expect(document.querySelector('#title .tagline')?.textContent).toMatch(/crew sleeps/i);
    expect(document.querySelector('#title .begin')).not.toBeNull();
  });

  it('Begin closes the screen first, then notifies (gesture-safe order)', () => {
    const order: string[] = [];
    screen.show({
      onBegin: () => {
        order.push('begin');
        expect(screen.isOpen).toBe(false); // already closed when told
      },
    });
    (document.querySelector('#title .begin') as HTMLButtonElement).click();
    expect(order).toEqual(['begin']);
    expect(document.querySelector('#title')).toBeNull();
  });

  it('shows Continue and the last dock when a checkpoint exists', () => {
    const onBegin = vi.fn();
    screen.show({ onBegin, dockedAt: 'Vesper Station' });
    expect(document.querySelector('#title .tagline')?.textContent).toContain('Vesper Station');
    const button = document.querySelector<HTMLButtonElement>('#title .begin')!;
    expect(button.textContent).toBe('Continue');
    button.click();
    expect(onBegin).toHaveBeenCalledOnce();
  });

  it('shows a notice under Begin when there is one, so a slow setup is explained', () => {
    screen.show({ onBegin: () => undefined, notice: 'Graphics acceleration is off.' });
    const notice = document.querySelector('#title .notice');
    expect(notice?.textContent).toBe('Graphics acceleration is off.');
    expect(notice?.getAttribute('role')).toBe('alert');
  });

  it('shows no notice box when there is nothing to warn about', () => {
    screen.show({ onBegin: () => undefined, notice: null });
    expect(document.querySelector('#title .notice')).toBeNull();
  });

  it('close() without Begin never notifies (dispose path)', () => {
    const onBegin = vi.fn();
    screen.show({ onBegin: onBegin as () => void });
    screen.close();
    expect(onBegin).not.toHaveBeenCalled();
    expect(screen.isOpen).toBe(false);
  });
});
