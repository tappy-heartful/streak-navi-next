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

const KIND_LABELS: Record<AcceptanceReminderKind, string> = {
  event_adjust: "日程調整",
  call: "曲募集",
  vote: "曲投票",
};

/**
 * 受付開始日・受付終了日のどちらに該当するか判定する
 * 開始日と終了日が同日の場合は重複送信を避け "end"（締切）を優先する
 */
export function getAcceptanceReminderPhase(
  acceptStartDate: string | undefined,
  acceptEndDate: string | undefined,
  todayStr: string,
  isForce = false
): AcceptanceReminderPhase | null {
  if (acceptEndDate && todayStr === acceptEndDate) {
    return "end";
  }
  if (acceptStartDate && todayStr === acceptStartDate) {
    return "start";
  }
  if (isForce && (acceptStartDate || acceptEndDate)) {
    return acceptEndDate && todayStr >= acceptEndDate ? "end" : "start";
  }
  return null;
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
  title: string;
  acceptStartDate?: string;
  acceptEndDate?: string;
  url: string;
}): string {
  const kindLabel = KIND_LABELS[params.kind];
  const periodStr =
    params.acceptStartDate || params.acceptEndDate
      ? `${params.acceptStartDate || "未設定"} ～ ${params.acceptEndDate || "未設定"}`
      : "未設定";

  if (params.phase === "end") {
    return (
      `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
      `【${kindLabel}・本日締切のリマインド】\n` +
      `「${params.title}」の受付は本日（${params.acceptEndDate || "本日"}）までとなっております！⚠️\n` +
      `まだ回答がお済みでないようですので、お忘れのないようご回答をお願いいたします。🙇‍♂️\n\n` +
      `■ 受付期間: ${periodStr}\n\n` +
      `▼ 確認・回答はこちら\n` +
      `${params.url}`
    );
  }

  return (
    `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
    `【${kindLabel}・受付開始のお知らせ】\n` +
    `本日より「${params.title}」の受付が開始されました！\n` +
    `まだ回答がお済みでないようですので、期間内のご回答をお願いいたします。🙇‍♂️\n\n` +
    `■ 受付期間: ${periodStr}\n\n` +
    `▼ 確認・回答はこちら\n` +
    `${params.url}`
  );
}
