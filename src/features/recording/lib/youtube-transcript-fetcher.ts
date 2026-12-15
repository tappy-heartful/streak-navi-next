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
 * YouTube の timedtext レスポンス（JSON3 / format="3" XML <p t="..."> / 旧XML <text start="...">）を
 * `[mm:ss] テキスト` 形式へパースする純粋関数
 */
export function parseYouTubeCaptionBody(rawBody: string): string | null {
  const body = (rawBody || "").trim();
  if (!body) return null;

  // 1. JSON3 形式: { events: [{ tStartMs, segs: [{ utf8 }] }] }
  if (body.startsWith("{")) {
    try {
      const json = JSON.parse(body) as {
        events?: Array<{ tStartMs?: number; segs?: Array<{ utf8?: string }> }>;
      };
      const lines: string[] = [];
      for (const ev of json.events || []) {
        if (typeof ev.tStartMs !== "number" || !Array.isArray(ev.segs)) continue;
        const text = ev.segs
          .map((s) => s.utf8 || "")
          .join("")
          .replace(/\s+/g, " ")
          .trim();
        if (text && text !== "\n") {
          lines.push(`[${formatSecondsToTimestamp(ev.tStartMs / 1000)}] ${text}`);
        }
      }
      if (lines.length > 0) return lines.join("\n");
    } catch {
      // JSON パース失敗時は XML 解析へフォールバック
    }
  }

  // 2. timedtext format="3" XML 形式: <p t="18640" d="3240">...</p> (t はミリ秒)
  const format3Lines: string[] = [];
  const pRegex = /<p\s+[^>]*\bt="(\d+)"[^>]*>([\s\S]*?)<\/p>/g;
  let pMatch: RegExpExecArray | null;
  while ((pMatch = pRegex.exec(body)) !== null) {
    const startMs = Number(pMatch[1]);
    const text = decodeHtmlEntities(pMatch[2].replace(/<[^>]+>/g, ""));
    if (!Number.isNaN(startMs) && text) {
      format3Lines.push(`[${formatSecondsToTimestamp(startMs / 1000)}] ${text}`);
    }
  }
  if (format3Lines.length > 0) {
    return format3Lines.join("\n");
  }

  // 3. 旧 XML 形式: <text start="18.64" dur="3.24">...</text> (start は秒)
  const legacyLines: string[] = [];
  const textRegex = /<text\s+[^>]*\bstart="([\d.]+)"[^>]*>([\s\S]*?)<\/text>/g;
  let tMatch: RegExpExecArray | null;
  while ((tMatch = textRegex.exec(body)) !== null) {
    const startSec = Number(tMatch[1]);
    const text = decodeHtmlEntities(tMatch[2].replace(/<[^>]+>/g, ""));
    if (!Number.isNaN(startSec) && text) {
      legacyLines.push(`[${formatSecondsToTimestamp(startSec)}] ${text}`);
    }
  }
  return legacyLines.length > 0 ? legacyLines.join("\n") : null;
}

function selectPreferredTrack(tracks: CaptionTrack[]): CaptionTrack | null {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;
  return (
    tracks.find((t) => t.languageCode === "ja" && t.kind !== "asr") ||
    tracks.find((t) => t.languageCode === "ja") ||
    tracks.find((t) => t.languageCode?.startsWith("ja")) ||
    tracks.find((t) => t.languageCode?.startsWith("en")) ||
    tracks[0] ||
    null
  );
}

async function fetchCaptionTracksViaInnerTube(videoId: string): Promise<CaptionTrack[]> {
  try {
    const res = await fetch("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "com.google.android.youtube/20.10.38 (Linux; U; Android 14)",
      },
      body: JSON.stringify({
        context: {
          client: {
            clientName: "ANDROID",
            clientVersion: "20.10.38",
            hl: "ja",
          },
        },
        videoId,
      }),
      cache: "no-store",
    });

    if (!res.ok) return [];
    const data = (await res.json()) as {
      captions?: {
        playerCaptionsTracklistRenderer?: {
          captionTracks?: CaptionTrack[];
        };
      };
    };
    return data.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
  } catch (err) {
    console.warn("[fetchCaptionTracksViaInnerTube] failed:", err);
    return [];
  }
}

async function fetchCaptionTracksViaWatchHtml(videoId: string): Promise<CaptionTrack[]> {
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

    if (!pageRes.ok) return [];
    const html = await pageRes.text();
    const captionMatch = html.match(/"captionTracks"\s*:\s*(\[[\s\S]*?\])\s*,\s*"/);
    if (!captionMatch) return [];
    const tracks = JSON.parse(captionMatch[1]) as CaptionTrack[];
    return Array.isArray(tracks) ? tracks : [];
  } catch (err) {
    console.warn("[fetchCaptionTracksViaWatchHtml] failed:", err);
    return [];
  }
}

/**
 * YouTube の動画から字幕トラック（日本語優先）をベストエフォートで取得する
 * InnerTube ANDROID API → watch HTML の順で試行し、JSON3 / format="3" XML / 旧XML すべてに対応
 */
export async function fetchYouTubeTranscriptBestEffort(
  youtubeUrl: string
): Promise<string | null> {
  const videoId = extractSafeYouTubeId(youtubeUrl);
  if (!videoId) return null;

  try {
    let tracks = await fetchCaptionTracksViaInnerTube(videoId);
    if (tracks.length === 0) {
      tracks = await fetchCaptionTracksViaWatchHtml(videoId);
    }

    const selected = selectPreferredTrack(tracks);
    if (!selected?.baseUrl) return null;

    const captionRes = await fetch(selected.baseUrl, { cache: "no-store" });
    if (!captionRes.ok) return null;
    const rawBody = await captionRes.text();
    return parseYouTubeCaptionBody(rawBody);
  } catch (err) {
    console.warn("[fetchYouTubeTranscriptBestEffort] failed:", err);
    return null;
  }
}
