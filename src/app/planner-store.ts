import { Injectable, effect, signal } from '@angular/core';
import { INBOX, PlannerData, Task, THEMES } from './models';

const STORAGE_KEY = 'weekly-planner';
const NO_TASKS: readonly Task[] = [];
const NO_THEMES: readonly string[] = [];

const byTime = (a: Task, b: Task): number =>
  a.time && b.time ? a.time.localeCompare(b.time) : a.time ? -1 : b.time ? 1 : 0;

const themeRank = (t: Task): number => {
  const i = t.theme ? THEMES.indexOf(t.theme) : -1;
  return i < 0 ? THEMES.length : i;
};
const byTheme = (a: Task, b: Task): number => themeRank(a) - themeRank(b) || byTime(a, b);

function load(): PlannerData {
  const empty: PlannerData = { appId: 'weekly-planner', version: 1, entries: {}, unscheduled: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<PlannerData> | null;
    if (!raw || !raw.entries || typeof raw.entries !== 'object') return empty;
    for (const entry of Object.values(raw.entries)) {
      entry.themes ??= [];
      entry.tasks ??= [];
    }
    // Spread keeps any unknown top-level keys written by other apps
    return { ...raw, appId: 'weekly-planner', version: 1, entries: raw.entries, unscheduled: raw.unscheduled ?? [] };
  } catch {
    return empty;
  }
}

@Injectable({ providedIn: 'root' })
export class PlannerStore {
  private readonly data = signal<PlannerData>(load());

  constructor() {
    effect(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data(), null, 2));
      } catch {
        /* storage full or blocked: keep working in memory */
      }
    });
  }

  /** Tasks of a day ("YYYY-MM-DD") or of the Unscheduled box (INBOX). */
  tasks(key: string): readonly Task[] {
    return key === INBOX ? this.data().unscheduled : (this.data().entries[key]?.tasks ?? NO_TASKS);
  }

  themes(key: string): readonly string[] {
    return this.data().entries[key]?.themes ?? NO_THEMES;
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

  removeTask(key: string, index: number): void {
    this.mutate((d) => this.list(d, key).splice(index, 1));
  }

  /** Drag & drop between any two lists (days or the Unscheduled box). */
  move(fromKey: string, fromIndex: number, toKey: string, toIndex: number): void {
    this.mutate((d) => {
      const [task] = this.list(d, fromKey).splice(fromIndex, 1);
      if (task) this.list(d, toKey).splice(toIndex, 0, task);
    });
  }

  setThemes(dayKey: string, themes: readonly string[]): void {
    this.mutate((d) => {
      (d.entries[dayKey] ??= { themes: [], tasks: [] }).themes = [...themes];
    });
  }

  private list(d: PlannerData, key: string): Task[] {
    return key === INBOX ? d.unscheduled : (d.entries[key] ??= { themes: [], tasks: [] }).tasks;
  }

  private mutate(change: (d: PlannerData) => unknown): void {
    const next = structuredClone(this.data());
    change(next);
    next.unscheduled.sort(byTheme); // grouped by category, then by time
    for (const [key, entry] of Object.entries(next.entries)) {
      entry.tasks.sort(byTime); // stable: tasks without a time keep their order, after timed ones
      // Drop empty days, but keep days that carry data from other apps (e.g. a mood)
      const foreign = Object.keys(entry).some((k) => k !== 'themes' && k !== 'tasks');
      if (!foreign && !entry.themes.length && !entry.tasks.length) delete next.entries[key];
    }
    this.data.set(next);
  }
}
