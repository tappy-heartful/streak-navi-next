import { AccountingSeasonKey, getSeasonPeriod } from "@/src/features/accounting/lib/accounting-calculator";

const SEASON_LABELS: Record<AccountingSeasonKey, string> = {
  winter: "冬",
  spring: "春",
  summer: "夏",
  autumn: "秋",
};

export interface AccountingSeasonRemindCandidate {
  id: string;
  year: number;
  seasonKey: AccountingSeasonKey;
  name?: string;
  endDate?: string;
  settledAt?: number;
}

function diffDotDates(dateStrA: string, dateStrB: string): number {
  const [y1, m1, d1] = dateStrA.split(".").map(Number);
  const [y2, m2, d2] = dateStrB.split(".").map(Number);
  if ([y1, m1, d1, y2, m2, d2].some(Number.isNaN)) return NaN;
  return Math.round((Date.UTC(y1, m1 - 1, d1) - Date.UTC(y2, m2 - 1, d2)) / (1000 * 60 * 60 * 24));
}

/**
 * 基準日 ("yyyy.MM.dd") の「直前に終了した前シーズンID」（例: 2026.12.16 → "2026-summer"）を返す
 */
export function getPreviousAccountingSeasonId(todayStr: string): string | null {
  const parts = todayStr.split(".").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [year, month] = parts;

  if (month >= 1 && month <= 3) return `${year - 1}-autumn`;
  if (month >= 4 && month <= 6) return `${year}-winter`;
  if (month >= 7 && month <= 9) return `${year}-spring`;
  if (month >= 10 && month <= 12) return `${year}-summer`;
  return null;
}

/**
 * シーズン名（name が未設定のドキュメントでも undefined にせず安全に生成する）
 */
export function formatAccountingSeasonDisplayName(
  season: Pick<AccountingSeasonRemindCandidate, "year" | "seasonKey" | "name">
): string {
  if (typeof season.name === "string" && season.name.trim()) {
    return season.name.trim();
  }
  const label = SEASON_LABELS[season.seasonKey] || "";
  return label ? `${season.year}年 ${label}シーズン` : `${season.year}年 シーズン`;
}

/**
 * 会計精算リマインドの対象シーズンかつ送信対象日かを判定する
 * - settledAt が設定済み（清算完了済み）のシーズンは除外
 * - 過去の古いシーズンへの永久催促を防ぐため、直前に終了した前シーズン（previousSeasonId）のみを対象とする
 */
export function shouldRemindAccountingSeason(
  season: AccountingSeasonRemindCandidate,
  todayStr: string,
  intervalDays: number,
  isForce = false
): boolean {
  if (season.settledAt) return false;

  const previousSeasonId = getPreviousAccountingSeasonId(todayStr);
  if (!previousSeasonId || season.id !== previousSeasonId) {
    return false;
  }

  const period = getSeasonPeriod(season.year, season.seasonKey);
  const endDateStr = season.endDate || period?.end;
  if (!endDateStr) return false;

  const diffDays = diffDotDates(todayStr, endDateStr);
  if (Number.isNaN(diffDays) || diffDays <= 0) return false;

  if (isForce) return true;
  return intervalDays > 0 && diffDays % intervalDays === 0;
}

/**
 * "yyyy.MM.dd" 文字列を JST の開始／終了ミリ秒へ変換する（Vercel の UTC 環境でも9時間ズレない）
 */
export function dotDateToJstRangeMillis(
  startDate: string,
  endDate: string
): { startMs: number; endMs: number } {
  const startIso = `${startDate.replace(/\./g, "-")}T00:00:00.000+09:00`;
  const endIso = `${endDate.replace(/\./g, "-")}T23:59:59.999+09:00`;
  return {
    startMs: new Date(startIso).getTime(),
    endMs: new Date(endIso).getTime(),
  };
}
