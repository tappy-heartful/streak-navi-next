export interface AttendanceCardStatusOption {
  id: string;
  name: string;
}

export interface AttendanceCardParams {
  eventId: string;
  title: string;
  date: string; // "yyyy.MM.dd"
  placeName?: string;
  diffDays: number;
  statuses: AttendanceCardStatusOption[];
  baseUrl: string;
}

export interface ParsedAttendancePostback {
  eventId: string;
  statusId: string;
}

const WEEKDAYS_JA = ["日", "月", "火", "水", "木", "金", "土"] as const;

function getJapaneseWeekday(dateStr: string): string {
  const parts = dateStr.split(".").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return "";
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  return WEEKDAYS_JA[d.getUTCDay()] || "";
}

function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, Math.max(0, maxLength - 1)) + "…";
}

/**
 * LINE Postback data 文字列を生成する
 */
export function buildAttendancePostbackData(eventId: string, statusId: string): string {
  const params = new URLSearchParams({
    action: "attendance",
    eventId,
    statusId,
  });
  return params.toString();
}

/**
 * LINE Postback data 文字列を安全にパースする
 */
export function parseAttendancePostbackData(data: string): ParsedAttendancePostback | null {
  if (!data) return null;
  try {
    const params = new URLSearchParams(data);
    if (params.get("action") !== "attendance") return null;
    const eventId = (params.get("eventId") || "").trim();
    const statusId = (params.get("statusId") || "").trim();
    if (!eventId || !statusId) return null;
    return { eventId, statusId };
  } catch {
    return null;
  }
}

/**
 * 個人LINEで送信するイベント出欠確認 Flex Message（カード回答）を生成する
 */
export function buildAttendanceFlexMessage(params: AttendanceCardParams): Record<string, unknown> {
  const normalizedBaseUrl = params.baseUrl.replace(/\/+$/, "");
  const eventUrl = `${normalizedBaseUrl}/event/confirm?eventId=${encodeURIComponent(params.eventId)}`;
  const weekday = getJapaneseWeekday(params.date);
  const dateDisplay = weekday ? `${params.date} (${weekday})` : params.date;
  const daysBadge = params.diffDays <= 0 ? "本日開催" : `あと${params.diffDays}日`;

  const altText = truncateText(
    `【出欠確認】${dateDisplay} ${params.title}（${daysBadge}）カードから出欠を回答できます ${eventUrl}`,
    400
  );

  const infoRows: Record<string, unknown>[] = [
    {
      type: "box",
      layout: "baseline",
      spacing: "sm",
      contents: [
        { type: "text", text: "日時", color: "#64748b", size: "sm", flex: 2 },
        { type: "text", text: dateDisplay, wrap: true, color: "#1e293b", size: "sm", weight: "bold", flex: 5 },
      ],
    },
  ];

  if (params.placeName) {
    infoRows.push({
      type: "box",
      layout: "baseline",
      spacing: "sm",
      contents: [
        { type: "text", text: "場所", color: "#64748b", size: "sm", flex: 2 },
        { type: "text", text: params.placeName, wrap: true, color: "#334155", size: "sm", flex: 5 },
      ],
    });
  }

  const statusButtons: Record<string, unknown>[] = params.statuses.map((st, idx) => ({
    type: "button",
    style: idx === 0 ? "primary" : "secondary",
    ...(idx === 0 ? { color: "#16a34a" } : {}),
    height: "sm",
    action: {
      type: "postback",
      label: truncateText(st.name, 20),
      data: buildAttendancePostbackData(params.eventId, st.id),
      displayText: truncateText(`「${params.title}」に「${st.name}」で回答します`, 300),
    },
  }));

  const footerContents: Record<string, unknown>[] = [
    ...statusButtons,
    { type: "separator", margin: "sm" },
    {
      type: "button",
      style: "link",
      height: "sm",
      action: {
        type: "uri",
        label: "詳細を見る / コメント記入",
        uri: eventUrl,
      },
    },
  ];

  return {
    type: "flex",
    altText,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "horizontal",
        backgroundColor: "#16a34a",
        paddingAll: "14px",
        alignItems: "center",
        contents: [
          {
            type: "text",
            text: "📅 イベント出欠確認",
            color: "#ffffff",
            weight: "bold",
            size: "sm",
            flex: 1,
          },
          {
            type: "text",
            text: daysBadge,
            color: "#dcfce7",
            weight: "bold",
            size: "xs",
            align: "end",
            flex: 0,
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "md",
        paddingAll: "16px",
        contents: [
          {
            type: "text",
            text: params.title,
            weight: "bold",
            size: "lg",
            color: "#0f172a",
            wrap: true,
          },
          {
            type: "box",
            layout: "vertical",
            margin: "sm",
            spacing: "sm",
            contents: infoRows,
          },
          {
            type: "text",
            text: "まだ出欠が未回答のようです。下のボタンをタップしてそのまま回答できます！",
            size: "xs",
            color: "#475569",
            wrap: true,
            margin: "md",
          },
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "12px",
        contents: footerContents,
      },
    },
  };
}

/**
 * カード回答を受け付けた際の返信メッセージ文面を生成する（Reply API・0通消費）
 */
export function buildAttendanceReplyText(params: {
  title: string;
  date?: string;
  statusName: string;
  isUpdate: boolean;
  eventUrl: string;
}): string {
  const actionLabel = params.isUpdate ? "出欠を更新しました！" : "出欠を登録しました！";
  const datePart = params.date ? `${params.date} ` : "";
  return (
    `✅ ${actionLabel}\n\n` +
    `📅 ${datePart}${params.title}\n` +
    `回答：${params.statusName}\n\n` +
    `※開催日まではカードからいつでも回答を変更できます。コメントを添えたい場合は詳細画面から編集してください。\n` +
    `${params.eventUrl}`
  );
}
