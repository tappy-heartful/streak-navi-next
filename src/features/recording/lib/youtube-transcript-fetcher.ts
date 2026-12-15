import "server-only";
import { formatSecondsToTimestamp } from "./timestamp-utils";
import { extractSafeYouTubeId } from "./recording-search-engine";

interface CaptionTrack {
  baseUrl?: string;
  languageCode?: string;
  kind?: string;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * YouTube の動画ページから字幕トラック（日本語優先）をベストエフォートで取得する
 * 限定公開やクラウドIP制限・字幕未生成時は null を返す
 */
export async function fetchYouTubeTranscriptBestEffort(
  youtubeUrl: string
): Promise<string | null> {
  const videoId = extractSafeYouTubeId(youtubeUrl);
  if (!videoId) return null;

  try {
    const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=ja`;
    const pageRes = await fetch(watchUrl, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      },
      cache: "no-store",
    });

    if (!pageRes.ok) return null;
    const html = await pageRes.text();

    const captionMatch = html.match(/"captionTracks"\s*:\s*(\[[\s\S]*?\])\s*,\s*"/);
    if (!captionMatch) return null;

    let tracks: CaptionTrack[] = [];
    try {
      tracks = JSON.parse(captionMatch[1]) as CaptionTrack[];
    } catch {
      return null;
    }

    if (!Array.isArray(tracks) || tracks.length === 0) return null;

    // 日本語（手動→自動）→ 英語 → 先頭トラックの順で優先選択
    const selected =
      tracks.find((t) => t.languageCode === "ja" && t.kind !== "asr") ||
      tracks.find((t) => t.languageCode === "ja") ||
      tracks.find((t) => t.languageCode?.startsWith("ja")) ||
      tracks.find((t) => t.languageCode?.startsWith("en")) ||
      tracks[0];

    if (!selected?.baseUrl) return null;

    const captionRes = await fetch(selected.baseUrl, { cache: "no-store" });
    if (!captionRes.ok) return null;
    const xml = await captionRes.text();

    const lines: string[] = [];
    const cueRegex = /<text\s+[^>]*start="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g;
    let m: RegExpExecArray | null;
    while ((m = cueRegex.exec(xml)) !== null) {
      const startSec = Number(m[1]);
      const text = decodeHtmlEntities(m[2].replace(/<[^>]+>/g, ""));
      if (!Number.isNaN(startSec) && text) {
        lines.push(`[${formatSecondsToTimestamp(startSec)}] ${text}`);
      }
    }

    return lines.length > 0 ? lines.join("\n") : null;
  } catch (err) {
    console.warn("[fetchYouTubeTranscriptBestEffort] failed:", err);
    return null;
  }
}
