import { AppSettings } from "@/src/lib/firestore/types";

export type NotificationScheduleStatus = "past" | "today" | "upcoming";

export interface ScheduledNotificationItem {
  id: string;
  date: string; // "yyyy.MM.dd"
  weekday: string; // "日".."土"
  channel: "group" | "individual";
  label: string;
  targetAudience: string;
  timingNote: string;
  status: NotificationScheduleStatus;
}

const WEEKDAYS_JA = ["日", "月", "火", "水", "木", "金", "土"] as const;

export function offsetDotDate(dateStr: string, offsetDays: number): string | null {
  const parts = dateStr.split(".").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + offsetDays));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}.${m}.${day}`;
}

export function getDotDateWeekday(dateStr: string): string {
  const parts = dateStr.split(".").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return "";
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return WEEKDAYS_JA[d.getUTCDay()] || "";
}

function getScheduleStatus(dateStr: string, todayStr: string): NotificationScheduleStatus {
  if (dateStr < todayStr) return "past";
  if (dateStr === todayStr) return "today";
  return "upcoming";
}

/**
 * 日程調整・曲投票・曲募集の受付開始／終了リマインド予定日一覧を構築する
 * Cron本体(getAcceptanceReminderMatch)と一致させ、同日重複時は受付終了リマインドを優先する
 */
export function buildAcceptanceNotificationSchedule(
  params: {
    acceptStartDate?: string;
    acceptEndDate?: string;
  },
  appSettings: AppSettings,
  todayStr: string
): ScheduledNotificationItem[] {
  const endDateSet = new Set<string>();
  const items: ScheduledNotificationItem[] = [];

  if (params.acceptEndDate) {
    const endDays = [...appSettings.acceptanceEndRemindDaysBefore].sort((a, b) => b - a);
    endDays.forEach(daysBefore => {
      const targetDate = offsetDotDate(params.acceptEndDate!, -daysBefore);
      if (!targetDate) return;
      endDateSet.add(targetDate);
      items.push({
        id: `end_${daysBefore}_${targetDate}`,
        date: targetDate,
        weekday: getDotDateWeekday(targetDate),
        channel: "individual",
        label: "受付終了リマインド",
        targetAudience: "未回答者のみ",
        timingNote: daysBefore === 0 ? "締切当日" : `締切${daysBefore}日前`,
        status: getScheduleStatus(targetDate, todayStr),
      });
    });
  }

  if (params.acceptStartDate) {
    const startDays = [...appSettings.acceptanceStartRemindDaysBefore].sort((a, b) => b - a);
    startDays.forEach(daysBefore => {
      const targetDate = offsetDotDate(params.acceptStartDate!, -daysBefore);
      if (!targetDate || endDateSet.has(targetDate)) return;
      items.push({
        id: `start_${daysBefore}_${targetDate}`,
        date: targetDate,
        weekday: getDotDateWeekday(targetDate),
        channel: "individual",
        label: "受付開始案内",
        targetAudience: "未回答者のみ",
        timingNote: daysBefore === 0 ? "開始当日" : `開始${daysBefore}日前`,
        status: getScheduleStatus(targetDate, todayStr),
      });
    });
  }

  return items.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * イベント（出欠確認 / 日程調整）の通知予定日一覧を構築する
 */
export function buildEventNotificationSchedule(
  event: {
    attendanceType: "schedule" | "attendance";
    date?: string;
    acceptStartDate?: string;
    acceptEndDate?: string;
    isAcceptingResponses?: boolean;
  },
  appSettings: AppSettings,
  todayStr: string
): ScheduledNotificationItem[] {
  if (event.attendanceType === "schedule") {
    return buildAcceptanceNotificationSchedule(
      {
        acceptStartDate: event.acceptStartDate,
        acceptEndDate: event.acceptEndDate,
      },
      appSettings,
      todayStr
    );
  }

  if (!event.date) return [];

  const items: ScheduledNotificationItem[] = [];

  // 1. イベント出欠確認（カード回答・未回答者のみ）
  if (event.isAcceptingResponses !== false) {
    const attendanceDays = [...appSettings.attendanceRemindDaysBefore].sort((a, b) => b - a);
    attendanceDays.forEach(daysBefore => {
      const targetDate = offsetDotDate(event.date!, -daysBefore);
      if (!targetDate) return;
      items.push({
        id: `att_${daysBefore}_${targetDate}`,
        date: targetDate,
        weekday: getDotDateWeekday(targetDate),
        channel: "individual",
        label: "出欠確認（カード回答）",
        targetAudience: "未回答者のみ",
        timingNote: daysBefore === 0 ? "開催当日" : `開催${daysBefore}日前`,
        status: getScheduleStatus(targetDate, todayStr),
      });
    });
  }

  // 2. イベント後の経費・旅費補助案内（全体LINE）
  const afterNoticeDate = offsetDotDate(event.date, appSettings.yesterdayEventNoticeDaysAfter);
  if (afterNoticeDate) {
    items.push({
      id: `after_${afterNoticeDate}`,
      date: afterNoticeDate,
      weekday: getDotDateWeekday(afterNoticeDate),
      channel: "group",
      label: "経費・旅費補助案内",
      targetAudience: "全体グループ",
      timingNote:
        appSettings.yesterdayEventNoticeDaysAfter === 0
          ? "開催当日"
          : appSettings.yesterdayEventNoticeDaysAfter === 1
          ? "開催翌日（1日後）"
          : `開催${appSettings.yesterdayEventNoticeDaysAfter}日後`,
      status: getScheduleStatus(afterNoticeDate, todayStr),
    });
  }

  // 3. 旅費補助 未提出リマインド（個人LINE・初回＋繰り返し間隔）
  if (appSettings.travelSubsidyRemindIntervalDays > 0) {
    const travelFirstDate = offsetDotDate(event.date, appSettings.travelSubsidyRemindIntervalDays);
    if (travelFirstDate) {
      items.push({
        id: `travel_${travelFirstDate}`,
        date: travelFirstDate,
        weekday: getDotDateWeekday(travelFirstDate),
        channel: "individual",
        label: "旅費補助 未提出リマインド",
        targetAudience: "未申請の出席者",
        timingNote: `初回（以降${appSettings.travelSubsidyRemindIntervalDays}日ごと）`,
        status: getScheduleStatus(travelFirstDate, todayStr),
      });
    }
  }

  return items.sort((a, b) => a.date.localeCompare(b.date));
}
