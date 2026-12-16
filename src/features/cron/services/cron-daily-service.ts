import "server-only";
import { adminDb } from "@/src/lib/firebase-admin";
import { sendLinePushMessage, sendLineGroupMessage } from "@/src/lib/line";
import { calculateBalanceAccounting, getSeasonPeriod } from "@/src/features/accounting/lib/accounting-calculator";
import { getJSTDate, format } from "@/src/lib/functions";
import { AccountingSeason, AccountingSeasonKey, AppSettings, User } from "@/src/lib/firestore/types";
import { getAppSettingsServer } from "@/src/features/app-settings/api/app-settings-server-actions";
import { formatRemindDayLabel, getDayOfWeekLabel } from "@/src/features/app-settings/lib/remind-days";
import { buildWeeklyGroupLineNotification } from "@/src/features/home/lib/announcement-builder";
import {
  AttendanceCardStatusOption,
  buildAttendanceFlexMessage,
} from "@/src/features/cron/lib/line-attendance-card";
import {
  AcceptanceReminderKind,
  buildAcceptanceReminderMessage,
  buildAcceptanceTargetUrl,
  findUnansweredUserIds,
  getAcceptanceReminderMatch,
} from "@/src/features/cron/lib/reminder-builder";
import {
  ATTENDING_STATUS_ID,
  extractAttendingUserIds,
  isSubmittedTravelSubsidyExpense,
  shouldRemindEventTravelSubsidy,
  TRAVEL_CATEGORY_ID,
  TRAVEL_ITEM_ID,
  TRAVEL_TYPE_ID,
} from "@/src/features/cron/lib/travel-subsidy-reminder";

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL || "https://streak-navi.vercel.app";

// スタジオ代 定数ID（旅費補助IDは travel-subsidy-reminder.ts と共通利用）
const STUDIO_TYPE_ID = "fiUBTSW4SEGBfQlcisGh";
const STUDIO_CATEGORY_ID = "YgrT3vCEkoYC88ZDFeWo";
const STUDIO_ITEM_ID = "CvkhOp2UV0chRO4dlbL8";

/**
 * yyyy.MM.dd 文字列に指定日数を加減算して yyyy.MM.dd 文字列を返す
 */
