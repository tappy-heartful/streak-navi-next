import { NextRequest, NextResponse } from "next/server";
import { adminAuth } from "@/src/lib/firebase-admin";
import { RecordingTimestamp, RecordingTimestampKind } from "@/src/lib/firestore/types";
import {
  normalizeTimestampString,
  normalizeTranscriptText,
  sortTimestamps,
} from "@/src/features/recording/lib/timestamp-utils";
import { extractSafeYouTubeId } from "@/src/features/recording/lib/recording-search-engine";
import { fetchYouTubeTranscriptBestEffort } from "@/src/features/recording/lib/youtube-transcript-fetcher";

export const dynamic = "force-dynamic";

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const MAX_TRANSCRIPT_CHARS = 250_000;

interface GenerateRequestBody {
  transcript?: string;
  youtubeUrl?: string;
  recordingTitle?: string;
  setlistSongs?: string[];
  videoIndex?: number;
}

interface RawGeminiTimestamp {
  time?: unknown;
  title?: unknown;
  comment?: unknown;
  kind?: unknown;
}

async function callGeminiWithRetry(
  endpoint: string,
  payload: Record<string, unknown>
): Promise<Response> {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  // 一時的な高負荷(503)の場合は1.2秒後に1回リトライ
  if (res.status === 503) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    return fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  }
  return res;
}

/**
 * POST /api/recording/generate-timestamps
 * Google Gemini API を用いて YouTube の文字起こし／字幕／動画から
 * 練習動画のタイムスタンプ（曲名＋指導コメント要約）を自動生成する
 */
