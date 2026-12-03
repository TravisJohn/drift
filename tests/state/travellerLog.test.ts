import { afterEach, describe, expect, it } from 'vitest';
import { TravellerLog, TRAVELLER_LOG_KEY, LOG_BODY_LIMIT } from '../../src/state/travellerLog';
import { PROGRESS_KEY } from '../../src/state/gameProgress';

describe('traveller archive', () => {
  afterEach(() => localStorage.clear());
  it('keeps personal entries across visits without changing the ship checkpoint', () => {
    localStorage.setItem(PROGRESS_KEY, 'existing checkpoint');
    const log = new TravellerLog(localStorage, () => 1700000000000);
    log.ensurePreface('Anchorage Point');
    log.ensurePreface('Anchorage Point');
    const note = log.addPersonal(
      ' First light ',
      'The rings looked like a thin scar.\nI stayed a little longer.',
      'Aurelia',
    );
    expect(note?.sequence).toBe(2);
    expect(note?.timestamp).toBe(1700000000000);
    const restored = new TravellerLog(localStorage);
    restored.ensurePreface('Aurelia');
    expect(restored.entries).toHaveLength(2);
    expect(restored.entries[0]!.title).toBe('First light');
    expect(restored.entries[0]!.body).toContain('\nI stayed');
    expect(restored.entries[0]!.location).toBe('Aurelia');
    expect(localStorage.getItem(PROGRESS_KEY)).toBe('existing checkpoint');
  });
  it('retains drafts through reopening and clears them only after a real entry is sealed', () => {
    const log = new TravellerLog(localStorage);
    log.setDraft('Unfinished', 'One more thought');
    const restored = new TravellerLog(localStorage);
    expect(restored.draft.body).toBe('One more thought');
    expect(restored.addPersonal('', '  ', 'Anchorage Point')).toBeNull();
    expect(restored.draft.title).toBe('Unfinished');
    restored.addPersonal('', 'A small thought.', 'Anchorage Point');
    expect(new TravellerLog(localStorage).draft).toEqual({ title: '', body: '' });
    expect(new TravellerLog(localStorage).entries[0]!.title).toBe('Personal log');
  });
  it('records actual route endpoints separately from personal notes, newest first', () => {
    const log = new TravellerLog(localStorage, () => 1700000000000);
    log.ensurePreface('Anchorage Point');
    log.recordDeparture('Anchorage Point', 'Aurelia');
    log.recordArrival('Aurelia');
    expect(log.entries.map((e) => e.sequence)).toEqual([3, 2, 1]);
    expect(log.entries[0]!.title).toBe('Arrival / Aurelia');
    expect(log.entries[1]!.body).toContain('Departure from Anchorage Point');
    expect(log.entries[1]!.body).toContain('Destination: Aurelia');
    expect(log.entries.map((e) => e.kind)).toEqual(['journey', 'journey', 'preface']);
  });
  it('rejects damaged stored records and oversized notes without crashing or overwriting a draft', () => {
    for (const raw of [
      '{',
      'null',
      JSON.stringify({ version: 1, entries: [{ sequence: -1 }], draft: { title: '', body: '' } }),
    ]) {
      localStorage.setItem(TRAVELLER_LOG_KEY, raw);
      expect(() => new TravellerLog(localStorage)).not.toThrow();
      expect(new TravellerLog(localStorage).entries).toHaveLength(0);
    }
    localStorage.removeItem(TRAVELLER_LOG_KEY);
    const log = new TravellerLog(localStorage);
    log.setDraft('Safe', 'Keep this');
    expect(log.addPersonal('Large', 'x'.repeat(LOG_BODY_LIMIT + 1), 'Anchorage Point')).toBeNull();
    expect(log.draft.body).toBe('Keep this');
    expect(log.entries).toHaveLength(0);
  });
  it('keeps the current note available in memory and reports storage failure honestly', () => {
    const unavailable = {
      getItem: () => null,
      setItem: () => {
        throw new Error('Quota');
      },
    };
    const log = new TravellerLog(unavailable);
    log.ensurePreface('Anchorage Point');
    expect(
      log.addPersonal('Remember', 'This thought stays in the current session.', 'Anchorage Point'),
    ).not.toBeNull();
    expect(log.entries[0]!.body).toContain('current session');
    expect(log.savedOnDevice).toBe(false);
  });
});
