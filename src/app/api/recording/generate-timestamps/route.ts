import { NextRequest, NextResponse } from "next/server";
import { adminAuth } from "@/src/lib/firebase-admin";
import { RecordingTimestamp, RecordingTimestampKind } from "@/src/lib/firestore/types";
import {
  normalizeTimestampString,
  normalizeTranscriptText,
  sortTimestamps,
} from "@/src/features/recording/lib/timestamp-utils";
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

/**
 * POST /api/recording/generate-timestamps
 * Google Gemini API を用いて YouTube の文字起こし／字幕テキストから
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
            "Gemini API キー（GEMINI_API_KEY）が未設定のため自動生成できません。「外部AI用プロンプトをコピー」ボタンから Gemini / ChatGPT に貼り付けて作成することもできます。",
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

    // 4. 文字起こしの準備（入力優先、空なら YouTube URL からベストエフォート取得）
    let transcriptSource: "input" | "youtube" = "input";
    let normalizedTranscript = normalizeTranscriptText(rawTranscript);

    if (!normalizedTranscript && youtubeUrl) {
      const fetched = await fetchYouTubeTranscriptBestEffort(youtubeUrl);
      if (fetched) {
        normalizedTranscript = fetched;
        transcriptSource = "youtube";
      } else {
        return NextResponse.json(
          {
            code: "TRANSCRIPT_FETCH_FAILED",
            error:
              "YouTubeから字幕を自動取得できませんでした（限定公開動画や配信直後の字幕生成待ちの場合があります）。YouTubeの「文字起こし」をコピーして下のテキスト欄に貼り付けるか、.srt / .vtt ファイルを読み込んでお試しください。",
          },
          { status: 422 }
        );
      }
    }

    if (!normalizedTranscript) {
      return NextResponse.json(
        {
          error:
            "文字起こしテキストを入力するか、字幕付きのYouTube URLを入力してから実行してください。",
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
          `※字幕では英語曲名やジャズ用語がカタカナや別単語に誤変換されやすいため、上記セットリストと照合して正式な曲名に補正してください。\n\n`
        : "";

    const prompt =
      `あなたは社会人ビッグバンド（ジャズオーケストラ）の練習アーカイブ整理アシスタントです。\n` +
      `以下のYouTube練習動画の文字起こしから、メンバーが見返しやすいタイムスタンプ一覧（曲の切り替わり＋指導・修正コメント要約）を抽出してください。\n\n` +
      (recordingTitle ? `【動画タイトル】\n${recordingTitle}\n\n` : "") +
      setlistInstruction +
      `【抽出ルール】\n` +
      `1. 時刻(time)は必ず文字起こしに実際に登場する時刻を使い、"mm:ss" または "h:mm:ss" 形式で返してください。\n` +
      `2. kind は以下の基準で分類してください：\n` +
      `   - "song": 新しい曲の練習・通しが始まるタイミング（title に正式な曲名を入れる）\n` +
      `   - "comment": 曲の途中で止めて行う重要な指導・バランス調整・小節指定のアドバイス（title に対象の曲名または対象パートを入れ、comment に修正ポイントを簡潔に要約）\n` +
      `   - "other": チューニング、挨拶、休憩、連絡事項など\n` +
      `3. 演奏直後の短い感想や指導は、直前の "song" の comment にまとめても構いません。重要な指導が別時刻にまとまっている場合は "comment" として独立したタイムスタンプにしてください。\n` +
      `4. 雑談や無関係な細切れ発言は省き、見返しに価値のある項目だけを時系列順（最大50件程度）に整理してください。\n` +
      `5. comment は日本語で簡潔に（1〜2文、どのパート・どの箇所・どう直すかが分かるように）まとめてください。\n\n` +
      `【文字起こしデータ】\n` +
      truncatedTranscript;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const geminiRes = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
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
      }),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      console.error(`[generate-timestamps] Gemini API error (${geminiRes.status}):`, errText);
      if (geminiRes.status === 429) {
        return NextResponse.json(
          { error: "Gemini API の利用上限（レート制限）に達しました。少し時間をおいて再度お試しください。" },
          { status: 429 }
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
          const normTime =
            typeof item.time === "string" ? normalizeTimestampString(item.time) : null;
          const title = typeof item.title === "string" ? item.title.trim() : "";
          const comment = typeof item.comment === "string" ? item.comment.trim() : "";
          const kind: RecordingTimestampKind =
            item.kind === "song" || item.kind === "comment" || item.kind === "other"
              ? item.kind
              : "song";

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