export async function POST(req: NextRequest) {
  try {
    // 1. Firebase Auth ID トークン検証（ログイン済みメンバーのみ実行可能）
    const authHeader = req.headers.get("authorization") || "";
    const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!idToken) {
      return NextResponse.json(
        { error: "認証が必要です。ログインし直してからお試しください。" },
        { status: 401 }
      );
    }

    try {
      await adminAuth.verifyIdToken(idToken);
    } catch {
      return NextResponse.json(
        { error: "認証トークンが無効または期限切れです。ページを再読み込みしてください。" },
        { status: 401 }
      );
    }

    // 2. Gemini API キー確認（Groq は使用しない）
    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json(
        {
          code: "GEMINI_API_KEY_NOT_CONFIGURED",
          error:
            "Gemini API キー（GEMINI_API_KEY）が未設定のため自動生成できません。「プロンプトをコピーして Gemini を開く」から Google AI Pro で作成することもできます。",
        },
        { status: 503 }
      );
    }

    // 3. リクエストボディ取得
    let body: GenerateRequestBody;
    try {
      body = (await req.json()) as GenerateRequestBody;
    } catch {
      return NextResponse.json({ error: "リクエスト形式が正しくありません。" }, { status: 400 });
    }

    const rawTranscript = typeof body.transcript === "string" ? body.transcript.trim() : "";
    const youtubeUrl = typeof body.youtubeUrl === "string" ? body.youtubeUrl.trim() : "";
    const recordingTitle = typeof body.recordingTitle === "string" ? body.recordingTitle.trim() : "";
    const setlistSongs = Array.isArray(body.setlistSongs)
      ? body.setlistSongs.filter((s): s is string => typeof s === "string" && s.trim().length > 0)
      : [];
    const videoIndex =
      typeof body.videoIndex === "number" && Number.isInteger(body.videoIndex) && body.videoIndex >= 0
        ? body.videoIndex
        : 0;

    // 4. 文字起こしの準備（入力優先 → YouTube字幕自動取得 → 公開動画ならGemini直接動画解析）
    let transcriptSource: "input" | "youtube" | "youtube_video" = "input";
    let normalizedTranscript = normalizeTranscriptText(rawTranscript);
    let directYoutubeUri = "";

    if (!normalizedTranscript && youtubeUrl) {
      const fetched = await fetchYouTubeTranscriptBestEffort(youtubeUrl);
      if (fetched) {
        normalizedTranscript = fetched;
        transcriptSource = "youtube";
      } else {
        const videoId = extractSafeYouTubeId(youtubeUrl);
        if (videoId) {
          directYoutubeUri = `https://www.youtube.com/watch?v=${videoId}`;
          transcriptSource = "youtube_video";
        } else {
          return NextResponse.json(
            { error: "有効なYouTube URL、または文字起こしテキストを入力してください。" },
            { status: 400 }
          );
        }
      }
    }

    if (!normalizedTranscript && !directYoutubeUri) {
      return NextResponse.json(
        {
          error:
            "文字起こしテキストを入力するか、YouTube URLを入力してから実行してください。",
        },
        { status: 400 }
      );
    }

    const truncatedTranscript =
      normalizedTranscript.length > MAX_TRANSCRIPT_CHARS
        ? normalizedTranscript.slice(0, MAX_TRANSCRIPT_CHARS) + "\n...(長すぎるため以降を省略)"
        : normalizedTranscript;

    // 5. Gemini API 呼び出し（Structured JSON Output）
    const model = (process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
    const setlistInstruction =
      setlistSongs.length > 0
        ? `【当日の演奏予定曲（セットリスト）】\n${setlistSongs.map((s) => `- ${s}`).join("\n")}\n` +
          `※字幕や音声では英語曲名・ジャズ用語がカタカナや別単語に誤認識されやすいため、上記セットリストと照合して正式な曲名に補正してください。\n\n`
        : "";

    const baseRules =
      `あなたは社会人ビッグバンド（ジャズオーケストラ）の練習アーカイブ整理アシスタントです。\n` +
      `以下のYouTube練習動画から、メンバーが見返しやすいタイムスタンプ一覧（曲の切り替わり＋指導・修正コメント要約）を抽出してください。\n\n` +
      (recordingTitle ? `【動画タイトル】\n${recordingTitle}\n\n` : "") +
      setlistInstruction +
      `【抽出ルール】\n` +
      `1. 時刻(time)は必ず動画内の正確な時刻を使い、"mm:ss" または "h:mm:ss" 形式で返してください。\n` +
      `2. kind は以下の基準で分類してください：\n` +
      `   - "song": 新しい曲の練習・通しが始まるタイミング（title に正式な曲名を入れる）\n` +
      `   - "comment": 曲の途中で止めて行う重要な指導・バランス調整・小節指定のアドバイス（title に対象の曲名または対象パートを入れ、comment に修正ポイントを簡潔に要約）\n` +
      `   - "other": チューニング、挨拶、休憩、連絡事項など\n` +
      `3. 演奏直後の短い感想や指導は、直前の "song" の comment にまとめても構いません。重要な指導が別時刻にまとまっている場合は "comment" として独立したタイムスタンプにしてください。\n` +
      `4. 雑談や無関係な細切れ発言は省き、見返しに価値のある項目だけを時系列順（最大50件程度）に整理してください。\n` +
      `5. comment は日本語で簡潔に（1〜2文、どのパート・どの箇所・どう直すかが分かるように）まとめてください。\n`;

    const parts: Record<string, unknown>[] = directYoutubeUri
      ? [
          { fileData: { fileUri: directYoutubeUri } },
          { text: baseRules },
        ]
      : [
          {
            text: `${baseRules}\n【文字起こしデータ】\n${truncatedTranscript}`,
          },
        ];

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const geminiRes = await callGeminiWithRetry(endpoint, {
      contents: [{ role: "user", parts }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            timestamps: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  time: { type: "STRING" },
                  title: { type: "STRING" },
                  comment: { type: "STRING" },
                  kind: {
                    type: "STRING",
                    enum: ["song", "comment", "other"],
                  },
                },
                required: ["time", "title", "kind"],
              },
            },
          },
          required: ["timestamps"],
        },
      },
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      console.error(`[generate-timestamps] Gemini API error (${geminiRes.status}):`, errText);

      // 限定公開動画で字幕自動取得も直接動画解析もできなかった場合
      if (directYoutubeUri && (geminiRes.status === 400 || geminiRes.status === 403 || geminiRes.status === 404)) {
        return NextResponse.json(
          {
            code: "TRANSCRIPT_FETCH_FAILED",
            error:
              "このYouTube動画から字幕を自動取得できませんでした（限定公開動画や字幕未生成の可能性があります）。YouTube動画ページの「もっと見る」→「文字起こしを表示」からコピーして下のテキスト欄に貼り付けるか、.srt / .vtt ファイルを読み込んで再度お試しください。",
          },
          { status: 422 }
        );
      }

      if (geminiRes.status === 429) {
        return NextResponse.json(
          { error: "Gemini API の利用上限（レート制限）に達しました。少し時間をおいて再度お試しください。" },
          { status: 429 }
        );
      }
      if (geminiRes.status === 503) {
        return NextResponse.json(
          { error: "現在 Gemini API が一時的に混雑しています。数秒おいてもう一度お試しください。" },
          { status: 503 }
        );
      }
      if (geminiRes.status === 400 || geminiRes.status === 403) {
        return NextResponse.json(
          { error: "Gemini API キーが無効、または指定モデルにアクセスできません。設定を確認してください。" },
          { status: 502 }
        );
      }
      return NextResponse.json(
        { error: "AIによるタイムスタンプ生成に失敗しました。時間をおいて再度お試しください。" },
        { status: 502 }
      );
    }

    const geminiJson = (await geminiRes.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = geminiJson.candidates?.[0]?.content?.parts?.[0]?.text || "";
    if (!rawText) {
      return NextResponse.json(
        { error: "AIから有効な応答が返されませんでした。文字起こしの内容を確認してください。" },
        { status: 502 }
      );
    }

    let parsedJson: { timestamps?: RawGeminiTimestamp[] };
    try {
      parsedJson = JSON.parse(rawText) as { timestamps?: RawGeminiTimestamp[] };
    } catch {
      console.error("[generate-timestamps] Failed to parse Gemini JSON:", rawText.slice(0, 500));
      return NextResponse.json(
        { error: "AIの出力解析に失敗しました。再度お試しください。" },
        { status: 502 }
      );
    }

    const rawList = Array.isArray(parsedJson.timestamps) ? parsedJson.timestamps : [];
    const normalizedList: RecordingTimestamp[] = sortTimestamps(
      rawList
        .map((item): RecordingTimestamp | null => {
          const cleanedTime =
            typeof item.time === "string"
              ? item.time.trim().replace(/[.,]\d+$/, "")
              : "";
          const normTime = normalizeTimestampString(cleanedTime);
          const title = typeof item.title === "string" ? item.title.trim() : "";
          const comment = typeof item.comment === "string" ? item.comment.trim() : "";
          const kind: RecordingTimestampKind =
            item.kind === "comment" || item.kind === "other" ? item.kind : "song";

          if (!normTime || !title) return null;
          return {
            time: normTime,
            title,
            ...(comment ? { comment } : {}),
            kind,
            videoIndex,
          };
        })
        .filter((item): item is RecordingTimestamp => item !== null)
    );

    if (normalizedList.length === 0) {
      return NextResponse.json(
        {
          error:
            "文字起こしから有効なタイムスタンプを抽出できませんでした。時刻（例: 05:12）が含まれた文字起こしデータを入力してください。",
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      timestamps: normalizedList,
      transcriptSource,
      model,
    });
  } catch (err) {
    console.error("[generate-timestamps] Unexpected error:", err);
    return NextResponse.json(
      { error: "サーバーエラーが発生しました。時間をおいて再度お試しください。" },
      { status: 500 }
    );
  }
}
