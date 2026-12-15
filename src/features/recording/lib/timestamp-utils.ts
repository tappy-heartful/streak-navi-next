import { RecordingTimestamp, RecordingTimestampKind } from "@/src/lib/firestore/types";

/**
 * タイムスタンプ文字列 ("m:ss", "mm:ss", "h:mm:ss", "hh:mm:ss") を秒数に変換する
 * 不正な形式の場合は null を返す
 */
export function parseTimestampToSeconds(time: string): number | null {
  if (!time) return null;
  const trimmed = time.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;

  if (match[3] !== undefined) {
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3]);
    if (minutes >= 60 || seconds >= 60) return null;
    return hours * 3600 + minutes * 60 + seconds;
  }

  const minutes = Number(match[1]);
  const seconds = Number(match[2]);
  if (seconds >= 60) return null;
  return minutes * 60 + seconds;
}

/**
 * 秒数を YouTube チャプター互換のタイムスタンプ文字列 ("m:ss" / "mm:ss" / "h:mm:ss") に変換する
 */
export function formatSecondsToTimestamp(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

/**
 * タイムスタンプ文字列を正規化する（不正値は null）
 */
export function normalizeTimestampString(time: string): string | null {
  const sec = parseTimestampToSeconds(time);
  if (sec === null) return null;
  return formatSecondsToTimestamp(sec);
}

/**
 * タイムスタンプ一覧を時系列昇順にソートする
 */
export function sortTimestamps(items: RecordingTimestamp[]): RecordingTimestamp[] {
  return [...items].sort((a, b) => {
    const vDiff = (a.videoIndex ?? 0) - (b.videoIndex ?? 0);
    if (vDiff !== 0) return vDiff;
    const secA = parseTimestampToSeconds(a.time) ?? Number.MAX_SAFE_INTEGER;
    const secB = parseTimestampToSeconds(b.time) ?? Number.MAX_SAFE_INTEGER;
    return secA - secB;
  });
}

/**
 * YouTube の「文字起こし」コピペ・SRT・VTT テキストを AI が読みやすい `[mm:ss] 発話` 形式に正規化する
 */
export function normalizeTranscriptText(raw: string): string {
  const cleaned = raw.replace(/\r\n/g, "\n").replace(/^\uFEFF/, "").trim();
  if (!cleaned) return "";

  const lines = cleaned.split("\n");
  const out: string[] = [];
  let pendingTime: string | null = null;
  let pendingTexts: string[] = [];

  const flush = () => {
    if (pendingTime && pendingTexts.length > 0) {
      out.push(`[${pendingTime}] ${pendingTexts.join(" ").trim()}`);
    } else if (pendingTexts.length > 0) {
      out.push(pendingTexts.join(" ").trim());
    }
    pendingTime = null;
    pendingTexts = [];
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flush();
      continue;
    }
    // WEBVTT ヘッダや SRT の連番行をスキップ
    if (/^WEBVTT/i.test(line) || /^Kind:/i.test(line) || /^Language:/i.test(line)) continue;
    if (/^\d+$/.test(line) && pendingTexts.length === 0) continue;

    // SRT / VTT のタイムレンジ行: "00:12:34,560 --> 00:12:38,000" or "12:34.560 --> 12:38.000"
    const srtMatch = line.match(/^(\d{1,2}:\d{2}(?::\d{2})?)[.,]\d{1,3}\s*-->/);
    if (srtMatch) {
      flush();
      pendingTime = normalizeTimestampString(srtMatch[1]) || srtMatch[1];
      continue;
    }

    // YouTube 文字起こしの単独時刻行: "12:34" or "1:02:05"
    const onlyTimeMatch = line.match(/^(\d{1,2}:\d{2}(?::\d{2})?)$/);
    if (onlyTimeMatch) {
      flush();
      pendingTime = normalizeTimestampString(onlyTimeMatch[1]) || onlyTimeMatch[1];
      continue;
    }

    // 同一行に時刻＋テキストがある場合: "[12:34] テキスト" or "12:34 テキスト"
    const inlineMatch = line.match(/^[\[(]?(\d{1,2}:\d{2}(?::\d{2})?)[\])]?\s+(.+)$/);
    if (inlineMatch) {
      flush();
      const norm = normalizeTimestampString(inlineMatch[1]) || inlineMatch[1];
      out.push(`[${norm}] ${inlineMatch[2].trim()}`);
      continue;
    }

    // VTT のインラインタグ (<c>, <00:00:01.000> など) を除去
    const plain = line.replace(/<[^>]+>/g, "").trim();
    if (plain) {
      pendingTexts.push(plain);
    }
  }
  flush();

  return out.join("\n");
}