export function offsetDateString(dateStr: string, offsetDays: number): string {
  const [y, m, d] = dateStr.split(".").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + offsetDays));
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}.${month}.${day}`;
}

/**
 * 2つの yyyy.MM.dd 文字列の経過日数 (dateStrA - dateStrB) を計算する
 */
export function diffDaysBetween(dateStrA: string, dateStrB: string): number {
  const [y1, m1, d1] = dateStrA.split(".").map(Number);
  const [y2, m2, d2] = dateStrB.split(".").map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t1 - t2) / (1000 * 60 * 60 * 24));
}

export interface DailyCronResult {
  success: boolean;
  timestamp: string;
  isForce: boolean;
  weeklyGroupNoticeSent: boolean;
  seasonNoticeSent: boolean;
  yesterdayEventNoticeCount: number;
  attendanceCardRemindCount: number;
  acceptanceRemindCount: number;
  todoNoticeCount: number;
  travelSubsidyNoticeCount: number;
  accountingRemindCount: number;
  logs: string[];
}

/**
 * 日次定期通知タスク一括実行（朝/昼）
 */
export async function runDailyCronTasks(isForce = false): Promise<DailyCronResult> {
  const now = new Date();
  const nowJst = getJSTDate(now);
  const todayStr = format(now, "yyyy.MM.dd");
  const logs: string[] = [];
  const log = (msg: string) => {
    console.log(`[DailyCron] ${msg}`);
    logs.push(msg);
  };

  const appSettings = await getAppSettingsServer();
  log(`日次定期通知処理を開始します (基準日: ${todayStr}, isForce: ${isForce})`);

  if (!process.env.LINE_GROUP_ID || !process.env.LINE_GROUP_ACCESS_TOKEN) {
    log("⚠️ 警告: LINE_GROUP_ID または LINE_GROUP_ACCESS_TOKEN が未設定です。全体グループ宛て通知は送信されません。");
  }

  let weeklyGroupNoticeSent = false;
  let seasonNoticeSent = false;
  let yesterdayEventNoticeCount = 0;
  let attendanceCardRemindCount = 0;
  let acceptanceRemindCount = 0;
  let todoNoticeCount = 0;
  let travelSubsidyNoticeCount = 0;
  let accountingRemindCount = 0;

  // 0. 週次 全体LINEお知らせ（ホーム画面共通 / アプリ設定のON・OFF＆曜日に連動）
  try {
    log("--- 0. 週次 全体LINEお知らせ処理開始 ---");
    weeklyGroupNoticeSent = await execWeeklyGroupAnnouncement(now, nowJst, appSettings, isForce, log);
  } catch (err: any) {
    log(`❌ execWeeklyGroupAnnouncement エラー: ${err.message}`);
  }

  // 1. 会計シーズン終了後の全体清算案内 (全体LINE)
  try {
    log("--- 1. 会計シーズン清算案内処理開始 ---");
    seasonNoticeSent = await execSeasonSettlementNotice(nowJst, appSettings, isForce, log);
  } catch (err: any) {
    log(`❌ execSeasonSettlementNotice エラー: ${err.message}`);
  }

  // 2. イベント後の経費申請・旅費補助案内 (全体LINE)
  try {
    log("--- 2. イベント後の経費・旅費補助案内処理開始 ---");
    yesterdayEventNoticeCount = await execYesterdayEventNotice(todayStr, appSettings, isForce, log);
  } catch (err: any) {
    log(`❌ execYesterdayEventNotice エラー: ${err.message}`);
  }

  // 3. イベント出欠確認リマインド (個別LINE・カード回答・未回答者のみ)
  try {
    log("--- 3. イベント出欠確認（カード回答）リマインド処理開始 ---");
    attendanceCardRemindCount = await execAttendanceCardRemindNotification(todayStr, appSettings, isForce, log);
  } catch (err: any) {
    log(`❌ execAttendanceCardRemindNotification エラー: ${err.message}`);
  }

  // 4. 日程調整・曲募集・曲投票の受付開始・終了リマインド (個別LINE・未回答者のみ)
  try {
    log("--- 4. 日程調整・曲募集・曲投票 受付開始/終了リマインド処理開始 ---");
    acceptanceRemindCount = await execAcceptanceStartEndRemindNotification(todayStr, appSettings, isForce, log);
  } catch (err: any) {
    log(`❌ execAcceptanceStartEndRemindNotification エラー: ${err.message}`);
  }

  // 5. TODO期限前・超過リマインド (個別LINE)
  try {
    log("--- 5. TODO期限リマインド処理開始 ---");
    todoNoticeCount = await execTodoDeadlineNotification(todayStr, appSettings, isForce, log);
  } catch (err: any) {
    log(`❌ execTodoDeadlineNotification エラー: ${err.message}`);
  }

  // 6. 旅費補助未提出リマインド (個別LINE)
  try {
    log("--- 6. 旅費補助未提出リマインド処理開始 ---");
    travelSubsidyNoticeCount = await execPendingTravelSubsidyNotification(todayStr, appSettings, isForce, log);
  } catch (err: any) {
    log(`❌ execPendingTravelSubsidyNotification エラー: ${err.message}`);
  }

  // 7. 会計精算未入金・受取証跡リマインド (個別LINE) ★共通計算ロジック使用
  try {
    log("--- 7. 会計精算リマインド処理開始 ---");
    accountingRemindCount = await execAccountingRemindNotification(todayStr, appSettings, isForce, log);
  } catch (err: any) {
    log(`❌ execAccountingRemindNotification エラー: ${err.message}`);
  }

  log("日次定期通知処理が正常に完了しました。");

  return {
    success: true,
    timestamp: new Date().toISOString(),
    isForce,
    weeklyGroupNoticeSent,
    seasonNoticeSent,
    yesterdayEventNoticeCount,
    attendanceCardRemindCount,
    acceptanceRemindCount,
    todoNoticeCount,
    travelSubsidyNoticeCount,
    accountingRemindCount,
    logs,
  };
}

/**
 * 0. 週次 全体LINEお知らせ（ホーム画面のお知らせと共通処理・アプリ設定のON/OFFおよび曜日連動）
 */
async function execWeeklyGroupAnnouncement(
  now: Date,
  nowJst: Date,
  appSettings: AppSettings,
  isForce: boolean,
  log: (m: string) => void
): Promise<boolean> {
  if (!isForce && !appSettings.weeklyGroupNoticeEnabled) {
    log("[週次全体案内] アプリ設定で送信OFFになっているためスキップします。");
    return false;
  }

  const targetDay = appSettings.weeklyGroupNoticeDayOfWeek;
  const todayDay = nowJst.getUTCDay();
  if (!isForce && todayDay !== targetDay) {
    log(
      `[週次全体案内] 本日は${getDayOfWeekLabel(todayDay as 0 | 1 | 2 | 3 | 4 | 5 | 6)}のためスキップします（設定曜日: ${getDayOfWeekLabel(targetDay)}）。`
    );
    return false;
  }

  const [eventsSnap, votesSnap, callsSnap, recordingsSnap, boardsSnap] = await Promise.all([
    adminDb.collection("events").get(),
    adminDb.collection("votes").get(),
    adminDb.collection("calls").get(),
    adminDb.collection("recordings").get(),
    adminDb.collection("boards").get(),
  ]);

  const toMillis = (val: unknown): number => {
    if (!val) return 0;
    if (typeof val === "number") return val;
    if (typeof val === "object" && val !== null && "toMillis" in val && typeof (val as { toMillis: () => number }).toMillis === "function") {
      return (val as { toMillis: () => number }).toMillis();
    }
    return 0;
  };

  const notification = buildWeeklyGroupLineNotification(
    {
      events: eventsSnap.docs.map(doc => {
        const d = doc.data();
        return {
          id: doc.id,
          title: d.title || "",
          date: d.date || "",
          attendanceType: d.attendanceType === "schedule" ? "schedule" : "attendance",
          acceptStartDate: d.acceptStartDate || "",
          acceptEndDate: d.acceptEndDate || "",
          allowAssign: Boolean(d.allowAssign),
        };
      }),
      votes: votesSnap.docs.map(doc => {
        const d = doc.data();
        return {
          id: doc.id,
          name: d.name || "",
          acceptStartDate: d.acceptStartDate || "",
          acceptEndDate: d.acceptEndDate || "",
        };
      }),
      calls: callsSnap.docs.map(doc => {
        const d = doc.data();
        return {
          id: doc.id,
          title: d.title || "",
          acceptStartDate: d.acceptStartDate || "",
          acceptEndDate: d.acceptEndDate || "",
        };
      }),
      recordings: recordingsSnap.docs.map(doc => {
        const d = doc.data();
        const category = d.category === "audio" || d.category === "video" ? d.category : "other";
        return {
          id: doc.id,
          title: d.title || "",
          date: d.date || "",
          category,
          createdAt: toMillis(d.createdAt),
        };
      }),
      boards: boardsSnap.docs.map(doc => {
        const d = doc.data();
        return {
          id: doc.id,
          title: d.title || "",
          sectionId: typeof d.sectionId === "string" && d.sectionId.trim() ? d.sectionId.trim() : null,
          createdAt: toMillis(d.createdAt),
        };
      }),
    },
    BASE_URL,
    now,
    { recentWeeks: appSettings.weeklyGroupNoticeRecentWeeks }
  );

  if (!notification) {
    log("[週次全体案内] お知らせ対象がないためスキップします。");
    return false;
  }

  const messageId = await sendLineGroupMessage(
    [{ type: "text", text: notification.message }],
    {
      sourceCollection: "events",
      sourceDocId: notification.eventId,
      title: notification.title,
      notificationType: "event",
    }
  );

  if (messageId) {
    log(`[週次全体案内] 送信完了: ${notification.title}`);
    return true;
  }
  log(`⚠️ [週次全体案内] 送信失敗またはスキップ: ${notification.title} - LINE_GROUP_ID やトークンをご確認ください`);
  return false;
}

/**
 * 3. イベント出欠確認リマインド (個別LINE・Flexカード回答・未回答者のみ)
 * アプリ設定(configs/appSettings.attendanceRemindDaysBefore) で指定された「開催N日前」に送信
 */
async function execAttendanceCardRemindNotification(
  todayStr: string,
  appSettings: AppSettings,
  isForce: boolean,
  log: (m: string) => void
): Promise<number> {
  const targetDaysSet = new Set(appSettings.attendanceRemindDaysBefore);
  log(
    `[出欠カードリマインド] 設定タイミング: ${appSettings.attendanceRemindDaysBefore.map(formatRemindDayLabel).join("・")}`
  );

  const [eventsSnap, statusesSnap, answersSnap, usersSnap, lineMsgSnap] = await Promise.all([
    adminDb.collection("events").get(),
    adminDb.collection("attendanceStatuses").get(),
    adminDb.collection("eventAttendanceAnswers").get(),
    adminDb.collection("users").get(),
    adminDb.collection("lineMessagingIds").get(),
  ]);

  const statuses: AttendanceCardStatusOption[] = statusesSnap.docs
    .map(d => ({ id: d.id, name: (d.data().name as string) || d.id }))
    .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));

  if (statuses.length === 0) {
    log("⚠️ [出欠カードリマインド] attendanceStatuses マスタが空のためスキップします。");
    return 0;
  }

  const allUserIds = usersSnap.docs.map(d => d.id);
  const userNameMap: Record<string, string> = {};
  usersSnap.docs.forEach(d => {
    userNameMap[d.id] = d.data().displayName || "メンバー";
  });

  const lineUidMap: Record<string, string> = {};
  lineMsgSnap.docs.forEach(d => {
    const lineUid = d.data()?.lineUid;
    if (typeof lineUid === "string" && lineUid) {
      lineUidMap[d.id] = lineUid;
    }
  });

  // 回答済みマップ: eventId -> Set<uid>
  const answeredByEvent: Record<string, Set<string>> = {};
  answersSnap.docs.forEach(doc => {
    const data = doc.data();
    const parts = doc.id.split("_");
    const eventId = (typeof data.eventId === "string" && data.eventId) || parts[0];
    const uid = (typeof data.uid === "string" && data.uid) || parts[1];
    if (!eventId || !uid) return;
    if (!answeredByEvent[eventId]) answeredByEvent[eventId] = new Set<string>();
    answeredByEvent[eventId].add(uid);
  });

  let sentCount = 0;

  for (const doc of eventsSnap.docs) {
    const data = doc.data();
    if ((data.attendanceType || "attendance") !== "attendance") continue;
    if (data.isAcceptingResponses === false) continue;

    const eventDate = (data.date as string) || "";
    if (!eventDate || eventDate < todayStr) continue;

    const diffDays = diffDaysBetween(eventDate, todayStr);
    if (!isForce && !targetDaysSet.has(diffDays)) continue;

    const eventId = doc.id;
    const eventTitle = (data.title as string) || "イベント";
    const answeredSet = answeredByEvent[eventId] || new Set<string>();
    const unansweredUids = findUnansweredUserIds(allUserIds, answeredSet);

    if (unansweredUids.length === 0) {
      log(`[出欠カードリマインド] 全員回答済みのためスキップ: ${eventTitle} (${eventDate})`);
      continue;
    }

    const flexMessage = buildAttendanceFlexMessage({
      eventId,
      title: eventTitle,
      date: eventDate,
      placeName: (data.placeName as string) || "",
      diffDays,
      statuses,
      baseUrl: BASE_URL,
    });

    for (const uid of unansweredUids) {
      const lineUid = lineUidMap[uid];
      if (!lineUid) continue;

      const messageId = await sendLinePushMessage(
        lineUid,
        [flexMessage],
        {
          sourceCollection: "events",
          sourceDocId: eventId,
          title: `${eventTitle} 出欠確認(${formatRemindDayLabel(diffDays)})`,
          notificationType: "event",
          recipientUid: uid,
          recipientName: userNameMap[uid] || "メンバー",
        }
      );

      if (messageId) {
        sentCount++;
        log(`[出欠カードリマインド] 送信完了: ${eventTitle} (${formatRemindDayLabel(diffDays)}) -> ${userNameMap[uid] || uid}`);
      }
    }
  }

  return sentCount;
}

/**
 * 4. 日程調整・曲募集・曲投票の受付開始・終了日リマインド (個別LINE・未回答者のみ)
 */
async function execAcceptanceStartEndRemindNotification(
  todayStr: string,
  appSettings: AppSettings,
  isForce: boolean,
  log: (m: string) => void
): Promise<number> {
  const [
    eventsSnap,
    callsSnap,
    votesSnap,
    usersSnap,
    lineMsgSnap,
    adjustAnswersSnap,
    callAnswersSnap,
    voteAnswersSnap,
  ] = await Promise.all([
    adminDb.collection("events").get(),
    adminDb.collection("calls").get(),
    adminDb.collection("votes").get(),
    adminDb.collection("users").get(),
    adminDb.collection("lineMessagingIds").get(),
    adminDb.collection("eventAdjustAnswers").get(),
    adminDb.collection("callAnswers").get(),
    adminDb.collection("voteAnswers").get(),
  ]);

  const allUserIds = usersSnap.docs.map(d => d.id);
  const userNameMap: Record<string, string> = {};
  usersSnap.docs.forEach(d => {
    userNameMap[d.id] = d.data().displayName || "メンバー";
  });

  const lineUidMap: Record<string, string> = {};
  lineMsgSnap.docs.forEach(d => {
    const lineUid = d.data()?.lineUid;
    if (typeof lineUid === "string" && lineUid) {
      lineUidMap[d.id] = lineUid;
    }
  });

  // 回答済みマップ構築: targetId -> Set<uid>
  const buildAnsweredMap = (
    snap: FirebaseFirestore.QuerySnapshot,
    targetIdField?: string
  ): Record<string, Set<string>> => {
    const map: Record<string, Set<string>> = {};
    snap.docs.forEach(doc => {
      const data = doc.data();
      const parts = doc.id.split("_");
      const targetId = (targetIdField && typeof data[targetIdField] === "string" && data[targetIdField]) || parts[0];
      const uid = (typeof data.uid === "string" && data.uid) || parts[1];
      if (!targetId || !uid) return;
      if (!map[targetId]) map[targetId] = new Set<string>();
      map[targetId].add(uid);
    });
    return map;
  };

  const answeredAdjustMap = buildAnsweredMap(adjustAnswersSnap, "eventId");
  const answeredCallMap = buildAnsweredMap(callAnswersSnap);
  const answeredVoteMap = buildAnsweredMap(voteAnswersSnap, "voteId");

  type RemindEntry = {
    kind: AcceptanceReminderKind;
    sourceCollection: "events" | "calls" | "votes";
    notificationType: "event" | "call" | "vote";
    id: string;
    title: string;
    acceptStartDate: string;
    acceptEndDate: string;
    answeredSet: Set<string>;
  };

  const candidates: RemindEntry[] = [];

  eventsSnap.docs.forEach(doc => {
    const d = doc.data();
    if (d.attendanceType !== "schedule") return;
    if (d.isAcceptingResponses === false) return;
    candidates.push({
      kind: "event_adjust",
      sourceCollection: "events",
      notificationType: "event",
      id: doc.id,
      title: d.title || "日程調整",
      acceptStartDate: d.acceptStartDate || "",
      acceptEndDate: d.acceptEndDate || "",
      answeredSet: answeredAdjustMap[doc.id] || new Set<string>(),
    });
  });

  callsSnap.docs.forEach(doc => {
    const d = doc.data();
    if (d.isAcceptingResponses === false) return;
    candidates.push({
      kind: "call",
      sourceCollection: "calls",
      notificationType: "call",
      id: doc.id,
      title: d.title || "曲募集",
      acceptStartDate: d.acceptStartDate || "",
      acceptEndDate: d.acceptEndDate || "",
      answeredSet: answeredCallMap[doc.id] || new Set<string>(),
    });
  });

  votesSnap.docs.forEach(doc => {
    const d = doc.data();
    if (d.isAcceptingResponses === false) return;
    candidates.push({
      kind: "vote",
      sourceCollection: "votes",
      notificationType: "vote",
      id: doc.id,
      title: d.name || "曲投票",
      acceptStartDate: d.acceptStartDate || "",
      acceptEndDate: d.acceptEndDate || "",
      answeredSet: answeredVoteMap[doc.id] || new Set<string>(),
    });
  });

  let sentCount = 0;

  for (const entry of candidates) {
    const match = getAcceptanceReminderMatch(
      entry.acceptStartDate,
      entry.acceptEndDate,
      todayStr,
      appSettings.acceptanceStartRemindDaysBefore,
      appSettings.acceptanceEndRemindDaysBefore,
      isForce
    );
    if (!match) continue;

    const unansweredUids = findUnansweredUserIds(allUserIds, entry.answeredSet);
    if (unansweredUids.length === 0) {
      log(`[未回答リマインド] 全員回答済みのためスキップ: ${entry.sourceCollection}/${entry.id} (${entry.title})`);
      continue;
    }

    const url = buildAcceptanceTargetUrl(entry.kind, entry.id, BASE_URL);
    const message = buildAcceptanceReminderMessage({
      kind: entry.kind,
      phase: match.phase,
      daysBefore: match.daysBefore,
      title: entry.title,
      acceptStartDate: entry.acceptStartDate,
      acceptEndDate: entry.acceptEndDate,
      url,
    });
    const phaseLabel =
      match.phase === "end"
        ? `受付終了リマインド(${formatRemindDayLabel(match.daysBefore)})`
        : `受付開始お知らせ(${formatRemindDayLabel(match.daysBefore)})`;

    for (const uid of unansweredUids) {
      const lineUid = lineUidMap[uid];
      if (!lineUid) continue;

      const messageId = await sendLinePushMessage(
        lineUid,
        [{ type: "text", text: message }],
        {
          sourceCollection: entry.sourceCollection,
          sourceDocId: entry.id,
          title: `${entry.title} ${phaseLabel}`,
          notificationType: entry.notificationType,
          recipientUid: uid,
          recipientName: userNameMap[uid] || "メンバー",
        }
      );

      if (messageId) {
        sentCount++;
        log(`[未回答リマインド] 送信完了: ${entry.title} (${phaseLabel}) -> ${userNameMap[uid] || uid}`);
      }
    }
  }

  return sentCount;
}

/**
 * 2. 会計シーズン終了翌日 (1/1, 4/1, 7/1, 10/1) の全体清算案内 (全体LINE)
 */
async function execSeasonSettlementNotice(
  nowJst: Date,
  appSettings: AppSettings,
  isForce: boolean,
  log: (m: string) => void
): Promise<boolean> {
  const month = nowJst.getUTCMonth() + 1;
  const date = nowJst.getUTCDate();
  const currentYear = nowJst.getUTCFullYear();
  const targetNoticeDay = appSettings.seasonSettlementNoticeDay;
  const deadlineDay = appSettings.seasonSettlementDeadlineDay;

  // 四半期初月 (1/4/7/10月) の指定日 または isForce の場合に前シーズンの案内を送信
  let targetYear = currentYear;
  let targetSeasonKey: AccountingSeasonKey = "winter";
  let targetSeasonName = "冬";

  if (month === 1 && (date === targetNoticeDay || isForce)) {
    targetYear = currentYear - 1;
    targetSeasonKey = "autumn";
    targetSeasonName = "秋";
  } else if (month === 4 && (date === targetNoticeDay || isForce)) {
    targetYear = currentYear;
    targetSeasonKey = "winter";
    targetSeasonName = "冬";
  } else if (month === 7 && (date === targetNoticeDay || isForce)) {
    targetYear = currentYear;
    targetSeasonKey = "spring";
    targetSeasonName = "春";
  } else if (month === 10 && (date === targetNoticeDay || isForce)) {
    targetYear = currentYear;
    targetSeasonKey = "summer";
    targetSeasonName = "夏";
  } else if (!isForce) {
    log(`本日は ${month}/${date} のため、四半期清算案内の対象日（1/4/7/10月の${targetNoticeDay}日）ではありません。`);
    return false;
  }

  const seasonId = `${targetYear}-${targetSeasonKey}`;
  const seasonDoc = await adminDb.collection("accountingSeasons").doc(seasonId).get();
  const season = seasonDoc.exists ? (seasonDoc.data() as AccountingSeason) : null;

  let managerName = "";
  let managerPaypayId = "";
  if (season?.managerId) {
    const userDoc = await adminDb.collection("users").doc(season.managerId).get();
    if (userDoc.exists) {
      const u = userDoc.data() as User;
      managerName = u.displayName || "";
      managerPaypayId = u.paypayId || "";
    }
  }

  const managerGuide = managerName ? `シーズン担当（${managerName}さん）` : "シーズン清算担当者";
  const paypayGuide = managerPaypayId ? `\n   ※担当者PayPay ID: ${managerPaypayId}` : "";

  const message = `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
    `【バランス会計・${targetSeasonName}シーズン 清算のお願い】\n` +
    `前シーズン（${targetSeasonName}シーズン）の会計期間が終了しました！\n` +
    `参加メンバーの皆様は、以下のリンクより各自の精算額をご確認のうえ、清算手続きをお願いいたします。🙇‍♂️\n\n` +
    `⚠️ 清算期限: ${month}月${deadlineDay}日まで ⚠️\n\n` +
    `▼ バランス会計確認画面はこちら\n` +
    `${BASE_URL}/accounting/confirm?seasonId=${seasonId}\n\n` +
    `ーーーーーーーーーーーーーー\n` +
    `【清算・送金の手順】\n` +
    `① 上記リンクを開き、ご自身の「精算額（支払 または 受取）」を確認\n` +
    `②「支払」の方：\n` +
    `   PayPayアプリの「送る」より、${managerGuide}へ精算額を送金してください${paypayGuide}\n` +
    `③「受取」の方：\n` +
    `   担当者からの送金をお待ちください（送金が完了すると画面に反映されます）\n` +
    `ーーーーーーーーーーーーーー`;

  const messageId = await sendLineGroupMessage(
    [{ type: "text", text: message }],
    {
      sourceCollection: "accountingSeasons",
      sourceDocId: seasonId,
      title: `${targetSeasonName}シーズン 清算案内`,
      notificationType: "accounting",
    }
  );

  if (messageId) {
    log(`[シーズン清算案内] 送信完了: ${seasonId}`);
    return true;
  }
  log(`⚠️ [シーズン清算案内] 送信失敗またはスキップ: ${seasonId} - LINE_GROUP_ID やトークンをご確認ください`);
  return false;
}

