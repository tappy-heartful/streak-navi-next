import { AppSettings, DayOfWeek } from "@/src/lib/firestore/types";

export const MIN_REMIND_DAYS = 0;
export const MAX_REMIND_DAYS = 60;
export const MIN_INTERVAL_DAYS = 1;
export const MAX_INTERVAL_DAYS = 30;
export const MIN_MONTH_DAY = 1;
export const MAX_MONTH_DAY = 28;
export const MIN_RECENT_WEEKS = 1;
export const MAX_RECENT_WEEKS = 52;

export const DEFAULT_WEEKLY_GROUP_NOTICE_ENABLED = true;
export const DEFAULT_WEEKLY_GROUP_NOTICE_DAY: DayOfWeek = 6; // デフォルト: 土曜日
export const DEFAULT_WEEKLY_GROUP_NOTICE_RECENT_WEEKS = 4; // デフォルト: 直近4週間

export const DAY_OF_WEEK_OPTIONS: { value: DayOfWeek; shortLabel: string; fullLabel: string }[] = [
  { value: 0, shortLabel: "日", fullLabel: "日曜日" },
  { value: 1, shortLabel: "月", fullLabel: "月曜日" },
  { value: 2, shortLabel: "火", fullLabel: "火曜日" },
  { value: 3, shortLabel: "水", fullLabel: "水曜日" },
  { value: 4, shortLabel: "木", fullLabel: "木曜日" },
  { value: 5, shortLabel: "金", fullLabel: "金曜日" },
  { value: 6, shortLabel: "土", fullLabel: "土曜日" },
];

export const DEFAULT_ATTENDANCE_REMIND_DAYS: number[] = [7];
export const DEFAULT_ACCEPTANCE_START_REMIND_DAYS: number[] = [0];
export const DEFAULT_ACCEPTANCE_END_REMIND_DAYS: number[] = [0];
export const DEFAULT_TODO_REMIND_DAYS: number[] = [7, 3, 0];

export const DEFAULT_APP_SETTINGS: AppSettings = {
  weeklyGroupNoticeEnabled: DEFAULT_WEEKLY_GROUP_NOTICE_ENABLED,
  weeklyGroupNoticeDayOfWeek: DEFAULT_WEEKLY_GROUP_NOTICE_DAY,
  weeklyGroupNoticeRecentWeeks: DEFAULT_WEEKLY_GROUP_NOTICE_RECENT_WEEKS,
  attendanceRemindDaysBefore: [...DEFAULT_ATTENDANCE_REMIND_DAYS],
  acceptanceStartRemindDaysBefore: [...DEFAULT_ACCEPTANCE_START_REMIND_DAYS],
  acceptanceEndRemindDaysBefore: [...DEFAULT_ACCEPTANCE_END_REMIND_DAYS],
  todoRemindDaysBefore: [...DEFAULT_TODO_REMIND_DAYS],
  todoOverdueRemindIntervalDays: 7,
  travelSubsidyRemindIntervalDays: 7,
  accountingRemindIntervalDays: 7,
  yesterdayEventNoticeDaysAfter: 1,
  seasonSettlementNoticeDay: 1,
  seasonSettlementDeadlineDay: 7,
};

export const PRESET_ATTENDANCE_DAYS: number[] = [14, 7, 3, 1, 0];
export const PRESET_ACCEPTANCE_DAYS: number[] = [3, 1, 0];
export const PRESET_TODO_DAYS: number[] = [14, 7, 3, 1, 0];

export function normalizeDayOfWeek(value: unknown, fallback: DayOfWeek = DEFAULT_WEEKLY_GROUP_NOTICE_DAY): DayOfWeek {
  const num = Number(value);
  if (Number.isInteger(num) && num >= 0 && num <= 6) {
    return num as DayOfWeek;
  }
  return fallback;
}

export function getDayOfWeekLabel(day: DayOfWeek): string {
  return DAY_OF_WEEK_OPTIONS.find(opt => opt.value === day)?.fullLabel ?? "土曜日";
}

/**
 * 開催日/期限日/受付日前の通知日数配列を正規化する（0〜60の整数、重複除去、降順ソート）
 */
export function normalizeDaysArray(value: unknown, fallback: number[]): number[] {
  if (!Array.isArray(value)) {
    if (
      typeof value === "number" &&
      Number.isInteger(value) &&
      value >= MIN_REMIND_DAYS &&
      value <= MAX_REMIND_DAYS
    ) {
      return [value];
    }
    return [...fallback];
  }

  const unique = Array.from(
    new Set(
      value
        .map(v => Number(v))
        .filter(n => Number.isInteger(n) && n >= MIN_REMIND_DAYS && n <= MAX_REMIND_DAYS)
    )
  ).sort((a, b) => b - a);

  return unique.length > 0 ? unique : [...fallback];
}

