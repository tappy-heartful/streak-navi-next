export type AcceptanceReminderKind = "event_adjust" | "call" | "vote";
export type AcceptanceReminderPhase = "start" | "end";

export interface AcceptanceReminderTarget {
  kind: AcceptanceReminderKind;
  id: string;
  title: string;
  acceptStartDate?: string;
  acceptEndDate?: string;
  isAcceptingResponses?: boolean;
}

export interface AcceptanceReminderMatch {
  phase: AcceptanceReminderPhase;
  daysBefore: number;
}

const KIND_LABELS: Record<AcceptanceReminderKind, string> = {
  event_adjust: "日程調整",
  call: "曲募集",
  vote: "曲投票",
};

function diffDotDates(dateA: string, dateB: string): number | null {
  const partsA = dateA.split(".").map(Number);
  const partsB = dateB.split(".").map(Number);
  if (partsA.length !== 3 || partsB.length !== 3) return null;
  if (partsA.some(Number.isNaN) || partsB.some(Number.isNaN)) return null;
  const tA = Date.UTC(partsA[0], partsA[1] - 1, partsA[2]);
  const tB = Date.UTC(partsB[0], partsB[1] - 1, partsB[2]);
  return Math.round((tA - tB) / (1000 * 60 * 60 * 24));
}

/**
 * 受付開始日・受付終了日のN日前設定に基づき、送信対象フェーズと残日数を判定する
 * 開始・終了の双方が同日に該当する場合は重複送信を避け "end"（締切）を優先する
 */
export function getAcceptanceReminderMatch(
  acceptStartDate: string | undefined,
  acceptEndDate: string | undefined,
  todayStr: string,
  startDaysBefore: number[] = [0],
  endDaysBefore: number[] = [0],
  isForce = false
): AcceptanceReminderMatch | null {
  if (acceptEndDate) {
    const endDiff = diffDotDates(acceptEndDate, todayStr);
    if (endDiff !== null && endDaysBefore.includes(endDiff)) {
      return { phase: "end", daysBefore: endDiff };
    }
  }
  if (acceptStartDate) {
    const startDiff = diffDotDates(acceptStartDate, todayStr);
    if (startDiff !== null && startDaysBefore.includes(startDiff)) {
      return { phase: "start", daysBefore: startDiff };
    }
  }
  if (isForce && (acceptStartDate || acceptEndDate)) {
    if (acceptEndDate && todayStr >= acceptEndDate) {
      return { phase: "end", daysBefore: 0 };
    }
    return { phase: "start", daysBefore: 0 };
  }
  return null;
}

/**
 * 後方互換ラッパー（開始当日/終了当日のみ判定）
 */
export function getAcceptanceReminderPhase(
  acceptStartDate: string | undefined,
  acceptEndDate: string | undefined,
  todayStr: string,
  isForce = false
): AcceptanceReminderPhase | null {
  return getAcceptanceReminderMatch(acceptStartDate, acceptEndDate, todayStr, [0], [0], isForce)?.phase ?? null;
}

/**
 * 全メンバーUIDから回答済みUIDを除外して未回答者UID一覧を返す
 */
export function findUnansweredUserIds(
  allUserIds: string[],
  answeredUserIds: Set<string>
): string[] {
  return allUserIds.filter(uid => Boolean(uid) && !answeredUserIds.has(uid));
}

/**
 * 対象種別ごとの確認画面URLを構築する
 */
export function buildAcceptanceTargetUrl(
  kind: AcceptanceReminderKind,
  docId: string,
  baseUrl: string
): string {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");
  switch (kind) {
    case "event_adjust":
      return `${normalizedBaseUrl}/event/confirm?eventId=${docId}`;
    case "call":
      return `${normalizedBaseUrl}/call/confirm?callId=${docId}`;
    case "vote":
      return `${normalizedBaseUrl}/vote/confirm?voteId=${docId}`;
  }
}

/**
 * 個人LINE向けの受付開始・終了リマインド本文を生成する（未回答者のみへ送信）
 */
export function buildAcceptanceReminderMessage(params: {
  kind: AcceptanceReminderKind;
  phase: AcceptanceReminderPhase;
  daysBefore?: number;
  title: string;
  acceptStartDate?: string;
  acceptEndDate?: string;
  url: string;
}): string {
  const kindLabel = KIND_LABELS[params.kind];
  const daysBefore = params.daysBefore ?? 0;
  const periodStr =
    params.acceptStartDate || params.acceptEndDate
      ? `${params.acceptStartDate || "未設定"} ～ ${params.acceptEndDate || "未設定"}`
      : "未設定";

  if (params.phase === "end") {
    const headerTitle =
      daysBefore === 0
        ? `【${kindLabel}・本日締切のリマインド】`
        : `【${kindLabel}・締切${daysBefore}日前のリマインド】`;
    const deadlineBody =
      daysBefore === 0
        ? `「${params.title}」の受付は本日（${params.acceptEndDate || "本日"}）までとなっております！⚠️`
        : `「${params.title}」の受付締切まであと${daysBefore}日（${params.acceptEndDate || ""}まで）となっております！⚠️`;

    return (
      `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
      `${headerTitle}\n` +
      `${deadlineBody}\n` +
      `まだ回答がお済みでないようですので、お忘れのないようご回答をお願いいたします。🙇‍♂️\n\n` +
      `■ 受付期間: ${periodStr}\n\n` +
      `▼ 確認・回答はこちら\n` +
      `${params.url}`
    );
  }

  const headerTitle =
    daysBefore === 0
      ? `【${kindLabel}・受付開始のお知らせ】`
      : `【${kindLabel}・受付開始${daysBefore}日前のお知らせ】`;
  const startBody =
    daysBefore === 0
      ? `本日より「${params.title}」の受付が開始されました！`
      : `${daysBefore}日後（${params.acceptStartDate || ""}）より「${params.title}」の受付が開始されます！`;

  return (
    `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
    `${headerTitle}\n` +
    `${startBody}\n` +
    `まだ回答がお済みでないようですので、期間内のご回答をお願いいたします。🙇‍♂️\n\n` +
    `■ 受付期間: ${periodStr}\n\n` +
    `▼ 確認・回答はこちら\n` +
    `${params.url}`
  );
}
