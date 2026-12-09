import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DbtLab, DBT_LAB_KEY } from '../../src/learning/dbtLab';
import { checkDbtYaml } from '../../src/learning/dbtValidation';
import { PuzzleOverlay } from '../../src/ui/puzzleOverlay';

const model = 'models:\n  - name: fuel_transfers\n    description: Fuel moved between tanks.\n';
const complete = `${model}    columns:\n      - name: transfer_id\n        description: Unique transfer identifier.\n`;

describe('dbt practice YAML checks', () => {
  it('accepts semantic YAML variants, comments and optional version', () => {
    expect(checkDbtYaml(model, 0).ok).toBe(true);
    expect(checkDbtYaml(`version: 2\n${model}`, 0).ok).toBe(true);
    expect(
      checkDbtYaml(
        'models: [{description: "A transfer: from one tank to another", name: "fuel_transfers"}] # note',
        0,
      ).ok,
    ).toBe(true);
    expect(
      checkDbtYaml(
        'models:\n - name: fuel_transfers\n   description: >\n     Fuel movements\n     between tanks.\n',
        0,
      ).ok,
    ).toBe(true);
    expect(checkDbtYaml(complete, 1).ok).toBe(true);
  });
  it.each([
    '',
    'models: [',
    'models:\n\t- name: fuel_transfers',
    'models: []\nmodels: []',
    'version: 1\n' + model,
    'models: { name: fuel_transfers, description: something }',
    'models: [{name: wrong, description: fuel_transfers}]',
    'models: [{name: fuel_transfers, description: ""}]',
    'models: [{name: fuel_transfers, description: 123}]',
    `${model}  - name: fuel_transfers\n    description: Duplicate model\n`,
    '# models:\n# - name: fuel_transfers\n#   description: only comments',
  ])('rejects malformed, misplaced or missing properties: %s', (source) => {
    expect(checkDbtYaml(source, 0).ok).toBe(false);
  });
  it('requires column documentation at the column level', () => {
    expect(checkDbtYaml(model, 1).ok).toBe(false);
    expect(checkDbtYaml(`${model}    columns:\n      - name: transfer_id\n`, 1).ok).toBe(false);
    expect(checkDbtYaml(complete.replace('name: transfer_id', 'name: fuel_litres'), 1).ok).toBe(
      false,
    );
    expect(
      checkDbtYaml(`${complete}      - name: transfer_id\n        description: Duplicate\n`, 1).ok,
    ).toBe(false);
  });
  it('handles oversized documents and alias cycles without executing code', () => {
    expect(checkDbtYaml('a'.repeat(20_001), 0).ok).toBe(false);
    expect(checkDbtYaml('models: &loop [*loop]', 0).ok).toBe(false);
  });
});

