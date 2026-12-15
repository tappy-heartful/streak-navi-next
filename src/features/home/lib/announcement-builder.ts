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

export interface AnnouncementRecordingInput {
  id: string;
  title: string;
  date?: string;        // "yyyy.MM.dd"
  category?: "audio" | "video" | "other";
  createdAt?: number;   // epoch millis
}

export interface AnnouncementBoardInput {
  id: string;
  title: string;
  sectionId?: string | null; // null / "" = 全体向け、値あり = パート限定（全体LINEでは除外）
  createdAt?: number;        // epoch millis
}

export interface AnnouncementSourceData {
  events: AnnouncementEventInput[];
  votes: AnnouncementVoteInput[];
  calls: AnnouncementCallInput[];
  recordings?: AnnouncementRecordingInput[];
  boards?: AnnouncementBoardInput[];
}

export interface AnnouncementBuildOptions {
  /** 週次全体LINEお知らせに含める新着録音・録画および新着掲示板の対象期間（直近M週間、デフォルト4） */
  recentWeeks?: number;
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
  recentRecordings: AnnouncementRecordingInput[];
  recentBoards: AnnouncementBoardInput[];
  recentWeeks: number;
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
  baseDate: Date = new Date(),
  options: AnnouncementBuildOptions = {}
): AnnouncementSummary {
  const nowMs = baseDate.getTime();
  const recentWeeks =
    typeof options.recentWeeks === "number" && Number.isInteger(options.recentWeeks) && options.recentWeeks >= 1
      ? options.recentWeeks
      : 4;
  const recentCutoffMs = nowMs - recentWeeks * 7 * 24 * 60 * 60 * 1000;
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

  // 直近M週間の新規録音・録画（登録日時 createdAt 基準、新しい順）
  const recentRecordings = (source.recordings || [])
    .filter(r => typeof r.createdAt === "number" && r.createdAt > 0 && r.createdAt >= recentCutoffMs && r.createdAt <= nowMs + 60_000)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  // 直近M週間の新規掲示板（全体向けのみ: パート限定 sectionId 付きは全体LINEへ漏洩させない）
  const recentBoards = (source.boards || [])
    .filter(
      b =>
        !b.sectionId &&
        typeof b.createdAt === "number" &&
        b.createdAt > 0 &&
        b.createdAt >= recentCutoffMs &&
        b.createdAt <= nowMs + 60_000
    )
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  return {
    todayStr,
    activeVotes,
    activeCalls,
    activeSchedules,
    upcomingAttendance,
    nextEvent,
    assignPending,
    recentRecordings,
    recentBoards,
    recentWeeks,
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
 * 週1回の全体LINEお知らせを構築（ホーム画面のお知らせ内容と完全共通化＋直近M週間の新着録音・録画＆全体掲示板）
 */
export function buildWeeklyGroupLineNotification(
  source: AnnouncementSourceData,
  baseUrl: string,
  baseDate: Date = new Date(),
  options: AnnouncementBuildOptions = {}
): WeeklyGroupLineNotification | null {
  const summary = buildAnnouncementSummary(source, baseDate, options);
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");
  const sections: string[] = [];

  if (summary.activeVotes.length > 0) {
    const lines = summary.activeVotes.map(
      v => `・${v.name}\n  ${normalizedBaseUrl}/vote/confirm?voteId=${v.id}`
    );
    sections.push(`🗳️ 曲投票、受付中です！\n${lines.join("\n")}`);
  }

  if (summary.activeCalls.length > 0) {
    const lines = summary.activeCalls.map(
      c => `・${c.title}\n  ${normalizedBaseUrl}/call/confirm?callId=${c.id}`
    );
    sections.push(`📢 候補曲、募集中です！\n${lines.join("\n")}`);
  }

  if (summary.activeSchedules.length > 0) {
    const lines = summary.activeSchedules.map(
      e => `・🗓️ ${e.title}\n  ${normalizedBaseUrl}/event/confirm?eventId=${e.id}`
    );
    sections.push(`🗓️ 日程調整、受付中です！\n${lines.join("\n")}`);
  }

  if (summary.nextEvent) {
    const { headerMessage, itemLabel, path } = summary.nextEvent;
    sections.push(
      `⭐ ${headerMessage}\n${itemLabel}\n▼ 詳細・出欠回答はこちら\n${normalizedBaseUrl}${path}`
    );
  }

  if (summary.assignPending.length > 0) {
    const lines = summary.assignPending.map(
      e => `・🎵${e.date} ${e.title}\n  ${normalizedBaseUrl}/assign/confirm?eventId=${e.id}`
    );
    sections.push(`🎵 譜割り、受付中です！\n${lines.join("\n")}`);
  }

  if (summary.upcomingAttendance.length > 0) {
    const lines = summary.upcomingAttendance.map(e => `・📅${e.date} ${e.title}`);
    sections.push(`📅 今後のイベント予定\n${lines.join("\n")}`);
  }

  if (summary.recentRecordings.length > 0) {
    const lines = summary.recentRecordings.map(r => {
      const datePrefix = r.date ? `${r.date} ` : "";
      return `・${datePrefix}${r.title}\n  ${normalizedBaseUrl}/recording/confirm?recordingId=${r.id}`;
    });
    sections.push(`🎙️ 新着の録音・録画（直近${summary.recentWeeks}週間）\n${lines.join("\n")}`);
  }

  if (summary.recentBoards.length > 0) {
    const lines = summary.recentBoards.map(b => {
      const parts = b.createdAt ? toJstDateParts(new Date(b.createdAt)) : null;
      const datePrefix = parts ? `${parts.month}/${parts.day} ` : "";
      return `・${datePrefix}${b.title}\n  ${normalizedBaseUrl}/board/confirm?boardId=${b.id}`;
    });
    sections.push(`📌 新着の掲示板（直近${summary.recentWeeks}週間）\n${lines.join("\n")}`);
  }

  if (sections.length === 0) {
    return null;
  }

  const message =
    `お疲れ様です！Streak Navi コンシェルジュです🍀\n` +
    `今週のお知らせをお届けします！\n\n` +
    `${sections.join("\n\nーーーーーーーーーーーーーー\n\n")}\n\n` +
    `▼ Streak Navi ホームはこちら\n` +
    `${normalizedBaseUrl}/home`;

  const sourceEventId = summary.nextEvent?.event.id || summary.activeSchedules[0]?.id || "weekly";
  const title = summary.nextEvent
    ? `週次お知らせ（次: ${summary.nextEvent.event.title}）`
    : "週次お知らせ";

  return {
    eventId: sourceEventId,
    title,
    message,
  };
}