/**
 * 3. 昨日行われたイベントの経費申請・旅費補助案内 (全体LINE)
 */
async function execYesterdayEventNotice(
  todayStr: string,
  appSettings: AppSettings,
  isForce: boolean,
  log: (m: string) => void
): Promise<number> {
  const daysAfter = appSettings.yesterdayEventNoticeDaysAfter;
  const targetEventDateStr = offsetDateString(todayStr, -daysAfter);
  log(`[イベント後案内] 検索基準日(${daysAfter}日前開催): ${targetEventDateStr}`);

  const eventsSnap = await adminDb.collection("events").get();
  const yesterdayEvents = eventsSnap.docs
    .map(d => ({ id: d.id, ...d.data() } as any))
    .filter(e => isForce || e.date === targetEventDateStr);

  log(`[イベント後案内] 該当イベント候補: ${yesterdayEvents.length}件`);

  let sentCount = 0;
  for (const event of yesterdayEvents) {
    const eventId = event.id;
    const eventTitle = event.title || "イベント";
    const dateParts = (event.date || targetEventDateStr).split(".");
    const dateStr = `${Number(dateParts[1])}/${Number(dateParts[2])}`;

    let munLine = "";
    if (event.prefectureId && event.municipalityId) {
      try {
        const [prefDoc, munDoc] = await Promise.all([
          adminDb.collection("prefectures").doc(event.prefectureId).get(),
          adminDb.collection("municipalities").doc(event.municipalityId).get(),
        ]);
        const prefName = prefDoc.data()?.name || "";
        const munName = munDoc.data()?.name || "";
        if (prefName && munName) {
          munLine = `\n※今回は${prefName}${munName}在住の方は対象外です`;
        }
      } catch (err) {
        console.warn("Location fetch error:", err);
      }
    }

    const message = `お疲れ様です、先日の${dateStr}の${eventTitle}お疲れ様でした🍀\n\n` +
      `ーーーーーーーーーーーーーー\n\n` +
      `案内が遅くなってしまいましたが、参加してくださった方は以下より旅費補助申請をお願いいたします${munLine}\n\n` +
      `⚠️シーズン内の旅費補助申請を忘れた場合、シーズン後のご自身への請求額が相対的に増えてしまいます。ご自身のため、お早めの申請をお願いします⚠️\n\n` +
      `▼ 今回の旅費補助申請はこちら\n` +
      `${BASE_URL}/expense-apply/edit?mode=new&typeId=${TRAVEL_TYPE_ID}&categoryId=${TRAVEL_CATEGORY_ID}&itemId=${TRAVEL_ITEM_ID}&eventId=${eventId}\n\n` +
      `ーーーーーーーーーーーーーー\n\n` +
      `なお、練習会場費（スタジオ代）などを立て替えてくださった方は、以下より申請をお願いいたします\n\n` +
      `▼ 練習会場費（スタジオ代）の申請はこちら\n` +
      `${BASE_URL}/expense-apply/edit?mode=new&typeId=${STUDIO_TYPE_ID}&categoryId=${STUDIO_CATEGORY_ID}&itemId=${STUDIO_ITEM_ID}&eventId=${eventId}\n\n` +
      `ーーーーーーーーーーーーーー\n\n` +
      `なお、「旅費補助額が設定されていません」のメッセージが出る場合、ユーザ情報編集画面より【居住都道府県 市区町村】を入力し、たぴまでご連絡ください🤲\n\n` +
      `▼ 居住都道府県、市区町村の登録はこちら\n` +
      `${BASE_URL}/user/edit\n\n` +
      `ーーーーーーーーーーーーーー\n\n` +
      `その他、会計や旅費補助の制度についてはこちらをご覧ください\n` +
      `${BASE_URL}/board/confirm?boardId=PcXZzb0pFhlL7DSCzpU3`;

    const messageId = await sendLineGroupMessage(
      [{ type: "text", text: message }],
      {
        sourceCollection: "events",
        sourceDocId: eventId,
        title: `${eventTitle} 旅費補助案内`,
        notificationType: "event",
      }
    );

    if (messageId) {
      sentCount++;
      log(`[昨日イベント案内] 送信完了: ${eventTitle}`);
    } else {
      log(`⚠️ [昨日イベント案内] 送信失敗またはスキップ: ${eventTitle} - LINE_GROUP_ID やトークンをご確認ください`);
    }
  }

  return sentCount;
}

