import { describe, it, expect } from "vitest";
import {
  buildExternalAiPrompt,
  formatForYouTubeDescription,
  formatSecondsToTimestamp,
  normalizeTimestampString,
  normalizeTranscriptText,
  parseTimestampToSeconds,
  parseTimestampsFromText,
  sortTimestamps,
} from "./timestamp-utils";
import { extractSafeYouTubeId, recordingFilterFn } from "./recording-search-engine";
import { parseYouTubeCaptionBody } from "./youtube-transcript-fetcher";
import { Recording } from "@/src/lib/firestore/types";

describe("timestamp-utils（YouTubeタイムスタンプ・字幕処理）", () => {
  it("mm:ss / h:mm:ss を秒数と正規化文字列へ相互変換できる", () => {
    expect(parseTimestampToSeconds("0:00")).toBe(0);
    expect(parseTimestampToSeconds("5:12")).toBe(312);
    expect(parseTimestampToSeconds("1:05:20")).toBe(3920);
    expect(parseTimestampToSeconds("12:60")).toBeNull();
    expect(parseTimestampToSeconds("invalid")).toBeNull();

    expect(formatSecondsToTimestamp(312)).toBe("05:12");
    expect(formatSecondsToTimestamp(3920)).toBe("1:05:20");
    expect(normalizeTimestampString("5:09")).toBe("05:09");
  });

  it("YouTube文字起こし(2行形式)やSRT/VTTを [mm:ss] 形式へ正規化できる", () => {
    const ytCopy = `05:12\nはいじゃあ次はシングシングシングやります\n1:02:05\nDセクションのトランペット少し強めで`;
    expect(normalizeTranscriptText(ytCopy)).toBe(
      `[05:12] はいじゃあ次はシングシングシングやります\n[1:02:05] Dセクションのトランペット少し強めで`
    );

    const srt = `1\n00:05:12,000 --> 00:05:15,500\n次はキャラバンやります\n\n2\n00:12:30,100 --> 00:12:34,000\nリズム隊もう少しタイトに`;
    expect(normalizeTranscriptText(srt)).toBe(
      `[05:12] 次はキャラバンやります\n[12:30] リズム隊もう少しタイトに`
    );
  });

  it("AI出力やYouTube概要欄テキストから種別・曲名・コメントを一括パースできる", () => {
    const raw = [
      "- **05:12** [曲] Sing, Sing, Sing｜全体通し",
      "00:00 [その他] チューニング・開始",
      "12:40 [コメント] Sing, Sing, Sing｜TpとSaxのバランス調整",
    ].join("\n");

    const parsed = parseTimestampsFromText(raw);
    expect(parsed).toEqual([
      { time: "00:00", title: "チューニング・開始", kind: "other", videoIndex: 0 },
      { time: "05:12", title: "Sing, Sing, Sing", comment: "全体通し", kind: "song", videoIndex: 0 },
      {
        time: "12:40",
        title: "Sing, Sing, Sing",
        comment: "TpとSaxのバランス調整",
        kind: "comment",
        videoIndex: 0,
      },
    ]);
  });

  it("YouTube概要欄フォーマット時に先頭が00:00でなければ自動で00:00開始を補完する", () => {
    const formatted = formatForYouTubeDescription(
      sortTimestamps([
        { time: "12:40", title: "Sing, Sing, Sing", comment: "Tpバランス調整", kind: "comment" },
        { time: "05:12", title: "Sing, Sing, Sing", kind: "song" },
      ])
    );

    expect(formatted).toBe(
      `00:00 開始\n05:12 Sing, Sing, Sing\n12:40 💬 Sing, Sing, Sing｜Tpバランス調整`
    );
  });

  it("外部AI用プロンプトにYouTube URL・セットリスト曲名・正規化済み文字起こしが含まれる", () => {
    const promptWithTranscript = buildExternalAiPrompt({
      title: "第5回リハ 全体録画",
      youtubeUrl: "https://www.youtube.com/live/dQw4w9WgXcQ",
      setlistSongs: ["Sing, Sing, Sing", "Caravan"],
      transcript: "05:12\nキャラバンやります",
    });

    expect(promptWithTranscript).toContain("第5回リハ 全体録画");
    expect(promptWithTranscript).toContain("https://www.youtube.com/live/dQw4w9WgXcQ");
    expect(promptWithTranscript).toContain("- Sing, Sing, Sing");
    expect(promptWithTranscript).toContain("- Caravan");
    expect(promptWithTranscript).toContain("[05:12] キャラバンやります");

    const promptUrlOnly = buildExternalAiPrompt({
      youtubeUrl: "https://www.youtube.com/live/dQw4w9WgXcQ",
      setlistSongs: ["Caravan"],
    });
    expect(promptUrlOnly).toContain("上記のYouTube動画（音声・字幕・内容）をもとにタイムスタンプを作成");
  });

  it("YouTubeライブURLを認識し、タイムスタンプの曲名・コメントでも録音検索にヒットする", () => {
    expect(extractSafeYouTubeId("https://www.youtube.com/live/dQw4w9WgXcQ?si=test")).toBe(
      "dQw4w9WgXcQ"
    );

    const rec: Recording = {
      id: "r1",
      title: "2026 第5回リハ",
      date: "2026.12.20",
      category: "video",
      youtubeUrls: ["https://www.youtube.com/live/dQw4w9WgXcQ"],
      youtubeTimestamps: [
        { time: "05:12", title: "Caravan", comment: "Saxのアーティキュレーション確認", kind: "song" },
      ],
    };

    expect(
      recordingFilterFn(rec, { search: "caravan", category: "", sourceType: "", sort: "date-desc" })
    ).toBe(true);
    expect(
      recordingFilterFn(rec, {
        search: "アーティキュレーション",
        category: "",
        sourceType: "",
        sort: "date-desc",
      })
    ).toBe(true);
  });

  it("YouTube timedtext の format3 XML / 旧XML / JSON3 をすべてパースできる", () => {
    const format3Xml = `<?xml version="1.0" encoding="utf-8" ?><timedtext format="3"><body><p t="18640" d="3240"><s>チューニング</s> <s>始めます</s></p><p t="312000" d="4000">Sing &amp; Swing</p></body></timedtext>`;
    expect(parseYouTubeCaptionBody(format3Xml)).toBe(
      `[00:18] チューニング 始めます\n[05:12] Sing & Swing`
    );

    const legacyXml = `<transcript><text start="65.2" dur="2.1">次はキャラバン</text></transcript>`;
    expect(parseYouTubeCaptionBody(legacyXml)).toBe(`[01:05] 次はキャラバン`);

    const json3 = JSON.stringify({
      events: [{ tStartMs: 125000, segs: [{ utf8: "トランペット" }, { utf8: "強めで" }] }],
    });
    expect(parseYouTubeCaptionBody(json3)).toBe(`[02:05] トランペット強めで`);
  });
});
