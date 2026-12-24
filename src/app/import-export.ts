import { isKey, isRealDate } from './date-utils';
import {
  DayEntry,
  DayWeather,
  PlannerData,
  TASK_COLORS,
  Task,
  THEMES,
  WEATHER_CONDITIONS,
} from './models';

/** App identifier required for an import file to be accepted. */
export const EXPORT_APP_ID = 'weekly-planner';
/** Current version of the JSON export format. */
export const EXPORT_VERSION = 1;
/** Maximum accepted JSON import file size (2 MiB). */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;
const MAX_TEXT = 500;
const MAX_LOCATION = 100;

/** Strategy used to combine imported days and task lists with planner data. */
export type ImportMode = 'add' | 'update' | 'overwrite';
/** Valid day entries grouped under their calendar year. */
export interface ImportedYear { year: number; days: Record<string, DayEntry> }
/** Normalized import content and validation counts ready for merging. */
export interface ParsedImport {
  years: ImportedYear[];
  unscheduled: Task[] | null;
  common: Task[] | null;
  validDays: number;
  skippedDays: number;
  tasks: number;
}
/** Counts of imported days added, left unchanged, replaced, or removed. */
export interface ImportSummary {
  added: number;
  unchanged: number;
  replaced: number;
  removed: number;
}

/** Error raised when an import file cannot be parsed or contains no usable data. */
export class ImportError extends Error {
  /** Creates an import error with a user-facing explanation. */
  constructor(message: string) {
    super(message);
    this.name = 'ImportError';
  }
}

/**
 * Validates and cleans one task from an untrusted JSON value.
 * Invalid optional fields are dropped, while invalid task text rejects the task.
 */
export function normalizeTask(value: unknown): Task | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  if (typeof source['text'] !== 'string') return null;
  const text = source['text'].trim();
  if (!text) return null;
  const task: Task = {
    text: text.slice(0, MAX_TEXT),
    color: (TASK_COLORS as readonly string[]).includes(source['color'] as string)
      ? source['color'] as Task['color']
      : 'default',
  };
  if (typeof source['time'] === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(source['time'])) {
    task.time = source['time'];
  }
  if (typeof source['theme'] === 'string' && (THEMES as readonly string[]).includes(source['theme'])) {
    task.theme = source['theme'];
  }
  if (source['done'] === true) task.done = true;
  return task;
}

/** Validates and bounds the persisted weather metadata on a day entry. */
export function normalizeWeather(value: unknown): DayWeather | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const condition = WEATHER_CONDITIONS.find((known) => known === source['condition']);
  if (!condition
    || typeof source['temperatureC'] !== 'number'
    || !Number.isFinite(source['temperatureC'])
    || typeof source['location'] !== 'string') {
    return null;
  }
  return {
    condition,
    temperatureC: source['temperatureC'],
    location: source['location'].slice(0, MAX_LOCATION),
  };
}

/**
 * Normalizes a day entry, retaining valid tasks, weather, and primitive metadata.
 * Returns null when the value has neither valid tasks nor valid weather.
 */
export function normalizeEntry(value: unknown): DayEntry | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const tasks = Array.isArray(source['tasks'])
    ? source['tasks'].map(normalizeTask).filter((task): task is Task => task !== null)
    : [];
  const weather = normalizeWeather(source['weather']);
  if (!tasks.length && !weather) return null;
  const entry: DayEntry = { tasks };
  if (weather) entry.weather = weather;
  for (const [key, extra] of Object.entries(source)) {
    if (key !== 'tasks' && key !== 'themes' && key !== 'weather'
      && (typeof extra === 'string' || typeof extra === 'number' || typeof extra === 'boolean')) {
      entry[key] = extra;
    }
  }
  return entry;
}

/** Checks that a JSON value is a non-array object with a plain prototype. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Parses, validates, and normalizes a planner export.
 * Throws ImportError for malformed JSON, unsupported exports, or empty valid data.
 */