/**
 * 4. TODO期限前・超過リマインド (個別LINE)
 */
async function execTodoDeadlineNotification(
  todayStr: string,
  appSettings: AppSettings,
  isForce: boolean,
  log: (m: string) => void
): Promise<number> {
  const todoRemindDaysSet = new Set(appSettings.todoRemindDaysBefore);
  const overdueInterval = appSettings.todoOverdueRemindIntervalDays;
  const issuesSnap = await adminDb.collection("issues").get();
  const activeTodos = issuesSnap.docs
    .map(d => ({ id: d.id, ...d.data() } as any))
    .filter(todo => todo.status !== "completed" && todo.date);

  const getStatusName = (s: string) => {
    switch (s) {
      case "not_started": return "未着手";
      case "in_progress": return "進行中";
      case "pending": return "保留";
      default: return s || "未着手";
    }
  };

  const getElapsedDays = (targetDateStr: string): number | null => {
    try {
      return diffDaysBetween(todayStr, targetDateStr);
    } catch {
      return null;
    }
  };

  let sentCount = 0;
  for (const todo of activeTodos) {
    const elapsedDays = getElapsedDays(todo.date);
    if (elapsedDays === null) continue;

    let remindType = "";
    let isOverdue = false;
    const remainingDays = -elapsedDays;

    if (remainingDays >= 0 && todoRemindDaysSet.has(remainingDays)) {
      remindType = remainingDays === 0 ? "当日" : `${remainingDays}日前`;
    } else if (elapsedDays === 1) {
      remindType = "期限切れ翌日";
      isOverdue = true;
    } else if (elapsedDays > 1 && overdueInterval > 0 && (elapsedDays - 1) % overdueInterval === 0) {
      remindType = "期限切れ超過";
      isOverdue = true;
    } else if (isForce) {
      remindType = "テスト実行";
      isOverdue = elapsedDays > 0;
    }

    if (!remindType) continue;
    if (!todo.assigneeId) continue;

    const lineMsgDoc = await adminDb.collection("lineMessagingIds").doc(todo.assigneeId).get();
    const lineUid = lineMsgDoc.data()?.lineUid;
    if (!lineUid) continue;

    const dateTypeStr = todo.dateType === "until" ? "まで" : "に";
    let message = "";

    if (isOverdue) {
      message = `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
        `【TODO期限超過のリマインド】\n` +
        `担当として設定されているTODOが期限を超過しています。⚠️\n\n` +
        `■ タイトル: ${todo.title}\n` +
        `■ 期限日: ${todo.date} ${dateTypeStr} (期限を${elapsedDays}日過ぎています)\n` +
        `■ 状態: ${getStatusName(todo.status)}\n\n` +
        `進捗状況に変化がございましたら、お手数ですがアプリよりステータスの更新をお願いいたします。すでに完了している場合は、お早めにステータスを「実施済」に変更してください。\n\n` +
        `▼ TODOの確認・更新はこちら\n` +
        `${BASE_URL}/issue/confirm?issueId=${todo.id}\n\n` +
        `※本メッセージはTODOの期限日を基準に自動送信されています。`;
    } else {
      const remainingLabel = remainingDays <= 0 ? "本日" : `${remainingDays}日後`;
      message = `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
        `【TODO期限前のリマインド】\n` +
        `担当として設定されているTODOの期限が${remainingLabel}となりましたので、お知らせいたします。\n\n` +
        `■ タイトル: ${todo.title}\n` +
        `■ 期限日: ${todo.date} ${dateTypeStr}\n` +
        `■ 状態: ${getStatusName(todo.status)}\n\n` +
        `進捗状況に変化がございましたら、お手数ですがアプリよりステータスの更新をお願いいたします。\n\n` +
        `▼ TODOの確認・更新はこちら\n` +
        `${BASE_URL}/issue/confirm?issueId=${todo.id}\n\n` +
        `※本メッセージはTODOの期限日を基準に自動送信されています。`;
    }

    const messageId = await sendLinePushMessage(
      lineUid,
      [{ type: "text", text: message }],
      {
        sourceCollection: "issues",
        sourceDocId: todo.id,
        title: `TODO: ${todo.title}`,
        notificationType: "todo",
        recipientUid: todo.assigneeId,
        recipientName: todo.assigneeName || "担当メンバー",
      }
    );

    if (messageId) {
      sentCount++;
      log(`[TODOリマインド] 送信完了:「${todo.title}」(担当者: ${todo.assigneeName || todo.assigneeId})`);
    }
  }

  return sentCount;
}

