import { localDate } from "./api";
/** An unfinished today does not break yesterday's active streak. */
export function currentStreak(days: string[], now = new Date()): number {
  const completed = new Set(days);
  const cursor = new Date(now);
  if (!completed.has(localDate(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (completed.has(localDate(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