/**
 * テキスト（YouTube概要欄・ChatGPT/Gemini出力など）からタイムスタンプ行を一括パースする
 * 例:
 *   "00:00 チューニング・開始"
 *   "12:34 [曲] Sing, Sing, Sing｜Tpの入りを揃える"
 *   "- **1:05:20** Caravan - Dセクションの音量注意"
 */
export function parseTimestampsFromText(
  rawText: string,
  defaultVideoIndex = 0
): RecordingTimestamp[] {
  const lines = rawText.replace(/\r\n/g, "\n").split("\n");
  const results: RecordingTimestamp[] = [];

  for (const rawLine of lines) {
    // 先頭の箇条書き記号や Markdown 太字などを除去
    const line = rawLine
      .trim()
      .replace(/^[-*•・]\s*/, "")
      .replace(/\*\*/g, "")
      .trim();
    if (!line) continue;

    const match = line.match(/^[\[(]?(\d{1,2}:\d{2}(?::\d{2})?)[\])]?\s*(?:[-–—:：|｜]\s*)?(.+)$/);
    if (!match) continue;

    const normalizedTime = normalizeTimestampString(match[1]);
    if (!normalizedTime) continue;

    let body = match[2].trim();
    if (!body) continue;

    let kind: RecordingTimestampKind = "song";
    if (/^[\[【(]?(?:コメント|指導|メモ|指摘|💬)[\]】)]?\s*/i.test(body)) {
      kind = "comment";
      body = body.replace(/^[\[【(]?(?:コメント|指導|メモ|指摘|💬)[\]】)]?\s*/i, "").trim();
    } else if (/^[\[【(]?(?:その他|進行|休憩|連絡|📌)[\]】)]?\s*/i.test(body)) {
      kind = "other";
      body = body.replace(/^[\[【(]?(?:その他|進行|休憩|連絡|📌)[\]】)]?\s*/i, "").trim();
    } else if (/^[\[【(]?(?:曲|演奏|🎵)[\]】)]?\s*/i.test(body)) {
      kind = "song";
      body = body.replace(/^[\[【(]?(?:曲|演奏|🎵)[\]】)]?\s*/i, "").trim();
    }

    // "｜" または " | " または " ／ " で曲名とコメントを分離
    let title = body;
    let comment = "";
    const sepMatch = body.match(/^(.+?)\s*(?:｜|\||／)\s*(.+)$/);
    if (sepMatch) {
      title = sepMatch[1].trim();
      comment = sepMatch[2].trim();
    }

    if (!title) continue;

    results.push({
      time: normalizedTime,
      title,
      ...(comment ? { comment } : {}),
      kind,
      videoIndex: defaultVideoIndex,
    });
  }

  return sortTimestamps(results);
}

/**
 * YouTube 概要欄のチャプター形式にフォーマットする
 * ※ YouTube のチャプター機能を有効にするには先頭に 0:00（または 00:00）が必要
 */
