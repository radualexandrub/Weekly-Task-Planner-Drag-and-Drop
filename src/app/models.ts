/** Day themes. They are also offered as an optional category for each task. */
export const THEMES: string[] = ['Work', 'Productive', 'Clean', 'Outside', 'Groceries', 'Shopping', 'Cook', 'Bake', 'Exercise', 'Games', 'Movies', 'Social'];

export const TASK_COLORS = ['default', 'yellow', 'green', 'red'] as const;
export type TaskColor = (typeof TASK_COLORS)[number];

export interface Task {
  text: string;
  color: TaskColor;
  /** "HH:mm" - tasks inside a weekday are sorted by it */
  time?: string;
  /** Optional category (one of THEMES), used to group the Unscheduled box */
  theme?: string;
}

export interface DayEntry {
  themes: string[];
  tasks: Task[];
}

/** Shape stored in localStorage (compatible with the Mood Tracker format, plus `unscheduled`). */
export interface PlannerData {
  appId: 'weekly-planner';
  version: 1;
  entries: Record<string, DayEntry>;
  unscheduled: Task[];
}

/** Drop-list / dialog key for tasks that have no date yet. Day keys are "YYYY-MM-DD". */
export const INBOX = 'inbox';
export const MAX_DAY_THEMES = 4;

/** Stable hue (0-330) per theme, used to tint theme badges. */
export const themeHue = (theme?: string): number => Math.max(THEMES.indexOf(theme ?? ''), 0) * 30;
