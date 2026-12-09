import { dbtLesson } from '../content/training/dbt';
import { checkDbtYaml, DBT_DRAFT_LIMIT } from './dbtValidation';
import type { PuzzleHost, PuzzleModule } from './puzzleModule';

export const DBT_LAB_KEY = 'drift.dbt-lab.v1';
type DbtStorage = Pick<Storage, 'getItem' | 'setItem'>;
function localStore(): DbtStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function button(text: string, action: () => void, className = ''): HTMLButtonElement {
  const node = element('button', className, text);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

/** One small authored conversation; the game continues behind its host. */
export class DbtLab implements PuzzleModule {
  readonly id = 'dbt-lab';
  readonly title = 'dbt practice';
  readonly presentation = 'coding' as const;
  private body: HTMLElement | null = null;
  private editor: HTMLTextAreaElement | null = null;
  private guide: HTMLElement | null = null;
  private spoken: HTMLElement | null = null;
  private hint: HTMLElement | null = null;
  private result: HTMLElement | null = null;
  private saved: HTMLElement | null = null;
  private action: HTMLButtonElement | null = null;
  private reveal: HTMLButtonElement | null = null;
  private timer: number | null = null;
  private saveTimer: number | null = null;
  private motion: MediaQueryList | null = null;
  private message = '';
  private finishStream: (() => void) | null = null;
  private draft: string = dbtLesson.starter;
  private step: 0 | 1 = 0;
  private passedDraft: string | null = null;
  private durable: boolean;

  constructor(private readonly storage: DbtStorage | null = localStore()) {
    this.durable = storage !== null;
  }

  mount(body: HTMLElement, host: PuzzleHost): void {
    if (this.body) throw new Error('DbtLab: already mounted');
    this.body = body;
    this.load();
    this.passedDraft = null;
    this.motion =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    this.motion?.addEventListener?.('change', this.onMotion);
    document.addEventListener('visibilitychange', this.onVisibility);

    const workspace = element('div', 'dbt-workspace');
    const conversation = element('section', 'dbt-conversation');
    conversation.setAttribute('aria-label', 'Practice instructions');
    conversation.append(element('p', 'dbt-channel', '●  SHIP GUIDE'));
    this.guide = element('p', 'dbt-message');
    this.guide.setAttribute('aria-hidden', 'true');
    this.spoken = element('p', 'sr-only');
    this.spoken.setAttribute('role', 'status');
    this.spoken.setAttribute('aria-live', 'polite');
    this.reveal = button(
      'Show full message',
      () => this.finishStream?.(),
      'dbt-text-button dbt-reveal',
    );
    const brief = element('div', 'dbt-brief');
    brief.id = 'dbt-brief';
    brief.append(element('p', 'dbt-eyebrow', 'YOUR MODEL'));
    brief.append(element('code', '', 'fuel_transfers.sql'));
    brief.append(
      element(
        'p',
        '',
        'One row per fuel transfer between the ship’s tanks. transfer_id identifies a transfer.',
      ),
    );
    this.hint = element('p', 'dbt-hint');
    this.hint.hidden = true;
    this.hint.setAttribute('role', 'status');
    const hintButton = button(
      'Need a hint?',
      () => {
        this.finishStream?.();
        this.hint!.hidden = false;
        this.hint!.textContent = dbtLesson.hints[this.step];
      },
      'dbt-text-button',
    );
    const guideActions = element('div', 'dbt-guide-actions');
    guideActions.append(hintButton, this.reveal);
    conversation.append(this.guide, this.spoken, brief, this.hint, guideActions);

    const coding = element('section', 'dbt-coding');
    coding.setAttribute('aria-label', 'YAML workspace');
    const file = element('div', 'dbt-file');
    file.append(
      element('span', 'dbt-file-tab', 'schema.yml'),
      element('span', 'dbt-language', 'YAML'),
    );
    const editorWrap = element('div', 'dbt-editor-wrap');
    const numbers = element('pre', 'dbt-lines');
    numbers.setAttribute('aria-hidden', 'true');
    const editor = element('textarea', 'dbt-editor');
    this.editor = editor;
    editor.setAttribute('aria-label', 'schema.yml editor');
    editor.setAttribute('aria-describedby', 'dbt-brief dbt-editor-help');
    editor.spellcheck = false;
    editor.autocomplete = 'off';
    editor.setAttribute('autocapitalize', 'off');
    editor.setAttribute('autocorrect', 'off');
    editor.wrap = 'off';
    editor.maxLength = DBT_DRAFT_LIMIT;
    editor.value = this.draft;
    const updateLines = (): void => {
      numbers.textContent = Array.from({ length: editor.value.split('\n').length }, (_, i) =>
        String(i + 1),
      ).join('\n');
      numbers.scrollTop = editor.scrollTop;
    };
    editor.addEventListener('scroll', () => {
      numbers.scrollTop = editor.scrollTop;
    });
    const changed = (): void => {
      this.draft = editor.value;
      this.passedDraft = null;
      this.action!.textContent = 'Check file';
      this.result!.textContent = '';
      this.result!.className = 'dbt-result';
      this.saved!.textContent = this.durable ? 'Saving draft…' : 'Draft kept for this visit';
      if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
      this.saveTimer = window.setTimeout(() => {
        this.saveTimer = null;
        this.save();
      }, 300);
      updateLines();
    };
    editor.addEventListener('input', changed);
    editor.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        this.check(host);
      } else if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault();
        const before = editor.value.slice(0, editor.selectionStart);
        const line = before.split('\n').at(-1) ?? '';
        const indent = line.match(/^ */)?.[0] ?? '';
        const insertion = `\n${indent}${line.trimEnd().endsWith(':') ? '  ' : ''}`;
        if (
          editor.value.length - (editor.selectionEnd - editor.selectionStart) + insertion.length <=
          DBT_DRAFT_LIMIT
        ) {
          editor.setRangeText(insertion, editor.selectionStart, editor.selectionEnd, 'end');
          changed();
        }
      }
    });
    editorWrap.append(numbers, editor);
    this.result = element('p', 'dbt-result');
    this.result.setAttribute('role', 'status');
    this.result.setAttribute('aria-live', 'polite');
    const actions = element('div', 'dbt-actions');
    const reset = button(
      'Reset',
      () => {
        if (reset.textContent === 'Reset') {
          reset.textContent = 'Confirm reset';
          cancel.hidden = false;
          return;
        }
        this.step = 0;
        editor.value = dbtLesson.starter;
        changed();
        this.save();
        this.hint!.hidden = true;
        this.stream(dbtLesson.opening);
        reset.textContent = 'Reset';
        cancel.hidden = true;
        editor.focus();
      },
      'dbt-text-button',
    );
    const cancel = button(
      'Cancel',
      () => {
        reset.textContent = 'Reset';
        cancel.hidden = true;
      },
      'dbt-text-button',
    );
    cancel.hidden = true;
    const pace = element('span', 'dbt-pace', 'Take your time.');
    this.action = button('Check file', () => this.check(host), 'dbt-primary');
    actions.append(reset, cancel, pace, this.action);
    const help = element(
      'p',
      'dbt-editor-help',
      'Local YAML practice · No warehouse connection · Ctrl/⌘ + Enter to check',
    );
    help.id = 'dbt-editor-help';
    this.saved = element(
      'p',
      'dbt-save-status',
      this.durable ? 'Draft saves on this device' : 'Draft kept for this visit',
    );
    coding.append(file, editorWrap, this.result, actions, help, this.saved);
    workspace.append(conversation, coding);
    body.append(workspace);
    updateLines();
    this.stream(this.step === 0 ? dbtLesson.opening : dbtLesson.next);
  }

  private check(host: PuzzleHost): void {
    if (!this.editor || !this.result || !this.action) return;
    if (this.passedDraft === this.editor.value) {
      host.complete();
      return;
    }
    const result = checkDbtYaml(this.editor.value, this.step);
    this.result.textContent = result.message;
    this.result.className = `dbt-result ${result.ok ? 'is-correct' : 'needs-fix'}`;
    if (!result.ok) {
      this.stream(`Almost. ${result.message}\n\nYou can edit the same file and try again.`);
      return;
    }
    this.hint!.hidden = true;
    if (this.step === 0) {
      this.step = 1;
      this.stream(dbtLesson.next);
    } else {
      this.passedDraft = this.editor.value;
      this.action.textContent = 'Finish practice';
      this.stream(dbtLesson.complete);
    }
    this.save();
  }

  private stream(text: string): void {
    this.stopStream();
    this.message = text;
    this.spoken!.textContent = '';
    this.guide!.textContent = '';
    this.guide!.classList.add('is-streaming');
    this.reveal!.hidden = false;
    let cursor = 0;
    this.finishStream = () => {
      this.stopStream();
      if (!this.guide) return;
      const revealing = document.activeElement === this.reveal;
      this.guide.textContent = this.message;
      this.guide.classList.remove('is-streaming');
      this.spoken!.textContent = this.message;
      this.reveal!.hidden = true;
      if (revealing) this.editor?.focus();
    };
    if (this.motion?.matches) {
      this.finishStream();
      return;
    }
    this.timer = window.setInterval(() => {
      if (document.hidden) return;
      cursor = Math.min(cursor + 2, text.length);
      this.guide!.textContent = text.slice(0, cursor);
      if (cursor === text.length) this.finishStream?.();
    }, 22);
  }

  private stopStream(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
  }
  private readonly onMotion = (): void => {
    if (this.motion?.matches) this.finishStream?.();
  };
  private readonly onVisibility = (): void => {
    if (document.hidden) this.save();
  };

  private load(): void {
    try {
      const raw = this.storage?.getItem(DBT_LAB_KEY);
      if (!raw) return;
      const value = JSON.parse(raw) as Record<string, unknown> | null;
      if (
        value?.version === 1 &&
        typeof value.draft === 'string' &&
        value.draft.length <= DBT_DRAFT_LIMIT &&
        (value.step === 0 || value.step === 1)
      ) {
        this.draft = value.draft;
        this.step = value.step;
      }
    } catch {
      this.durable = false;
    }
  }
  private save(): void {
    if (this.editor) this.draft = this.editor.value;
    try {
      this.storage?.setItem(
        DBT_LAB_KEY,
        JSON.stringify({ version: 1, draft: this.draft, step: this.step }),
      );
    } catch {
      this.durable = false;
    }
    if (this.saved)
      this.saved.textContent = this.durable
        ? 'Draft saved on this device'
        : 'Draft kept for this visit · device storage unavailable';
  }

  unmount(): void {
    if (!this.body) return;
    this.save();
    this.stopStream();
    if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.motion?.removeEventListener?.('change', this.onMotion);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.body.replaceChildren();
    this.body = null;
    this.editor = null;
    this.guide = null;
    this.spoken = null;
    this.hint = null;
    this.result = null;
    this.saved = null;
    this.action = null;
    this.reveal = null;
    this.finishStream = null;
    this.motion = null;
  }
}
