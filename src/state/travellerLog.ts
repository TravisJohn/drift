/** A separate local archive; never changes the ship checkpoint or learning state. */
export const TRAVELLER_LOG_KEY = 'drift.traveller-log.v1';
export const LOG_TITLE_LIMIT = 72;
export const LOG_BODY_LIMIT = 4000;
const ENTRY_LIMIT = 2000;

export interface TravellerEntry {
  readonly sequence: number;
  readonly timestamp: number;
  readonly kind: 'preface' | 'journey' | 'personal';
  readonly title: string;
  readonly body: string;
  readonly location: string;
}
export interface LogDraft {
  readonly title: string;
  readonly body: string;
}
type LogStorage = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): LogStorage | null {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
}
function validDraft(value: unknown): value is LogDraft {
  if (!value || typeof value !== 'object') return false;
  const d = value as Partial<LogDraft>;
  return (
    typeof d.title === 'string' &&
    d.title.length <= LOG_TITLE_LIMIT &&
    typeof d.body === 'string' &&
    d.body.length <= LOG_BODY_LIMIT
  );
}
function validEntry(value: unknown): value is TravellerEntry {
  if (!validDraft(value)) return false;
  const e = value as Partial<TravellerEntry>;
  return (
    Number.isSafeInteger(e.sequence) &&
    e.sequence! > 0 &&
    typeof e.timestamp === 'number' &&
    Number.isFinite(e.timestamp) &&
    e.timestamp >= 0 &&
    e.timestamp < 8.64e15 &&
    ['preface', 'journey', 'personal'].includes(e.kind ?? '') &&
    typeof e.location === 'string' &&
    e.location.length <= 160 &&
    e.body!.trim().length > 0
  );
}

export class TravellerLog {
  private records: TravellerEntry[] = [];
  private pending: LogDraft = { title: '', body: '' };
  private sequence = 1;
  private changes = 0;
  private durable = false;

  constructor(
    private readonly storage: LogStorage | null = defaultStorage(),
    private readonly now: () => number = Date.now,
  ) {
    this.durable = storage !== null;
    try {
      const raw = storage?.getItem(TRAVELLER_LOG_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as { version?: unknown; entries?: unknown; draft?: unknown };
      if (
        saved.version !== 1 ||
        !Array.isArray(saved.entries) ||
        saved.entries.length > ENTRY_LIMIT ||
        !saved.entries.every(validEntry) ||
        !validDraft(saved.draft)
      )
        return;
      const entries = saved.entries;
      if (new Set(entries.map((e) => e.sequence)).size !== entries.length) return;
      this.records = [...entries].sort((a, b) => b.sequence - a.sequence);
      this.pending = saved.draft;
      this.sequence = (this.records[0]?.sequence ?? 0) + 1;
    } catch {
      this.durable = false;
    }
  }

  get entries(): readonly TravellerEntry[] {
    return this.records;
  }
  get draft(): LogDraft {
    return this.pending;
  }
  get revision(): number {
    return this.changes;
  }
  get savedOnDevice(): boolean {
    return this.durable;
  }

  ensurePreface(location: string): void {
    if (this.records.length) return;
    this.append(
      'preface',
      'The quiet between destinations',
      'The instruments keep a record of where we go. This archive is for the things they leave out.\n\nA light in a distant window. A small repair. A new idea that finally makes sense.\n\nThe crew is sleeping. The ship is listening. The next entry is yours.',
      location,
    );
  }

  setDraft(title: string, body: string): void {
    if (title.length > LOG_TITLE_LIMIT || body.length > LOG_BODY_LIMIT) return;
    this.pending = { title, body };
    this.persist();
  }

  addPersonal(title: string, body: string, location: string): TravellerEntry | null {
    if (!body.trim() || title.length > LOG_TITLE_LIMIT || body.length > LOG_BODY_LIMIT) return null;
    const entry = this.append('personal', title.trim() || 'Personal log', body.trim(), location);
    if (entry) {
      this.pending = { title: '', body: '' };
      this.persist();
    }
    return entry;
  }

  recordDeparture(from: string, to: string): void {
    this.append(
      'journey',
      `Bound for ${to}`,
      `Departure from ${from} confirmed.\nDestination: ${to}.\nAutopilot has the course.`,
      from,
    );
  }
  recordArrival(location: string): void {
    this.append(
      'journey',
      `Arrival / ${location}`,
      'Docking confirmed. The next watch begins here.',
      location,
    );
  }

  private append(
    kind: TravellerEntry['kind'],
    title: string,
    body: string,
    location: string,
  ): TravellerEntry | null {
    if (this.records.length >= ENTRY_LIMIT || !Number.isSafeInteger(this.sequence)) return null;
    const entry: TravellerEntry = {
      sequence: this.sequence++,
      timestamp: this.now(),
      kind,
      title,
      body,
      location,
    };
    this.records = [entry, ...this.records];
    this.changes++;
    this.persist();
    return entry;
  }
  private persist(): void {
    try {
      if (!this.storage) {
        this.durable = false;
        return;
      }
      this.storage.setItem(
        TRAVELLER_LOG_KEY,
        JSON.stringify({ version: 1, entries: this.records, draft: this.pending }),
      );
      this.durable = true;
    } catch {
      this.durable = false;
    }
  }
}