export function parseImport(text: string): ParsedImport {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ImportError('The file is not valid JSON.');
  }
  if (!isPlainObject(json) || json['appId'] !== EXPORT_APP_ID) {
    throw new ImportError('This is not a file exported by this app.');
  }
  if (json['version'] !== EXPORT_VERSION) {
    throw new ImportError('This export version is not supported.');
  }
  if (!isPlainObject(json['entries'])) {
    throw new ImportError("The file has no 'entries' section.");
  }

  const grouped = new Map<number, Record<string, DayEntry>>();
  let validDays = 0;
  let skippedDays = 0;
  for (const [key, value] of Object.entries(json['entries'])) {
    if (!isKey(key) || !isRealDate(key)) {
      skippedDays++;
      continue;
    }
    const year = Number(key.slice(0, 4));
    if (year < MIN_YEAR || year > MAX_YEAR) {
      skippedDays++;
      continue;
    }
    const entry = normalizeEntry(value);
    if (!entry) {
      if (Object.prototype.hasOwnProperty.call(json['entries'], key)) skippedDays++;
      continue;
    }
    const days = grouped.get(year) ?? {};
    days[key] = entry;
    grouped.set(year, days);
    validDays++;
  }

  const normalizeList = (value: unknown): Task[] | null => {
    if (!Array.isArray(value)) return null;
    return value.map(normalizeTask).filter((task): task is Task => task !== null);
  };
  const unscheduled = Object.prototype.hasOwnProperty.call(json, 'unscheduled')
    ? normalizeList(json['unscheduled'])
    : null;
  const commonSource = Object.prototype.hasOwnProperty.call(json, 'common')
    ? normalizeList(json['common'])
    : null;
  const common = commonSource?.map((task) => {
    const copy = { ...task };
    delete copy.done;
    return copy;
  }) ?? null;

  const taskCount = (list: Task[] | null): number => list?.length ?? 0;
  const tasks = validDays === 0
    ? taskCount(unscheduled) + taskCount(common)
    : Object.values(Object.fromEntries(grouped)).reduce((total, days) =>
      total + Object.values(days).reduce((dayTotal, entry) => dayTotal + entry.tasks.length, 0), 0)
      + taskCount(unscheduled) + taskCount(common);

  if (!validDays && taskCount(unscheduled) === 0 && taskCount(common) === 0) {
    throw new ImportError('No valid data found in this file.');
  }

  return {
    years: [...grouped.entries()].sort(([a], [b]) => a - b).map(([year, days]) => ({ year, days })),
    unscheduled,
    common,
    validDays,
    skippedDays,
    tasks,
  };
}

/**
 * Appends only incoming tasks that exceed the target's existing duplicate counts.
 * Count-based comparison allows repeated tasks in the imported list to be preserved.
 */
function appendUnique(target: Task[], incoming: Task[]): void {
  const counts = new Map<string, number>();
  const key = (t: Task) => JSON.stringify([t.text, t.color, t.time ?? '', t.theme ?? '', t.done ?? false]);
  for (const t of target) counts.set(key(t), (counts.get(key(t)) ?? 0) + 1);
  for (const t of incoming) {
    const left = counts.get(key(t)) ?? 0;
    if (left > 0) {
      counts.set(key(t), left - 1);
    } else {
      target.push(t);
    }
  }
}

/**
 * Mutates draft according to the selected import mode.
 * Add keeps existing days; update replaces matching days; overwrite also removes
 * existing days in imported years that are absent from the file. Lists are merged
 * in add mode and replaced in update/overwrite mode when present in the import.
 */
export function mergeImport(draft: PlannerData, parsed: ParsedImport, mode: ImportMode): ImportSummary {
  const summary: ImportSummary = { added: 0, unchanged: 0, replaced: 0, removed: 0 };
  if (mode === 'add') {
    for (const importedYear of parsed.years) {
      for (const [date, importedEntry] of Object.entries(importedYear.days)) {
        const existing = draft.entries[date];
        if (existing) {
          summary.unchanged++;
          if (!existing.weather && importedEntry.weather) {
            existing.weather = structuredClone(importedEntry.weather);
          }
        } else {
          draft.entries[date] = structuredClone(importedEntry);
          summary.added++;
        }
      }
    }
    if (parsed.unscheduled !== null) appendUnique(draft.unscheduled, parsed.unscheduled);
    if (parsed.common !== null) appendUnique(draft.common, parsed.common);
  } else {
    for (const importedYear of parsed.years) {
      if (mode === 'overwrite') {
        for (const date of Object.keys(draft.entries)) {
          if (Number(date.slice(0, 4)) === importedYear.year && !importedYear.days[date]) {
            delete draft.entries[date];
            summary.removed++;
          }
        }
      }
      for (const [date, entry] of Object.entries(importedYear.days)) {
        if (mode === 'overwrite') summary.replaced++;
        else if (draft.entries[date]) summary.replaced++;
        else summary.added++;
        draft.entries[date] = structuredClone(entry);
      }
    }
    if (parsed.unscheduled !== null) {
      draft.unscheduled = structuredClone(parsed.unscheduled);
    }
    if (parsed.common !== null) {
      draft.common = structuredClone(parsed.common);
    }
  }
  return summary;
}
