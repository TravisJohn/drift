import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PauseMenu } from '../../src/ui/pauseMenu';

describe('PauseMenu', () => {
  let menu: PauseMenu;
  let onResume: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    document.body.innerHTML = '';
    menu = new PauseMenu();
    onResume = vi.fn<() => void>();
  });

  const open = (): void => menu.open({ onResume });

  it('shows the panel with a controls reminder and a Resume button', () => {
    open();
    expect(menu.isOpen).toBe(true);
    expect(document.querySelector('#pause h2')?.textContent).toBe('Paused');
    expect(document.querySelectorAll('#pause .controls .row').length).toBeGreaterThanOrEqual(5);
    expect(document.querySelector('#pause .resume')).not.toBeNull();
  });

  it('the Resume button closes and notifies once', () => {
    open();
    (document.querySelector('#pause .resume') as HTMLButtonElement).click();
    expect(onResume).toHaveBeenCalledOnce();
    expect(menu.isOpen).toBe(false);
    expect(document.querySelector('#pause')).toBeNull();
  });

  it('Escape resumes too', () => {
    open();
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    expect(onResume).toHaveBeenCalledOnce();
    expect(menu.isOpen).toBe(false);
  });

  it('close() without resuming never notifies and stops listening', () => {
    open();
    menu.close();
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    expect(onResume).not.toHaveBeenCalled();
  });

  it('can reopen after closing', () => {
    open();
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    open();
    expect(menu.isOpen).toBe(true);
  });

  it('offers only implemented bridge studies and changes appearance without resuming', () => {
    const onChange = vi.fn();
    menu.open({ onResume, bridgeStudy: { theme: 'classic', onChange } });
    const buttons = document.querySelectorAll<HTMLButtonElement>('.bridge-study button');
    expect(buttons).toHaveLength(2);
    buttons[1]!.click();
    expect(onChange).toHaveBeenCalledWith('warm-retro');
    expect(buttons[1]!.getAttribute('aria-pressed')).toBe('true');
    expect(buttons[0]!.getAttribute('aria-pressed')).toBe('false');
    expect(onResume).not.toHaveBeenCalled();
    expect(menu.isOpen).toBe(true);
    menu.close();
  });

  it('keeps the previous selection and reports an unsuccessful rebuild', () => {
    menu.open({
      onResume,
      bridgeStudy: {
        theme: 'classic',
        onChange: () => {
          throw new Error('build failed');
        },
      },
    });
    document.querySelector<HTMLButtonElement>('[data-theme="warm-retro"]')!.click();
    expect(document.querySelector('[data-theme="classic"]')!.getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(document.querySelector('.bridge-study p')!.textContent).toContain('Could not apply');
    menu.close();
  });
});
