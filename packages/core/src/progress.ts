import { addDays, daysBetween } from "./dates.js";

export interface WeightPoint {
  date: string;
  weightKg: number;
}

/** Trailing moving average smooths daily water-weight noise (common with Indian salt/carb-heavy meals). */
export function movingAverage(points: WeightPoint[], window = 7): WeightPoint[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((p) => {
    const from = addDays(p.date, -(window - 1));
    const inWindow = sorted.filter((q) => q.date >= from && q.date <= p.date);
    const avg = inWindow.reduce((s, q) => s + q.weightKg, 0) / inWindow.length;
    return { date: p.date, weightKg: Math.round(avg * 10) / 10 };
  });
}

/** Change between the latest entry and the closest entry at least `days` earlier. */
export function changeOver(points: WeightPoint[], days: number): number | null {
  if (points.length < 2) return null;
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const latest = sorted[sorted.length - 1]!;
  const earlier = [...sorted].reverse().find((p) => daysBetween(p.date, latest.date) >= days);
  if (!earlier) return null;
  return Math.round((latest.weightKg - earlier.weightKg) * 10) / 10;
}

/** Consecutive days (ending today or yesterday) that have an activity record. */
export function currentStreak(activeDates: string[], today: string): number {
  const set = new Set(activeDates);
  let cursor = set.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (set.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return streak;
}
