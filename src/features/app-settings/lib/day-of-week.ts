import { DayOfWeek } from "@/src/lib/firestore/types";

export const DEFAULT_WEEKLY_LINE_DAY_OF_WEEK: DayOfWeek = 0; // デフォルト: 日曜日

export const DAY_OF_WEEK_OPTIONS: { value: DayOfWeek; shortLabel: string; fullLabel: string }[] = [
  { value: 0, shortLabel: "日", fullLabel: "日曜日" },
  { value: 1, shortLabel: "月", fullLabel: "月曜日" },
  { value: 2, shortLabel: "火", fullLabel: "火曜日" },
  { value: 3, shortLabel: "水", fullLabel: "水曜日" },
  { value: 4, shortLabel: "木", fullLabel: "木曜日" },
  { value: 5, shortLabel: "金", fullLabel: "金曜日" },
  { value: 6, shortLabel: "土", fullLabel: "土曜日" },
];

export function normalizeDayOfWeek(value: unknown): DayOfWeek {
  const num = Number(value);
  if (Number.isInteger(num) && num >= 0 && num <= 6) {
    return num as DayOfWeek;
  }
  return DEFAULT_WEEKLY_LINE_DAY_OF_WEEK;
}

export function getDayOfWeekLabel(day: DayOfWeek): string {
  return DAY_OF_WEEK_OPTIONS.find(opt => opt.value === day)?.fullLabel ?? "日曜日";
}
