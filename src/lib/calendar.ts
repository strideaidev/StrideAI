// The one working-day calendar: a team's working weekdays (from its settings, Monday to Friday when unknown) and its days
// off. Dates are UTC calendar days as YYYY-MM-DD, which is how Azure DevOps stores sprint dates and days off.

const DAY_MS = 24 * 3600 * 1000;
/** Monday to Friday, for teams whose settings can't be read. */
export const WEEKDAYS: readonly number[] = [1, 2, 3, 4, 5];

export interface DayRange {
  start?: string;
  end?: string;
}

/** The day `days` days after `date` (before it when negative). */
export function addDays(date: string, days: number): string {
  const value = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** Whether a day is one of the working weekdays and not a day off. */
export function isWorkingDay(
  date: string,
  weekdays: readonly number[] = WEEKDAYS,
  daysOff?: ReadonlySet<string> | readonly string[],
): boolean {
  const day = date.slice(0, 10);
  const off = !!daysOff && ("has" in daysOff ? daysOff.has(day) : daysOff.includes(day));
  return !off && weekdays.includes(new Date(`${day}T00:00:00Z`).getUTCDay());
}

export const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Working days of a team from start to end inclusive, as YYYY-MM-DD (UTC calendar days, as Azure DevOps stores them). */
export function workingDaysBetween(
  start: string | undefined,
  end: string | undefined,
  workingDays: readonly number[] = WEEKDAYS,
): string[] {
  if (!start || !end) return [];
  const days: string[] = [];
  const allowed = new Set(workingDays.length ? workingDays : WEEKDAYS);
  const day = new Date(`${start.slice(0, 10)}T00:00:00Z`);
  const last = new Date(`${end.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || Number.isNaN(last.getTime())) return [];
  for (let guard = 0; day <= last && guard < 800; guard++) {
    if (allowed.has(day.getUTCDay())) days.push(day.toISOString().slice(0, 10));
    day.setTime(day.getTime() + DAY_MS);
  }
  return days;
}

/** Every calendar day covered by the ranges, as YYYY-MM-DD. */
export function daysIn(ranges: DayRange[] | undefined): Set<string> {
  return new Set((ranges || []).flatMap((range) => workingDaysBetween(range.start, range.end, [0, 1, 2, 3, 4, 5, 6])));
}

/** Weekday numbers from the team settings' names, such as ["monday", "tuesday"]; Monday to Friday when unknown. */
export function weekdayNumbers(names: unknown): number[] {
  const numbers = (Array.isArray(names) ? names : [])
    .map((name) => (typeof name === "number" ? name : DAY_NAMES.indexOf(String(name).toLowerCase())))
    .filter((value) => Number.isInteger(value) && value >= 0 && value <= 6);
  return numbers.length ? [...new Set(numbers)] : [...WEEKDAYS];
}
