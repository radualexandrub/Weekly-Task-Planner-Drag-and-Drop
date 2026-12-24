/** Task categories. */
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
  /** Stored only when true; a missing value means "not done" */
  done?: boolean;
}

export const WEATHER_CONDITIONS = ['sunny', 'cloudy', 'rainy', 'snowy', 'heat'] as const;
export type WeatherCondition = (typeof WEATHER_CONDITIONS)[number];

export interface DayWeather {
  condition: WeatherCondition;
  temperatureC: number;
  location: string;
}

export interface DayEntry {
  tasks: Task[];
  weather?: DayWeather;
  [key: string]: unknown;
}

/** Shape stored in localStorage (compatible with the Mood Tracker format, 
 * plus unscheduled and reusable lists). */
export interface PlannerData {
  appId: 'weekly-planner';
  version: 1;
  entries: Record<string, DayEntry>;
  unscheduled: Task[];
  /** Reusable templates; dragged out as copies */
  common: Task[];
}

/** Drop-list / dialog key for tasks that have no date yet. Day keys are "YYYY-MM-DD". */
export const INBOX = 'inbox';
/** Special drop-list / dialog key for tasks that are reusable. Day keys are "YYYY-MM-DD". */
export const COMMON = 'common';

/** Stable hue (0-330) per theme, used to tint theme badges. */
export const themeHue = (theme?: string): number => Math.max(THEMES.indexOf(theme ?? ''), 0) * 30;
