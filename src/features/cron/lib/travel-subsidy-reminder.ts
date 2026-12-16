import { AccountingSeasonKey, getSeasonPeriod, SeasonPeriod } from "@/src/features/accounting/lib/accounting-calculator";

/**
 * attendanceStatuses マスタの「出席（✋出ます！）」ドキュメントID
 * ※ Firestore 実データ: "1" = ✋出ます！, "2" = 💤おやすみ
 */
export const ATTENDING_STATUS_ID = "1";

/** 旅費補助の経費カテゴリID / 項目ID */
export const TRAVEL_TYPE_ID = "fiUBTSW4SEGBfQlcisGh";
export const TRAVEL_CATEGORY_ID = "A9cSS41gjVwsGNWhwbGw";
export const TRAVEL_ITEM_ID = "bMLkvqIclyWwVJl0qydm";

export interface TravelExpenseLike {
  eventId?: string;
  uid?: string;
  typeId?: string;
  categoryId?: string;
  itemId?: string;
  isTravel?: boolean;
  status?: string;
}

export interface AttendanceAnswerLike {
  docId?: string;
  eventId?: string;
  uid?: string;
  status?: string;
}

function diffDotDates(dateStrA: string, dateStrB: string): number {
  const [y1, m1, d1] = dateStrA.split(".").map(Number);
  const [y2, m2, d2] = dateStrB.split(".").map(Number);
  if ([y1, m1, d1, y2, m2, d2].some(Number.isNaN)) return NaN;
  return Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / (1000 * 60 * 60 * 24));
}

/**
 * 基準日 ("yyyy.MM.dd") が属する現行会計シーズンの期間（start〜end）を返す
 */
export function getCurrentAccountingSeasonPeriod(todayStr: string): SeasonPeriod | null {
  const parts = todayStr.split(".").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [year, month] = parts;
  let seasonKey: AccountingSeasonKey;
  if (month >= 1 && month <= 3) seasonKey = "winter";
  else if (month >= 4 && month <= 6) seasonKey = "spring";
  else if (month >= 7 && month <= 9) seasonKey = "summer";
  else if (month >= 10 && month <= 12) seasonKey = "autumn";
  else return null;
  return getSeasonPeriod(year, seasonKey);
}

/**
 * 対象イベントが「旅費補助 未提出リマインド」の送信対象日かを判定する
 * - 過去シーズンのイベントによる大量誤送信を防ぐため、現行会計シーズン内のイベントのみを対象とする
 */
export function shouldRemindEventTravelSubsidy(
  eventDate: string | undefined,
  todayStr: string,
  intervalDays: number,
  isForce = false
): boolean {
  if (!eventDate) return false;
  const seasonPeriod = getCurrentAccountingSeasonPeriod(todayStr);
  if (!seasonPeriod) return false;

  // 現行会計シーズン外の過去イベントは対象外（すでに清算済み・別シーズン）
  if (eventDate < seasonPeriod.start || eventDate > seasonPeriod.end) {
    return false;
  }

  const diffDays = diffDotDates(todayStr, eventDate);
  if (Number.isNaN(diffDays) || diffDays <= 0) return false;

  if (isForce) return true;
  return intervalDays > 0 && diffDays % intervalDays === 0;
}

/**
 * 経費申請レコードが「提出済みの旅費補助申請」かどうかを厳密判定する
 * ※ typeId ("fiUBTSW4SEGBfQlcisGh") はスタジオ代など他支出と共通のため typeId 単独では判定しない
 * ※ 差し戻し (status === "returned") の場合は再提出が必要なため未提出扱いとする
 */
export function isSubmittedTravelSubsidyExpense(expense: TravelExpenseLike): boolean {
  const isTravel =
    expense.isTravel === true ||
    expense.itemId === TRAVEL_ITEM_ID ||
    expense.categoryId === TRAVEL_CATEGORY_ID;
  if (!isTravel) return false;
  if (expense.status === "returned") return false;
  return true;
}

/**
 * 指定イベントの出席者（status === "1"）UID一覧を抽出する
 */
export function extractAttendingUserIds(
  answers: AttendanceAnswerLike[],
  eventId: string
): string[] {
  const uids = new Set<string>();
  for (const ans of answers) {
    const docId = ans.docId || "";
    const sepIdx = docId.indexOf("_");
    const docEventId = sepIdx > 0 ? docId.slice(0, sepIdx) : "";
    const docUid = sepIdx > 0 ? docId.slice(sepIdx + 1) : "";
    const resolvedEventId = ans.eventId || docEventId;
    const resolvedUid = ans.uid || docUid;
    if (resolvedEventId !== eventId || !resolvedUid) continue;
    if (ans.status === ATTENDING_STATUS_ID) {
      uids.add(resolvedUid);
    }
  }
  return Array.from(uids);
}