/**
 * 5. 旅費補助未提出リマインド (個別LINE)
 */
async function execPendingTravelSubsidyNotification(
  todayStr: string,
  appSettings: AppSettings,
  isForce: boolean,
  log: (m: string) => void
): Promise<number> {
  const intervalDays = appSettings.travelSubsidyRemindIntervalDays;
  const eventsSnap = await adminDb.collection("events").get();
  const pastEvents = eventsSnap.docs
    .map(d => ({ id: d.id, ...d.data() } as any))
    .filter(e => shouldRemindEventTravelSubsidy(e.date, todayStr, intervalDays, isForce));

  log(`[旅費補助催促] 現行シーズン対象イベント候補: ${pastEvents.length}件`);
  if (pastEvents.length === 0) return 0;

  const [expensesSnap, usersSnap] = await Promise.all([
    adminDb.collection("expenseApplies").get(),
    adminDb.collection("users").get(),
  ]);

  const travelExpenses = expensesSnap.docs
    .map(d => ({ id: d.id, ...d.data() } as any))
    .filter(e => isSubmittedTravelSubsidyExpense(e));

  const userMap: Record<string, string> = {};
  usersSnap.docs.forEach(d => {
    userMap[d.id] = d.data().displayName || "メンバー";
  });

  let sentCount = 0;

  for (const event of pastEvents) {
    const eventId = event.id;
    const eventTitle = event.title || "イベント";
    const dateParts = event.date.split(".");
    const dateStr = `${Number(dateParts[1])}/${Number(dateParts[2])}`;

    // 出席回答の取得（attendanceStatuses マスタの出席ID = "1"）
    const answersSnap = await adminDb.collection("eventAttendanceAnswers")
      .where("eventId", "==", eventId)
      .where("status", "==", ATTENDING_STATUS_ID)
      .get();

    const attendingUids = extractAttendingUserIds(
      answersSnap.docs.map(d => ({
        docId: d.id,
        eventId: d.data().eventId,
        uid: d.data().uid,
        status: d.data().status,
      })),
      eventId
    );

    log(`[旅費補助催促] ${eventTitle} (${event.date}): 出席者 ${attendingUids.length}名`);

    for (const uid of attendingUids) {
      // 申請済みか確認
      const hasApplied = travelExpenses.some(e => e.eventId === eventId && e.uid === uid);
      if (hasApplied) continue;

      // 居住地確認
      const locDoc = await adminDb.collection("users").doc(uid).collection("private").doc("location").get();
      const userLoc = locDoc.data() || {};
      const isLocationUnregistered = !userLoc.prefectureId || !userLoc.municipalityId;

      if (!isLocationUnregistered && event.municipalityId && userLoc.municipalityId === event.municipalityId) {
        continue; // 開催地在住のため対象外
      }

      const lineMsgDoc = await adminDb.collection("lineMessagingIds").doc(uid).get();
      const lineUid = lineMsgDoc.data()?.lineUid;
      if (!lineUid) continue;

      let message = "";
      if (isLocationUnregistered) {
        message = `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
          `【登録情報（居住地）登録と旅費補助申請のお願い】\n` +
          `先日のイベント「${eventTitle}」（${dateStr}）について出席と回答されていますが、旅費補助の申請が未提出です。⚠️\n\n` +
          `現在、旅費補助額の計算に必要な「居住都道府県」または「市区町村」の情報が未登録となっております。\n` +
          `まずは以下のプロフィール編集画面より、居住地をご登録ください🤲\n` +
          `（※イベント開催市区町村と同じ在住の方は申請対象外となりますが、登録がない場合は自動判定ができないため、ご登録をお願いいたします）\n\n` +
          `▼ 居住地（都道府県・市区町村）の登録はこちら\n` +
          `${BASE_URL}/user/edit\n\n` +
          `▼ 旅費補助申請はこちら\n` +
          `${BASE_URL}/expense-apply/edit?mode=new&typeId=${TRAVEL_TYPE_ID}&categoryId=${TRAVEL_CATEGORY_ID}&itemId=${TRAVEL_ITEM_ID}&eventId=${eventId}`;
      } else {
        message = `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
          `【旅費補助申請のリマインド】\n` +
          `先日のイベント「${eventTitle}」（${dateStr}）について、出席と回答されていますが、旅費補助の申請が未提出のようです。⚠️\n\n` +
          `※イベント開催場所（市区町村）に居住されている方は申請対象外となりますが、対象の方は以下のリンクよりお早めに申請をお願いいたします🤲\n\n` +
          `▼ 旅費補助申請はこちら\n` +
          `${BASE_URL}/expense-apply/edit?mode=new&typeId=${TRAVEL_TYPE_ID}&categoryId=${TRAVEL_CATEGORY_ID}&itemId=${TRAVEL_ITEM_ID}&eventId=${eventId}\n\n` +
          `▼ 登録情報（居住地）の確認・変更はこちら\n` +
          `${BASE_URL}/user/edit`;
      }

      const messageId = await sendLinePushMessage(
        lineUid,
        [{ type: "text", text: message }],
        {
          sourceCollection: "events",
          sourceDocId: eventId,
          title: `${eventTitle} 旅費補助催促`,
          notificationType: "accounting",
          recipientUid: uid,
          recipientName: userMap[uid] || "メンバー",
        }
      );

      if (messageId) {
        sentCount++;
        log(`[旅費補助催促] 送信完了: ${userMap[uid] || uid} (${eventTitle})`);
      }
    }
  }

  return sentCount;
}

