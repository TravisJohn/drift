import {
  TravellerLog,
  LOG_TITLE_LIMIT,
  LOG_BODY_LIMIT,
  type TravellerEntry,
} from '../../state/travellerLog';
import type { DashboardData } from '../dashboardModel';
import { type DashboardPanel, el, wrapIndex } from './panel';

const stamp = (time: number): string =>
  new Intl.DateTimeFormat(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(time);
const serial = (n: number): string => String(n).padStart(4, '0');

export class LogbookPanel implements DashboardPanel {
  readonly id = 'logbook';
  readonly label = 'Logbook';
  readonly hint = '↑↓ records · New entry to write · drafts retained';
  readonly element = el('section', 'tab-panel logbook-panel');
  private readonly index = el('div', 'logbook-index');
  private readonly page = el('div', 'logbook-page');
  private readonly archive = el('div', 'logbook-layout');
  private readonly editor = el('form', 'logbook-editor');
  private readonly titleInput = el('input');
  private readonly bodyInput = el('textarea');
  private readonly storageStatus = el('span', 'logbook-storage');
  private readonly count = el('span', 'logbook-count');
  private readonly feedback = el('p', 'logbook-feedback');
  private readonly save = el('button', '', 'Seal entry');
  private data: DashboardData;
  private selected: number | null = null;
  private revision = -1;
  private editing = false;
  private draftTimer: number | null = null;

  constructor(
    data: DashboardData,
    private readonly log: TravellerLog,
  ) {
    this.data = data;
    log.ensurePreface(data.navigation.here.name);
    const mast = el('div', 'logbook-mast');
    mast.append(el('span', 'logbook-kicker', 'PERSONAL ARCHIVE / MK. I'), this.count);
    const title = el('h3', '', 'Traveller’s log');
    const intro = el('p', 'logbook-intro', 'A record of the quiet between destinations.');
    const controls = el('div', 'logbook-controls');
    const compose = el('button', '', 'New entry');
    compose.type = 'button';
    compose.addEventListener('click', () => this.compose());
    controls.append(compose, this.storageStatus);
    this.index.setAttribute('role', 'group');
    this.index.setAttribute('aria-label', 'Log entries');
    this.page.setAttribute('role', 'article');
    this.page.setAttribute('aria-label', 'Selected log entry');
    this.archive.append(this.index, this.page);
    const titleLabel = el('label', '', 'Subject');
    this.titleInput.maxLength = LOG_TITLE_LIMIT;
    this.titleInput.placeholder = 'A thought worth keeping';
    this.titleInput.setAttribute('aria-label', 'Entry subject');
    titleLabel.append(this.titleInput);
    const bodyLabel = el('label', '', 'Personal entry');
    this.bodyInput.maxLength = LOG_BODY_LIMIT;
    this.bodyInput.placeholder = 'What did you notice out there?';
    this.bodyInput.setAttribute('aria-label', 'Personal entry');
    bodyLabel.append(this.bodyInput);
    this.feedback.setAttribute('role', 'status');
    const actions = el('div', 'logbook-editor-actions');
    const back = el('button', '', 'Back to archive');
    back.type = 'button';
    back.addEventListener('click', () => {
      this.flushDraft();
      this.setEditing(false);
    });
    this.save.type = 'submit';
    actions.append(back, this.save);
    this.editor.append(
      el('p', 'logbook-kicker', 'NEW RECORD / LOCAL TIME'),
      titleLabel,
      bodyLabel,
      this.feedback,
      actions,
    );
    this.editor.hidden = true;
    this.editor.addEventListener('submit', (event) => {
      event.preventDefault();
      this.flushDraft();
      const entry = this.log.addPersonal(
        this.titleInput.value,
        this.bodyInput.value,
        this.location(),
      );
      if (!entry) {
        this.feedback.textContent = this.bodyInput.value.trim()
          ? 'Archive full. Your existing records and draft are kept.'
          : 'Write a few words before sealing this entry.';
        return;
      }
      this.selected = entry.sequence;
      this.setEditing(false);
      this.refresh();
      this.page.querySelector<HTMLElement>('h4')?.focus();
    });
    for (const field of [this.titleInput, this.bodyInput])
      field.addEventListener('input', () => {
        this.save.disabled = !this.bodyInput.value.trim();
        this.feedback.textContent = 'Draft buffering…';
        if (this.draftTimer !== null) window.clearTimeout(this.draftTimer);
        this.draftTimer = window.setTimeout(() => {
          this.draftTimer = null;
          this.flushDraft();
          this.feedback.textContent = this.log.savedOnDevice
            ? 'Draft retained on this device.'
            : 'Draft retained for this session only.';
        }, 350);
      });
    this.element.append(
      mast,
      title,
      intro,
      controls,
      this.archive,
      this.editor,
      el('div', 'logbook-tail', 'END OF RECORD / AWAITING THE NEXT WATCH ▮'),
    );
    this.refresh();
    window.addEventListener('pagehide', this.onPageHide);
  }

  update(data: DashboardData): void {
    this.data = data;
    if (this.revision !== this.log.revision) this.refresh();
    this.renderStorage();
  }
  show(): void {
    this.refresh();
  }
  move(step: number): void {
    if (this.editing || !this.log.entries.length) return;
    const at = this.log.entries.findIndex((e) => e.sequence === this.selected);
    this.selected = this.log.entries[wrapIndex(at + step, this.log.entries.length)]!.sequence;
    this.refresh();
  }
  activate(): void {
    if (!this.editing) this.page.querySelector<HTMLElement>('h4')?.focus();
  }
  dispose(): void {
    window.removeEventListener('pagehide', this.onPageHide);
    if (this.editing) this.flushDraft();
    if (this.draftTimer !== null) window.clearTimeout(this.draftTimer);
    this.draftTimer = null;
  }

  private compose(): void {
    if (this.editing) {
      this.titleInput.focus();
      return;
    }
    this.titleInput.value = this.log.draft.title;
    this.bodyInput.value = this.log.draft.body;
    this.feedback.textContent = 'A small observation is enough.';
    this.save.disabled = !this.bodyInput.value.trim();
    this.setEditing(true);
    this.titleInput.focus();
  }

  private readonly onPageHide = (): void => {
    if (this.editing) this.flushDraft();
  };
  private setEditing(value: boolean): void {
    this.editing = value;
    this.editor.hidden = !value;
    this.archive.hidden = value;
  }
  private flushDraft(): void {
    if (this.draftTimer !== null) window.clearTimeout(this.draftTimer);
    this.draftTimer = null;
    this.log.setDraft(this.titleInput.value, this.bodyInput.value);
    this.renderStorage();
  }
  private location(): string {
    const nav = this.data.navigation,
      to = nav.destinations.find((p) => p.id === nav.courseId);
    return to ? `En route to ${to.name}` : nav.here.name;
  }
  private renderStorage(): void {
    this.storageStatus.textContent = this.log.savedOnDevice
      ? 'LOCAL MEMORY / SAVED ON THIS DEVICE'
      : 'SESSION MEMORY / NOT SAVED TO DEVICE';
  }
  private refresh(): void {
    this.revision = this.log.revision;
    const entries = this.log.entries;
    if (!entries.some((e) => e.sequence === this.selected))
      this.selected = entries[0]?.sequence ?? null;
    this.count.textContent = `${String(entries.length).padStart(3, '0')} RECORDS`;
    this.index.replaceChildren(
      ...entries.map((entry) => {
        const pick = el('button', 'logbook-record');
        pick.type = 'button';
        pick.setAttribute('aria-pressed', String(entry.sequence === this.selected));
        pick.append(
          el(
            'span',
            'logbook-record-id',
            `LOG ${serial(entry.sequence)} / ${entry.kind === 'personal' ? 'PERSONAL' : entry.kind === 'preface' ? 'PREFACE' : 'SHIP RECORD'}`,
          ),
          el('span', 'logbook-record-title', entry.title),
          el('small', '', stamp(entry.timestamp)),
        );
        pick.addEventListener('click', () => {
          this.selected = entry.sequence;
          this.refresh();
        });
        return pick;
      }),
    );
    const entry = entries.find((e) => e.sequence === this.selected);
    this.page.replaceChildren();
    if (entry) this.renderEntry(entry);
    this.renderStorage();
  }
  private renderEntry(entry: TravellerEntry): void {
    const heading = el('h4', '', entry.title);
    heading.tabIndex = -1;
    const when = el('time', '', stamp(entry.timestamp));
    when.dateTime = new Date(entry.timestamp).toISOString();
    const meta = el('div', 'logbook-meta');
    meta.append(when, el('span', '', entry.location));
    this.page.append(
      el(
        'p',
        'logbook-kicker',
        `RECORD ${serial(entry.sequence)} / ${entry.kind === 'personal' ? 'TRAVELLER' : 'SHIP ARCHIVE'}`,
      ),
      heading,
      meta,
      el('p', 'logbook-text', entry.body),
      el('span', 'logbook-signoff', entry.kind === 'personal' ? '— Traveller' : '— Ship archive'),
    );
  }
}
