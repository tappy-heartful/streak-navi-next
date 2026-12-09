import { Announcement } from "@/src/lib/firestore/types";

export interface AnnouncementEventInput {
  id: string;
  title: string;
  date?: string;
  attendanceType?: "schedule" | "attendance";
  acceptStartDate?: string;
  acceptEndDate?: string;
  allowAssign?: boolean;
}

export interface AnnouncementVoteInput {
  id: string;
  name: string;
  acceptStartDate?: string;
  acceptEndDate?: string;
}

export interface AnnouncementCallInput {
  id: string;
  title: string;
  acceptStartDate?: string;
  acceptEndDate?: string;
}

export interface AnnouncementSourceData {
  events: AnnouncementEventInput[];
  votes: AnnouncementVoteInput[];
  calls: AnnouncementCallInput[];
}

export interface NextEventAnnouncement {
  event: AnnouncementEventInput;
  diffDays: number;
  headerMessage: string;
  itemLabel: string;
  path: string;
}

export interface AnnouncementSummary {
  todayStr: string;
  activeVotes: AnnouncementVoteInput[];
  activeCalls: AnnouncementCallInput[];
  activeSchedules: AnnouncementEventInput[];
  upcomingAttendance: AnnouncementEventInput[];
  nextEvent: NextEventAnnouncement | null;
  assignPending: AnnouncementEventInput[];
}

export interface WeeklyGroupLineNotification {
  eventId: string;
  title: string;
  message: string;
}

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

function toJstDateParts(baseDate: Date): { year: number; month: string; day: string; dotStr: string; hyphenStr: string } {
  const jst = new Date(baseDate.getTime() + JST_OFFSET_MS);
  const year = jst.getUTCFullYear();
  const month = String(jst.getUTCMonth() + 1).padStart(2, "0");
  const day = String(jst.getUTCDate()).padStart(2, "0");
  return {
    year,
    month,
    day,
    dotStr: `${year}.${month}.${day}`,
    hyphenStr: `${year}-${month}-${day}`,
  };
}

function isInTermAt(startDateStr: string | undefined, endDateStr: string | undefined, nowMs: number): boolean {
  const parseJST = (dateStr: string, timeStr: string): number => {
    const normalized = dateStr.replace(/[\.\/]/g, "-").trim();
    const t = new Date(`${normalized}T${timeStr}+09:00`).getTime();
    return Number.isNaN(t) ? 0 : t;
  };
  const start = startDateStr ? parseJST(startDateStr, "00:00:00") : 0;
  const end = endDateStr ? parseJST(endDateStr, "23:59:59") : Infinity;
  return nowMs >= start && nowMs <= end;
}

/**
 * ホーム画面のお知らせ と 週次全体LINEお知らせ で完全共有する集計・文言生成ロジック
 */
export function buildAnnouncementSummary(
  source: AnnouncementSourceData,
  baseDate: Date = new Date()
): AnnouncementSummary {
  const nowMs = baseDate.getTime();
  const { dotStr: todayStr, hyphenStr: todayHyphenStr } = toJstDateParts(baseDate);
  const todayMidnight = new Date(`${todayHyphenStr}T00:00:00+09:00`).getTime();

  const activeVotes = source.votes.filter(v => isInTermAt(v.acceptStartDate, v.acceptEndDate, nowMs));
  const activeCalls = source.calls.filter(c => isInTermAt(c.acceptStartDate, c.acceptEndDate, nowMs));

  const activeSchedules = source.events.filter(
    e => e.attendanceType === "schedule" && isInTermAt(e.acceptStartDate, e.acceptEndDate, nowMs)
  );

  // 出欠確認イベントは受付期間を廃止し、過去日（date < todayStr）でなければ常に受付中
  const upcomingAttendance = source.events
    .filter(e => (e.attendanceType || "attendance") === "attendance" && Boolean(e.date) && (e.date as string) >= todayStr)
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""));

  const target = upcomingAttendance[0];
  let nextEvent: NextEventAnnouncement | null = null;
  if (target && target.date) {
    const eventHyphenStr = target.date.replace(/\./g, "-");
    const eventMidnight = new Date(`${eventHyphenStr}T00:00:00+09:00`).getTime();
    const diffDays = Number.isNaN(eventMidnight) ? 0 : Math.round((eventMidnight - todayMidnight) / 86400000);
    const headerMessage =
      diffDays === 0
        ? "今日はイベント当日です！\n出欠確認、受付中です！"
        : `イベントまであと${diffDays}日です！\n出欠確認、受付中です！`;

    nextEvent = {
      event: target,
      diffDays,
      headerMessage,
      itemLabel: `📅${target.date} ${target.title}`,
      path: `/event/confirm?eventId=${target.id}`,
    };
  }

  const assignPending = upcomingAttendance.filter(e => Boolean(e.allowAssign));

  return {
    todayStr,
    activeVotes,
    activeCalls,
    activeSchedules,
    upcomingAttendance,
    nextEvent,
    assignPending,
  };
}