/**
 * 6. 会計精算未入金・受取証跡リマインド (個別LINE) ★共通計算ロジック＋金額・送金担当者付き！
 */
async function execAccountingRemindNotification(
  todayStr: string,
  appSettings: AppSettings,
  isForce: boolean,
  log: (m: string) => void
): Promise<number> {
  const intervalDays = appSettings.accountingRemindIntervalDays;
  const seasonsSnap = await adminDb.collection("accountingSeasons").get();
  if (seasonsSnap.empty) return 0;

  const usersSnap = await adminDb.collection("users").get();
  const userMap: Record<string, User> = {};
  usersSnap.docs.forEach(d => {
    userMap[d.id] = { id: d.id, ...d.data() } as User;
  });

  let sentCount = 0;

  for (const doc of seasonsSnap.docs) {
    const s = doc.data() as AccountingSeason;
    const period = getSeasonPeriod(s.year, s.seasonKey);
    const endDateStr = s.endDate || period?.end;
    if (!endDateStr || !period) continue;

    const diffDays = diffDaysBetween(todayStr, endDateStr);

    // 終了日を過ぎており、アプリ設定のN日ごとのサイクル または isForce
    if (!isForce && (diffDays <= 0 || intervalDays <= 0 || diffDays % intervalDays !== 0)) {
      continue;
    }

    const memberIds = s.memberIds || [];
    if (memberIds.length === 0) continue;

    // 経費・収入の取得
    const [expensesSnap, incomesSnap] = await Promise.all([
      adminDb.collection("expenseApplies")
        .where("status", "==", "approved")
        .where("date", ">=", period.start)
        .where("date", "<=", period.end)
        .get(),
      adminDb.collection("incomes")
        .where("date", ">=", period.start)
        .where("date", "<=", period.end)
        .get(),
    ]);

    const expenses = expensesSnap.docs.map(d => d.data() as any);
    const incomes = incomesSnap.docs.map(d => d.data() as any);

    // ★共通ロジックで計算！
    const { memberCalculations } = calculateBalanceAccounting(memberIds, expenses, incomes);

    // 送金担当者情報
    const managerUser = s.managerId ? userMap[s.managerId] : null;
    const managerName = managerUser?.displayName || "会計担当者";
    const managerPaypayId = managerUser?.paypayId || "";

    const pendingReceivers: string[] = [];

    // 1. 支払い対象メンバーへの未払い催促
    for (const uid of memberIds) {
      if (uid === s.managerId) continue;

      const calc = memberCalculations[uid];
      if (!calc) continue;

      const hasEvidence = !!s.evidenceUrls?.[uid]?.trim();
      if (hasEvidence) continue;

      if (calc.isPayer) {
        // 支払いが必要な未払いメンバー
        const lineMsgDoc = await adminDb.collection("lineMessagingIds").doc(uid).get();
        const lineUid = lineMsgDoc.data()?.lineUid;
        if (!lineUid) continue;

        const paypayDisplay = managerPaypayId ? ` (PayPay ID: ${managerPaypayId})` : "";
        const message = `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
          `【バランス会計・お支払いのお願い】\n` +
          `「${s.name}」の未払い分（未清算）がございます。⚠️\n` +
          `金額をご確認のうえ、送金担当者への送金をお願いいたします。🙇‍♂️\n\n` +
          `■ お支払い金額: ¥${calc.settlementAmount.toLocaleString()}\n` +
          `■ 送金担当者: ${managerName} さん${paypayDisplay}\n\n` +
          `▼ バランス会計の確認はこちら\n` +
          `${BASE_URL}/accounting/confirm?seasonId=${s.id}`;

        const messageId = await sendLinePushMessage(
          lineUid,
          [{ type: "text", text: message }],
          {
            sourceCollection: "accountingSeasons",
            sourceDocId: s.id,
            title: `${s.name} 精算リマインド`,
            notificationType: "accounting",
            recipientUid: uid,
            recipientName: userMap[uid]?.displayName || "メンバー",
          }
        );

        if (messageId) {
          sentCount++;
          log(`[会計精算リマインド] 支払催促送信完了: ${userMap[uid]?.displayName || uid} (金額: ¥${calc.settlementAmount.toLocaleString()}, 担当: ${managerName})`);
        }
      } else if (calc.isReceiver) {
        pendingReceivers.push(uid);
      }
    }

    // 2. 送金担当者（Manager）への受取証跡アップロードのお願い
    if (s.managerId && pendingReceivers.length > 0) {
      const lineMsgDoc = await adminDb.collection("lineMessagingIds").doc(s.managerId).get();
      const managerLineUid = lineMsgDoc.data()?.lineUid;

      if (managerLineUid) {
        const receiverNames = pendingReceivers
          .map(uid => userMap[uid]?.displayName || "メンバー")
          .slice(0, 5)
          .join("、");
        const etcText = pendingReceivers.length > 5 ? ` ほか計${pendingReceivers.length}名` : "";

        const managerMessage = `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
          `【バランス会計・受取証跡アップロードのお願い】\n` +
          `「${s.name}」について、送金完了後の受取証明（スクショ）が未提出のメンバーがいます。\n` +
          `（対象: ${receiverNames}${etcText}）\n\n` +
          `以下の画面より送金状況をご確認のうえ、送金およびスクショのアップロードをお願いいたします。🙇‍♂️\n\n` +
          `▼ バランス会計確認・スクショアップロードはこちら\n` +
          `${BASE_URL}/accounting/confirm?seasonId=${s.id}`;

        const mId = await sendLinePushMessage(
          managerLineUid,
          [{ type: "text", text: managerMessage }],
          {
            sourceCollection: "accountingSeasons",
            sourceDocId: s.id,
            title: `${s.name} 受取証跡アップロードお願い`,
            notificationType: "accounting",
            recipientUid: s.managerId,
            recipientName: managerName,
          }
        );

        if (mId) {
          sentCount++;
          log(`[会計精算リマインド] 担当者への受取証跡催促送信完了: ${managerName}`);
        }
      }
    }
  }

  return sentCount;
}
