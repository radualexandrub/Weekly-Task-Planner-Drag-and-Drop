import { Injectable, computed, effect, signal } from '@angular/core';
import { isRealDate, toKey } from './date-utils';
import { COMMON, DayWeather, INBOX, PlannerData, Task, THEMES } from './models';
import { ImportMode, ImportSummary, ParsedImport, mergeImport } from './import-export';

const STORAGE_KEY = 'weekly-planner';
const NO_TASKS: readonly Task[] = [];

export interface PastTask {
  key: string;
  index: number;
  task: Task;
}

export type ResolveAction = 'today' | 'inbox' | 'done';

const byTime = (a: Task, b: Task): number =>
  a.time && b.time ? a.time.localeCompare(b.time) : a.time ? -1 : b.time ? 1 : 0;

const themeRank = (t: Task): number => {
  const i = t.theme ? THEMES.indexOf(t.theme) : -1;
  return i < 0 ? THEMES.length : i;
};
const byTheme = (a: Task, b: Task): number => themeRank(a) - themeRank(b) || byTime(a, b);

function load(): PlannerData {
  const empty: PlannerData = { appId: 'weekly-planner', version: 1, entries: {}, unscheduled: [], common: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<PlannerData> | null;
    if (!raw || !raw.entries || typeof raw.entries !== 'object') return empty;
    for (const entry of Object.values(raw.entries)) {
      entry.tasks ??= [];
      delete (entry as { themes?: unknown }).themes;
    }
    const common = raw.common ?? [];
    for (const task of common) delete task.done;
    // Spread keeps any unknown top-level keys written by other apps
    return {
      ...raw,
      appId: 'weekly-planner',
      version: 1,
      entries: raw.entries,
      unscheduled: raw.unscheduled ?? [],
      common,
    };
  } catch {
    return empty;
  }
}