export function normalizeAttendanceRemindDays(value: unknown): number[] {
  return normalizeDaysArray(value, DEFAULT_ATTENDANCE_REMIND_DAYS);
}

export function normalizeIntInRange(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const num = Number(value);
  if (Number.isInteger(num) && num >= min && num <= max) {
    return num;
  }
  return fallback;
}

/**
 * Firestore から取得した任意のオブジェクトを完全な AppSettings へ正規化する
 */
export function normalizeAppSettings(raw: Record<string, unknown> | undefined | null): AppSettings {
  const data = raw || {};
  const legacyDay = data.weeklyLineDayOfWeek;
  const resolvedDay =
    data.weeklyGroupNoticeDayOfWeek !== undefined ? data.weeklyGroupNoticeDayOfWeek : legacyDay;

  return {
    weeklyGroupNoticeEnabled:
      typeof data.weeklyGroupNoticeEnabled === "boolean"
        ? data.weeklyGroupNoticeEnabled
        : DEFAULT_APP_SETTINGS.weeklyGroupNoticeEnabled,
    weeklyGroupNoticeDayOfWeek: normalizeDayOfWeek(
      resolvedDay,
      DEFAULT_APP_SETTINGS.weeklyGroupNoticeDayOfWeek
    ),
    weeklyGroupNoticeRecentWeeks: normalizeIntInRange(
      data.weeklyGroupNoticeRecentWeeks,
      MIN_RECENT_WEEKS,
      MAX_RECENT_WEEKS,
      DEFAULT_APP_SETTINGS.weeklyGroupNoticeRecentWeeks
    ),
    attendanceRemindDaysBefore: normalizeDaysArray(
      data.attendanceRemindDaysBefore,
      DEFAULT_APP_SETTINGS.attendanceRemindDaysBefore
    ),
    acceptanceStartRemindDaysBefore: normalizeDaysArray(
      data.acceptanceStartRemindDaysBefore,
      DEFAULT_APP_SETTINGS.acceptanceStartRemindDaysBefore
    ),
    acceptanceEndRemindDaysBefore: normalizeDaysArray(
      data.acceptanceEndRemindDaysBefore,
      DEFAULT_APP_SETTINGS.acceptanceEndRemindDaysBefore
    ),
    todoRemindDaysBefore: normalizeDaysArray(
      data.todoRemindDaysBefore,
      DEFAULT_APP_SETTINGS.todoRemindDaysBefore
    ),
    todoOverdueRemindIntervalDays: normalizeIntInRange(
      data.todoOverdueRemindIntervalDays,
      MIN_INTERVAL_DAYS,
      MAX_INTERVAL_DAYS,
      DEFAULT_APP_SETTINGS.todoOverdueRemindIntervalDays
    ),
    travelSubsidyRemindIntervalDays: normalizeIntInRange(
      data.travelSubsidyRemindIntervalDays,
      MIN_INTERVAL_DAYS,
      MAX_INTERVAL_DAYS,
      DEFAULT_APP_SETTINGS.travelSubsidyRemindIntervalDays
    ),
    accountingRemindIntervalDays: normalizeIntInRange(
      data.accountingRemindIntervalDays,
      MIN_INTERVAL_DAYS,
      MAX_INTERVAL_DAYS,
      DEFAULT_APP_SETTINGS.accountingRemindIntervalDays
    ),
    yesterdayEventNoticeDaysAfter: normalizeIntInRange(
      data.yesterdayEventNoticeDaysAfter,
      MIN_INTERVAL_DAYS,
      MAX_INTERVAL_DAYS,
      DEFAULT_APP_SETTINGS.yesterdayEventNoticeDaysAfter
    ),
    seasonSettlementNoticeDay: normalizeIntInRange(
      data.seasonSettlementNoticeDay,
      MIN_MONTH_DAY,
      MAX_MONTH_DAY,
      DEFAULT_APP_SETTINGS.seasonSettlementNoticeDay
    ),
    seasonSettlementDeadlineDay: normalizeIntInRange(
      data.seasonSettlementDeadlineDay,
      MIN_MONTH_DAY,
      MAX_MONTH_DAY,
      DEFAULT_APP_SETTINGS.seasonSettlementDeadlineDay
    ),
    updatedAt:
      typeof data.updatedAt === "number"
        ? data.updatedAt
        : typeof (data.updatedAt as { toMillis?: () => number } | undefined)?.toMillis === "function"
        ? (data.updatedAt as { toMillis: () => number }).toMillis()
        : undefined,
    updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : undefined,
  };
}

export function formatRemindDayLabel(days: number): string {
  return days === 0 ? "当日（0日前）" : `${days}日前`;
}