describe('dbt activity lifecycle', () => {
  let body: HTMLElement;
  let lab: DbtLab;
  const host = { close: vi.fn(), complete: vi.fn() };
  const editor = () => body.querySelector<HTMLTextAreaElement>('textarea')!;
  const click = (text: string) => {
    const button = [...body.querySelectorAll('button')].find((b) => b.textContent === text);
    if (!button) throw new Error(`Missing ${text}`);
    button.click();
  };
  const type = (value: string) => {
    editor().value = value;
    editor().dispatchEvent(new Event('input', { bubbles: true }));
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    localStorage.clear();
    body = document.createElement('div');
    document.body.append(body);
    lab = new DbtLab();
    lab.mount(body, host);
  });
  afterEach(() => {
    lab.unmount();
    document.body.replaceChildren();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it('streams authored guidance, supports instant reveal and cancels timers on exit', () => {
    const message = body.querySelector('.dbt-message')!;
    expect(message.textContent).toBe('');
    vi.advanceTimersByTime(200);
    expect(message.textContent.length).toBeGreaterThan(0);
    expect(body.querySelector('[role=status]')!.textContent).toBe('');
    [...body.querySelectorAll('button')]
      .find((button) => button.textContent === 'Show full message')!
      .focus();
    click('Show full message');
    expect(document.activeElement).toBe(editor());
    expect(message.textContent).toContain('Let’s start small.');
    expect(body.querySelector('[role=status]')!.textContent).toContain('Create a schema.yml');
    lab.unmount();
    // jsdom schedules finite focus/selection work when Reveal focuses the editor.
    // An unclosed streaming interval would prevent runAllTimers from finishing.
    vi.runAllTimers();
    expect(vi.getTimerCount()).toBe(0);
    expect(body.children).toHaveLength(0);
  });
  it('keeps editing on failure, advances the conversation, and completes only explicitly', () => {
    click('Check file');
    expect(host.complete).not.toHaveBeenCalled();
    expect(body.querySelector('.needs-fix')).not.toBeNull();
    type(model);
    click('Check file');
    click('Show full message');
    expect(body.querySelector('.dbt-message')!.textContent).toContain('transfer_id');
    expect(editor().value).toBe(model);
    type(complete);
    click('Check file');
    expect(host.complete).not.toHaveBeenCalled();
    expect(body.textContent).toContain('Finish practice');
    // Editing a previously accepted answer must invalidate its completion.
    type(model);
    click('Check file');
    expect(host.complete).not.toHaveBeenCalled();
    type(complete);
    click('Check file');
    click('Finish practice');
    expect(host.complete).toHaveBeenCalledOnce();
  });
  it('saves and restores a draft independently of the voyage key', () => {
    localStorage.setItem('drift.checkpoint.v1', 'untouched');
    type(model);
    click('Check file');
    lab.unmount();
    lab = new DbtLab();
    lab.mount(body, host);
    expect(editor().value).toBe(model);
    click('Show full message');
    expect(body.querySelector('.dbt-message')!.textContent).toContain('transfer_id');
    expect(localStorage.getItem('drift.checkpoint.v1')).toBe('untouched');
    expect(JSON.parse(localStorage.getItem(DBT_LAB_KEY)!) as unknown).toMatchObject({
      step: 1,
      draft: model,
    });
  });
  it('requires reset confirmation and supports cancelling it', () => {
    type(model);
    click('Reset');
    expect(editor().value).toBe(model);
    click('Cancel');
    expect(editor().value).toBe(model);
    click('Reset');
    click('Confirm reset');
    expect(editor().value).toContain('- name: \n');
  });
  it('auto-indents Enter without capturing Tab, and supports the check shortcut', () => {
    type('models:');
    editor().setSelectionRange(7, 7);
    editor().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(editor().value).toBe('models:\n  ');
    const tab = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true });
    editor().dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
    type(model);
    editor().dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(body.querySelector('.is-correct')).not.toBeNull();
  });
  it('uses immediate text for reduced motion and survives unavailable storage', () => {
    lab.unmount();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    lab = new DbtLab({
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
    });
    lab.mount(body, host);
    expect(body.querySelector('.dbt-message')!.textContent).toContain('Let’s start small.');
    expect(body.textContent).toContain('Draft kept for this visit');
    type(model);
    click('Check file');
    expect(body.querySelector('.is-correct')).not.toBeNull();
    expect(vi.getTimerCount()).toBe(1); // pending draft save, no typing interval
  });
});

describe('coding overlay integration', () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.useRealTimers();
  });
  it('traps focus including the editor, blocks flight keys, and restores focus on Escape', () => {
    vi.useFakeTimers();
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const overlay = new PuzzleOverlay();
    const close = vi.fn();
    const gameplay = vi.fn();
    window.addEventListener('keydown', gameplay);
    try {
      overlay.open(new DbtLab(null), { onClose: close, onComplete: vi.fn() });
      expect(document.querySelector('#puzzle')!.className).toBe('coding-terminal');
      expect(document.querySelector('.terminal-stage')).toBeNull();
      const editor = document.querySelector('textarea')!;
      editor.focus();
      editor.dispatchEvent(
        new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true }),
      );
      expect(gameplay).not.toHaveBeenCalled();
      const last = document.querySelector<HTMLButtonElement>('.dbt-primary')!;
      last.focus();
      last.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true }),
      );
      expect(document.activeElement).toBe(document.querySelector('.coding-close'));
      document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
      expect(close).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(opener);
      expect(overlay.isOpen).toBe(false);
      vi.advanceTimersByTime(0);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      overlay.close();
      window.removeEventListener('keydown', gameplay);
    }
  });
});