@Injectable({ providedIn: 'root' })
export class PlannerStore {
  private readonly data = signal<PlannerData>(load());
  private readonly undoState = signal<PlannerData | null>(null);
  readonly canUndo = computed(() => this.undoState() !== null);

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data(), null, 2));
      } catch {
        /* storage full or blocked: keep working in memory */
      }
    });
  }

  /** Deep copy of everything that is persisted, used for export. */
  snapshot(): PlannerData {
    return structuredClone(this.data());
  }

  /** Applies a parsed import through the normal mutation and persistence flow. */
  importData(parsed: ParsedImport, mode: ImportMode): ImportSummary {
    let summary!: ImportSummary;
    this.mutate((d) => { summary = mergeImport(d, parsed, mode); });
    return summary;
  }

  /** Tasks of a day ("YYYY-MM-DD"), Unscheduled (INBOX), or Common templates. */
  tasks(key: string): readonly Task[] {
    if (key === INBOX) return this.data().unscheduled;
    if (key === COMMON) return this.data().common;
    return this.data().entries[key]?.tasks ?? NO_TASKS;
  }

  unfinishedBefore(todayKey: string): PastTask[] {
    return Object.entries(this.data().entries)
      .filter(([key]) => isRealDate(key) && key < todayKey)
      .sort(([a], [b]) => b.localeCompare(a))
      .flatMap(([key, entry]) =>
        entry.tasks
          .map((task, index) => ({ key, index, task }))
          .filter(({ task }) => !task.done),
      );
  }

  resolvePast(picked: PastTask[], action: ResolveAction): void {
    if (!picked.length) return;
    const before = structuredClone(this.data());
    this.mutate((d) => {
      const byDay = new Map<string, Set<number>>();
      for (const pastTask of picked) {
        const indexes = byDay.get(pastTask.key) ?? new Set<number>();
        indexes.add(pastTask.index);
        byDay.set(pastTask.key, indexes);
      }

      const moved: Task[] = [];
      for (const [key, indexes] of byDay) {
        const day = d.entries[key];
        if (!day) continue;
        if (action === 'done') {
          for (const index of indexes) {
            const task = day.tasks[index];
            if (task) task.done = true;
          }
        } else {
          moved.push(...day.tasks.filter((_, index) => indexes.has(index)));
          day.tasks = day.tasks.filter((_, index) => !indexes.has(index));
        }
      }
      if (moved.length) this.list(d, action === 'today' ? toKey(new Date()) : INBOX).push(...moved);
    });
    this.undoState.set(before);
  }

  undo(): void {
    const previous = this.undoState();
    if (previous) this.data.set(previous);
    this.undoState.set(null);
  }

  weather(key: string): DayWeather | undefined {
    return this.data().entries[key]?.weather;
  }

  setWeather(key: string, weather: DayWeather): void {
    this.mutate((d) => { (d.entries[key] ??= { tasks: [] }).weather = weather; });
  }

  /** Adds missing weather data only to unpopulated days and makes the batch undoable. */
  addWeather(days: [string, DayWeather][]): number {
    const fresh = days.filter(([key]) => !this.weather(key));
    if (!fresh.length) return 0;
    const before = structuredClone(this.data());
    this.mutate((d) => {
      for (const [key, weather] of fresh) (d.entries[key] ??= { tasks: [] }).weather = weather;
    });
    this.undoState.set(before);
    return fresh.length;
  }

  addTasks(key: string, tasks: Task[]): void {
    this.mutate((d) => this.list(d, key).push(...tasks));
  }

  /** Replaces a task in place, or moves it when the date changed. */
  replaceTask(fromKey: string, index: number, toKey: string, task: Task): void {
    this.mutate((d) => {
      const from = this.list(d, fromKey);
      if (fromKey === toKey) {
        from[index] = task;
      } else {
        from.splice(index, 1);
        this.list(d, toKey).push(task);
      }
    });
  }

  /** Marks a dated task as done, using the current local time when it has none. */
  markDone(key: string, index: number): void {
    if (key === INBOX || key === COMMON) return;
    this.mutate((d) => {
      const task = this.list(d, key)[index];
      if (!task || task.done) return;
      if (!task.time) task.time = new Date().toTimeString().slice(0, 5);
      task.done = true;
    });
  }

  removeTask(key: string, index: number): Task | undefined {
    let removed: Task | undefined;
    this.mutate((d) => { [removed] = this.list(d, key).splice(index, 1); });
    return removed ? structuredClone(removed) : undefined;
  }

  /** Restores a previously removed task at its former position. */
  restoreTask(key: string, index: number, task: Task): void {
    this.mutate((d) => this.list(d, key).splice(index, 0, structuredClone(task)));
  }

  /** Drag & drop between any two lists (days or the Unscheduled box). */
  move(fromKey: string, fromIndex: number, toKey: string, toIndex: number): void {
    this.mutate((d) => {
      const [task] = this.list(d, fromKey).splice(fromIndex, 1);
      if (task) this.list(d, toKey).splice(toIndex, 0, task);
    });
  }

  /** Drag from Common reusable tasks: the template stays (and does not get deleted), 
   * the target (task moved to weekdays or unscheduled) gets a clean copy.
   * Note that tasks from Common cannot be marked as done, therefore method
   * can be reused for other tasks duplication while removing their time */
  copyTask(fromKey: string, fromIndex: number, toKey: string, toIndex: number): void {
    this.mutate((d) => {
      const source = this.list(d, fromKey)[fromIndex];
      if (!source) return;
      const copy = structuredClone(source);
      if (copy.done) delete copy.time;
      delete copy.done;
      this.list(d, toKey).splice(toIndex, 0, copy);
    });
  }

  private list(d: PlannerData, key: string): Task[] {
    if (key === INBOX) return d.unscheduled;
    if (key === COMMON) return d.common;
    return (d.entries[key] ??= { tasks: [] }).tasks;
  }

  private mutate(change: (d: PlannerData) => unknown): void {
    this.undoState.set(null);
    const next = structuredClone(this.data());
    change(next);
    next.unscheduled.sort(byTheme); // grouped by category, then by time
    next.common.sort(byTheme);
    for (const task of next.common) delete task.done;
    for (const [key, entry] of Object.entries(next.entries)) {
      entry.tasks.sort(byTime); // stable: tasks without a time keep their order, after timed ones
      // Drop empty days, but keep days that carry data from other apps (e.g. a mood)
      const foreign = Object.keys(entry).some((k) => k !== 'tasks');
      if (!foreign && !entry.tasks.length) delete next.entries[key];
    }
    this.data.set(next);
  }
}
