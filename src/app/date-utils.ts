const pad = (n: number) => String(n).padStart(2, '0');

/** Local date -> "YYYY-MM-DD" (never use toISOString here: it shifts the day in UTC). */
export const toKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const isKey = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Returns whether a YYYY-MM-DD key represents a real calendar date. */
export const isRealDate = (key: string): boolean => {
  if (!isKey(key)) return false;
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year
    && date.getMonth() === month - 1
    && date.getDate() === day;
};

export const parseKey = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Weeks start on Monday. */
export const startOfWeek = (d: Date): Date => addDays(d, -((d.getDay() + 6) % 7));

/** ISO-8601 week number (week 1 contains the first Thursday of the year). */
export function isoWeek(d: Date): number {
  const thursday = addDays(startOfWeek(d), 3);
  const week1Monday = startOfWeek(new Date(thursday.getFullYear(), 0, 4));
  return 1 + Math.floor((thursday.getTime() - week1Monday.getTime()) / (7 * 86_400_000));
}