/**
 * ホーム画面表示用の Announcement 配列を構築
 */
export function buildHomeAnnouncements(
  source: AnnouncementSourceData,
  baseDate: Date = new Date()
): Announcement[] {
  const summary = buildAnnouncementSummary(source, baseDate);
  const items: Announcement[] = [];

  if (summary.activeVotes.length > 0) {
    items.push({ type: "pending", message: "曲投票、受付中です！" });
    summary.activeVotes.forEach(v => {
      items.push({ type: "item", label: v.name, link: `/vote/confirm?voteId=${v.id}` });
    });
  }

  if (summary.activeCalls.length > 0) {
    items.push({ type: "pending", message: "候補曲、募集中です！" });
    summary.activeCalls.forEach(c => {
      items.push({ type: "item", label: c.title, link: `/call/confirm?callId=${c.id}` });
    });
  }

  if (summary.activeSchedules.length > 0) {
    items.push({ type: "pending", message: "日程調整、受付中です！" });
    summary.activeSchedules.forEach(e => {
      items.push({ type: "item", label: `🗓️ ${e.title}`, link: `/event/confirm?eventId=${e.id}` });
    });
  }

  if (summary.nextEvent) {
    items.push(
      { type: "pending", message: summary.nextEvent.headerMessage },
      { type: "item", label: summary.nextEvent.itemLabel, link: summary.nextEvent.path }
    );
  }

  if (summary.assignPending.length > 0) {
    items.push({ type: "pending", message: "譜割り、受付中です！" });
    summary.assignPending.forEach(e => {
      items.push({ type: "item", label: `🎵${e.date} ${e.title}`, link: `/assign/confirm?eventId=${e.id}` });
    });
  }

  if (summary.upcomingAttendance.length > 0) {
    items.push({ type: "pending", message: "今後のイベント予定" });
    summary.upcomingAttendance.forEach(e => {
      items.push({ type: "item", label: `📅${e.date} ${e.title}`, link: `/event/confirm?eventId=${e.id}` });
    });
  }

  return items.length > 0 ? items : [{ type: "empty", message: "お知らせはありません🍀" }];
}

/**
 * 週1回の全体LINEお知らせ（次のイベント）を構築
 * ホーム画面のお知らせと同じ buildAnnouncementSummary を参照して差異を排除する
 */
export function buildWeeklyGroupLineNotification(
  source: AnnouncementSourceData,
  baseUrl: string,
  baseDate: Date = new Date()
): WeeklyGroupLineNotification | null {
  const summary = buildAnnouncementSummary(source, baseDate);
  if (!summary.nextEvent) return null;

  const { event, headerMessage, itemLabel, path } = summary.nextEvent;
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");
  const message =
    `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
    `${headerMessage}\n\n` +
    `${itemLabel}\n` +
    `▼ 詳細・出欠回答はこちら\n` +
    `${normalizedBaseUrl}${path}`;

  return {
    eventId: event.id,
    title: `${event.title} 週次案内`,
    message,
  };
}
