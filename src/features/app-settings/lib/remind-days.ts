export const DEFAULT_ATTENDANCE_REMIND_DAYS: number[] = [7];

export const MIN_REMIND_DAYS = 0;
export const MAX_REMIND_DAYS = 60;

export const PRESET_REMIND_DAYS: number[] = [14, 7, 3, 1, 0];

/**
 * 開催日前の通知日数配列を正規化する（0〜60の整数、重複除去、降順ソート）
 */
export function normalizeAttendanceRemindDays(value: unknown): number[] {
  if (!Array.isArray(value)) {
    if (typeof value === "number" && Number.isInteger(value) && value >= MIN_REMIND_DAYS && value <= MAX_REMIND_DAYS) {
      return [value];
    }
    return [...DEFAULT_ATTENDANCE_REMIND_DAYS];
  }

  const unique = Array.from(
    new Set(
      value
        .map(v => Number(v))
        .filter(n => Number.isInteger(n) && n >= MIN_REMIND_DAYS && n <= MAX_REMIND_DAYS)
    )
  ).sort((a, b) => b - a);

  return unique.length > 0 ? unique : [...DEFAULT_ATTENDANCE_REMIND_DAYS];
}

export function formatRemindDayLabel(days: number): string {
  return days === 0 ? "当日（0日前）" : `${days}日前`;
}
