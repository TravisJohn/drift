import { parseDocument } from 'yaml';
import { dbtLesson } from '../content/training/dbt';

export const DBT_DRAFT_LIMIT = 20_000;
export interface DbtCheck {
  ok: boolean;
  message: string;
}

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const description = (value: unknown): boolean =>
  typeof value === 'string' && value.trim().length > 0;

/** Check parsed structure, never literal answer strings or executable code. */
export function checkDbtYaml(source: string, step: 0 | 1): DbtCheck {
  const fail = (message: string): DbtCheck => ({ ok: false, message });
  if (!source.trim()) return fail('Start with models: and name the model fuel_transfers.');
  if (source.length > DBT_DRAFT_LIMIT)
    return fail('Keep this practice file below 20,000 characters.');
  try {
    const document = parseDocument(source, { uniqueKeys: true });
    if (document.errors.length) {
      const error = document.errors[0]!;
      const line = error.linePos?.[0].line;
      return fail(
        `The YAML needs a small fix${line ? ` on line ${line}` : ''}. ${error.message.split('\n')[0]}`,
      );
    }
    const data: unknown = document.toJS({ maxAliasCount: 20 });
    if (!record(data)) return fail('The file needs a top-level models: list.');
    if (data.version !== undefined && data.version !== 2)
      return fail(
        'If you include version, use version: 2 for this properties file. It is not your installed dbt version.',
      );
    if (!Array.isArray(data.models))
      return fail('Under models:, use a list item beginning with - name:.');
    const models: unknown[] = data.models;
    const matches = models.filter(
      (model): model is Record<string, unknown> => record(model) && model.name === dbtLesson.model,
    );
    if (matches.length !== 1)
      return fail('Document exactly one model named fuel_transfers, matching fuel_transfers.sql.');
    const model = matches[0]!;
    if (!description(model.description))
      return fail('Add a non-empty description: beside the model’s name. Use your own words.');
    if (step === 1) {
      if (!Array.isArray(model.columns))
        return fail('Add a columns: list inside the fuel_transfers model.');
      const columns: unknown[] = model.columns;
      const matches = columns.filter(
        (column): column is Record<string, unknown> =>
          record(column) && column.name === dbtLesson.column,
      );
      if (matches.length !== 1)
        return fail('Add exactly one column named transfer_id under columns:.');
      if (!description(matches[0]!.description))
        return fail('Give transfer_id its own non-empty description: at the column level.');
    }
    return {
      ok: true,
      message:
        step === 0 ? 'Model documentation checked.' : 'Model and column documentation checked.',
    };
  } catch {
    return fail(
      'This file could not be read. Keep it to one YAML document with simple model properties.',
    );
  }
}