export function formatForYouTubeDescription(
  items: RecordingTimestamp[],
  videoIndex?: number
): string {
  const filtered =
    typeof videoIndex === "number"
      ? items.filter((item) => (item.videoIndex ?? 0) === videoIndex)
      : items;

  const sorted = sortTimestamps(filtered).filter(
    (item) => parseTimestampToSeconds(item.time) !== null && item.title.trim().length > 0
  );

  if (sorted.length === 0) return "";

  const lines: string[] = [];
  const firstSec = parseTimestampToSeconds(sorted[0].time) ?? 0;
  if (firstSec > 0) {
    lines.push("00:00 開始");
  }

  for (const item of sorted) {
    const normTime = normalizeTimestampString(item.time) || item.time;
    const prefix = item.kind === "comment" ? "💬 " : "";
    const commentPart = item.comment?.trim() ? `｜${item.comment.trim()}` : "";
    lines.push(`${normTime} ${prefix}${item.title.trim()}${commentPart}`);
  }

  return lines.join("\n");
}

/**
 * Google AI Pro（Gemini アプリ / NotebookLM）や ChatGPT へコピペして使えるプロンプトを生成する
 */
export function buildExternalAiPrompt(params: {
  title?: string;
  youtubeUrl?: string;
  setlistSongs?: string[];
  transcript?: string;
}): string {
  const setlistBlock =
    params.setlistSongs && params.setlistSongs.length > 0
      ? `【当日の演奏予定曲（セットリスト）】\n${params.setlistSongs.map((s) => `- ${s}`).join("\n")}\n\n`
      : "";

  const normalizedTranscript = params.transcript ? normalizeTranscriptText(params.transcript) : "";
  const urlBlock = params.youtubeUrl?.trim()
    ? `【対象YouTube動画】\n${params.youtubeUrl.trim()}\n\n`
    : "";

  const sourceBlock = normalizedTranscript
    ? `【文字起こしデータ】\n${normalizedTranscript}`
    : params.youtubeUrl?.trim()
    ? `【解析対象】\n上記のYouTube動画（音声・字幕・内容）をもとにタイムスタンプを作成してください。\n※限定公開などで動画を直接読み込めない場合は、この下にYouTubeの「文字起こし」を追記してください。`
    : `【文字起こしデータ】\n（ここにYouTubeの文字起こしを貼り付けてください）`;

  return (
    `あなたはビッグバンド（ジャズオーケストラ）の練習記録アシスタントです。\n` +
    `以下の練習動画から、メンバーが見返しやすい「YouTubeチャプター用タイムスタンプ」を作成してください。\n\n` +
    (params.title ? `【動画タイトル】\n${params.title}\n\n` : "") +
    urlBlock +
    setlistBlock +
    `【出力ルール】\n` +
    `1. 1行につき「mm:ss 項目名｜コメント要約」の形式で出力してください（1時間以上は h:mm:ss）。\n` +
    `2. 曲の練習開始には先頭に [曲]、指導・指摘・アドバイスには [コメント]、進行・休憩などには [その他] を付けてください。\n` +
    `3. 英語曲名やジャズ用語が字幕で誤変換されている場合は、セットリストの正式曲名に補正してください。\n` +
    `4. コメント要約には「どのパートへ」「どのセクション／小節で」「何を直すか」を簡潔にまとめてください。\n` +
    `5. 余計な前置きや説明文は書かず、タイムスタンプ行のみを時系列順に出力してください。\n\n` +
    `【出力例】\n` +
    `00:00 [その他] 開始・チューニング\n` +
    `05:12 [曲] Sing, Sing, Sing｜全体通し（テンポ確認）\n` +
    `11:40 [コメント] Sing, Sing, Sing｜Tp・Saxのバランス調整、Dセクションのアウフタクトを揃える\n\n` +
    sourceBlock
  );
}

/**
 * 種別ラベルを取得する
 */
export function getTimestampKindLabel(kind?: RecordingTimestampKind): string {
  switch (kind) {
    case "song":
      return "曲";
    case "comment":
      return "コメント";
    default:
      return "その他";
  }
}
