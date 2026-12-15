"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { auth } from "@/src/lib/firebase";
import { RecordingTimestamp, RecordingTimestampKind } from "@/src/lib/firestore/types";
import {
  buildExternalAiPrompt,
  formatForYouTubeDescription,
  formatSecondsToTimestamp,
  parseTimestampToSeconds,
  parseTimestampsFromText,
  sortTimestamps,
} from "@/src/features/recording/lib/timestamp-utils";
import { showDialog } from "@/src/lib/functions";
import styles from "./RecordingTimestampsEditor.module.css";

interface Props {
  timestamps: RecordingTimestamp[];
  onChange: (next: RecordingTimestamp[]) => void;
  youtubeUrls: string[];
  recordingTitle: string;
  setlistSongs: string[];
}

type ToolTab = "ai" | "paste" | "live";

export function RecordingTimestampsEditor({
  timestamps,
  onChange,
  youtubeUrls,
  recordingTitle,
  setlistSongs,
}: Props) {
  const datalistId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [toolsOpen, setToolsOpen] = useState(timestamps.length === 0);
  const [activeTab, setActiveTab] = useState<ToolTab>("ai");

  // AI自動生成用
  const [transcriptText, setTranscriptText] = useState("");
  const [targetVideoIdx, setTargetVideoIdx] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiStatus, setAiStatus] = useState("");

  // 一括取り込み用
  const [bulkText, setBulkText] = useState("");

  // リアルタイム打刻用
  const [liveStartMs, setLiveStartMs] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [customStampLabel, setCustomStampLabel] = useState("");

  const validYoutubeUrls = youtubeUrls.map((u) => u.trim()).filter(Boolean);
  const safeVideoIndex = targetVideoIdx < validYoutubeUrls.length ? targetVideoIdx : 0;

  useEffect(() => {
    if (liveStartMs === null) return;
    const tick = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - liveStartMs) / 1000)));
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [liveStartMs]);

  const handleSubtitleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setTranscriptText(text);
      setAiError("");
      setAiStatus(`「${file.name}」を読み込みました（${text.length.toLocaleString()}文字）。`);
    } catch {
      setAiError("ファイルの読み込みに失敗しました。テキスト形式(.txt/.srt/.vtt)を選択してください。");
    } finally {
      e.target.value = "";
    }
  };

  const applyGeneratedTimestamps = async (
    generated: RecordingTimestamp[],
    sourceLabel: string
  ) => {
    if (generated.length === 0) {
      setAiError("取り込めるタイムスタンプが見つかりませんでした。");
      return;
    }

    if (timestamps.length > 0) {
      const replace = await showDialog(
        `現在 ${timestamps.length} 件のタイムスタンプが入力されています。\n新しく取得した ${generated.length} 件で置き換えますか？\n（「キャンセル」で既存リストに追加します）`
      );
      if (replace) {
        onChange(sortTimestamps(generated));
      } else {
        onChange(sortTimestamps([...timestamps, ...generated]));
      }
    } else {
      onChange(sortTimestamps(generated));
    }

    setAiError("");
    setAiStatus(`${sourceLabel}から ${generated.length} 件のタイムスタンプを取り込みました。`);
  };

  const handleGenerateWithGemini = async () => {
    setAiError("");
    setAiStatus("");

    const primaryYoutubeUrl = validYoutubeUrls[safeVideoIndex] || validYoutubeUrls[0] || "";
    if (!transcriptText.trim() && !primaryYoutubeUrl) {
      setAiError("文字起こしテキストを貼り付けるか、上でYouTube URLを入力してください。");
      return;
    }

    const currentUser = auth.currentUser;
    if (!currentUser) {
      setAiError("ログイン状態を確認できませんでした。ページを再読み込みしてください。");
      return;
    }

    setIsGenerating(true);
    try {
      const idToken = await currentUser.getIdToken();
      const res = await fetch("/api/recording/generate-timestamps", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          transcript: transcriptText,
          youtubeUrl: primaryYoutubeUrl,
          recordingTitle,
          setlistSongs,
          videoIndex: safeVideoIndex,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        timestamps?: RecordingTimestamp[];
        transcriptSource?: "input" | "youtube" | "youtube_video";
        error?: string;
      };

      if (!res.ok || !Array.isArray(data.timestamps)) {
        setAiError(data.error || "AI生成に失敗しました。");
        return;
      }

      const label =
        data.transcriptSource === "youtube_video"
          ? "YouTube動画直接解析＋Gemini AI"
          : data.transcriptSource === "youtube"
          ? "YouTube字幕＋Gemini AI"
          : "Gemini AI";
      await applyGeneratedTimestamps(data.timestamps, label);
    } catch {
      setAiError("通信エラーが発生しました。ネットワーク状態を確認して再度お試しください。");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyExternalPrompt = async (openGeminiApp = false) => {
    const primaryYoutubeUrl = validYoutubeUrls[safeVideoIndex] || validYoutubeUrls[0] || "";
    const prompt = buildExternalAiPrompt({
      title: recordingTitle,
      youtubeUrl: primaryYoutubeUrl,
      setlistSongs,
      transcript: transcriptText,
    });
    try {
      await navigator.clipboard.writeText(prompt);
      setAiError("");
      if (openGeminiApp) {
        window.open("https://gemini.google.com/app", "_blank", "noopener,noreferrer");
        setAiStatus(
          "プロンプトをコピーして Gemini を開きました！貼り付けて生成された結果をコピーし、「クリップボードから一括取り込み」を押してください。"
        );
      } else {
        setAiStatus(
          "外部AI用プロンプトをコピーしました！Gemini や ChatGPT に貼り付けて出力された結果を「クリップボードから一括取り込み」または「一括取り込み」タブから反映できます。"
        );
      }
    } catch {
      setAiError("クリップボードへのコピーに失敗しました。ブラウザの権限をご確認ください。");
    }
  };

  const handleImportFromClipboard = async () => {
    setAiError("");
    setAiStatus("");
    try {
      const text = await navigator.clipboard.readText();
      const parsed = parseTimestampsFromText(text, safeVideoIndex);
      if (parsed.length === 0) {
        setActiveTab("paste");
        setBulkText(text || "");
        setAiError(
          "クリップボードからタイムスタンプ行を自動検出できませんでした。下の「一括取り込み」欄で内容を確認・貼り付けしてください。"
        );
        return;
      }
      await applyGeneratedTimestamps(parsed, "クリップボード（Gemini出力）");
    } catch {
      setActiveTab("paste");
      setAiError(
        "ブラウザ設定によりクリップボードの自動読み取りが許可されませんでした。「一括取り込み」欄へ手動で貼り付けて取り込んでください。"
      );
    }
  };

  const handleBulkImport = async (mode: "append" | "replace") => {
    const parsed = parseTimestampsFromText(bulkText, safeVideoIndex);
    if (parsed.length === 0) {
      setAiError(
        "有効なタイムスタンプ行が見つかりませんでした。「05:12 曲名｜コメント」のような形式で貼り付けてください。"
      );
      return;
    }

    if (mode === "replace") {
      onChange(sortTimestamps(parsed));
    } else {
      onChange(sortTimestamps([...timestamps, ...parsed]));
    }
    setBulkText("");
    setAiError("");
    setAiStatus(`${parsed.length} 件のタイムスタンプを取り込みました。`);
  };

  const handleCopyYouTubeDescription = async () => {
    const text = formatForYouTubeDescription(
      timestamps,
      validYoutubeUrls.length > 1 ? safeVideoIndex : undefined
    );
    if (!text) {
      await showDialog("コピーできる有効なタイムスタンプがありません。", true);
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      await showDialog(
        "YouTube概要欄用のチャプターテキストをコピーしました！\nそのままYouTube動画の説明欄に貼り付けられます。",
        true
      );
    } catch {
      await showDialog("コピーに失敗しました。", true);
    }
  };

  const handleStampNow = (title: string, kind: RecordingTimestampKind) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const sec = liveStartMs !== null ? Math.max(0, Math.floor((Date.now() - liveStartMs) / 1000)) : elapsedSec;
    const nextItem: RecordingTimestamp = {
      time: formatSecondsToTimestamp(sec),
      title: trimmed,
      kind,
      videoIndex: safeVideoIndex,
    };
    onChange(sortTimestamps([...timestamps, nextItem]));
    setAiStatus(`${nextItem.time} 「${trimmed}」を打刻しました。`);
    setAiError("");
  };

  // 個別行操作
  const addEmptyRow = () => {
    onChange([
      ...timestamps,
      { time: "", title: "", comment: "", kind: "song", videoIndex: safeVideoIndex },
    ]);
  };

  const updateRow = (index: number, patch: Partial<RecordingTimestamp>) => {
    onChange(timestamps.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  };

  const removeRow = (index: number) => {
    onChange(timestamps.filter((_, idx) => idx !== index));
  };

  const handleSort = () => {
    onChange(sortTimestamps(timestamps));
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <h4 className={styles.title}>
            <i className="fa-solid fa-clock" /> タイムスタンプ・チャプター
          </h4>
          <span className={styles.countBadge}>{timestamps.length}件</span>
        </div>

        <div className={styles.headerActions}>
          {timestamps.length > 0 && (
            <button
              type="button"
              className={styles.copyDescBtn}
              onClick={handleCopyYouTubeDescription}
            >
              <i className="fa-regular fa-copy" /> YouTube概要欄用コピー
            </button>
          )}
          <button
            type="button"
            className={styles.toggleToolsBtn}
            onClick={() => setToolsOpen((prev) => !prev)}
          >
            <i className={toolsOpen ? "fa-solid fa-chevron-up" : "fa-solid fa-wand-magic-sparkles"} />
            {toolsOpen ? "作成ツールを閉じる" : "AI生成 / 一括 / 打刻"}
          </button>
        </div>
      </div>

      {setlistSongs.length > 0 && (
        <div className={styles.setlistHint}>
          <i className="fa-solid fa-music" style={{ marginTop: "2px" }} />
          <span>
            関連イベントのセットリスト（<strong>{setlistSongs.length}曲</strong>
            ）を連携中：AI生成時の曲名補正・手動入力サジェスト・リアルタイム打刻に使われます。
          </span>
        </div>
      )}

      {toolsOpen && (
        <div className={styles.toolsPanel}>
          <div className={styles.tabBar} role="tablist" aria-label="タイムスタンプ作成ツール">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "ai"}
              className={`${styles.tabBtn} ${activeTab === "ai" ? styles.tabBtnActive : ""}`}
              onClick={() => {
                setActiveTab("ai");
                setAiError("");
              }}
            >
              <i className="fa-solid fa-wand-magic-sparkles" /> AI自動生成
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "paste"}
              className={`${styles.tabBtn} ${activeTab === "paste" ? styles.tabBtnActive : ""}`}
              onClick={() => {
                setActiveTab("paste");
                setAiError("");
              }}
            >
              <i className="fa-solid fa-paste" /> 一括取り込み
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "live"}
              className={`${styles.tabBtn} ${activeTab === "live" ? styles.tabBtnActive : ""}`}
              onClick={() => {
                setActiveTab("live");
                setAiError("");
              }}
            >
              <i className="fa-solid fa-stopwatch" /> リアルタイム打刻
            </button>
          </div>

          {validYoutubeUrls.length > 1 && (
            <div className={styles.fileUploadRow}>
              <label style={{ fontSize: "0.8rem", fontWeight: 600, color: "#334155" }}>
                対象のYouTube動画：
                <select
                  className={styles.videoSelect}
                  style={{ marginLeft: "6px" }}
                  value={safeVideoIndex}
                  onChange={(e) => setTargetVideoIdx(Number(e.target.value))}
                >
                  {validYoutubeUrls.map((_, idx) => (
                    <option key={idx} value={idx}>
                      動画 {idx + 1}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {activeTab === "ai" && (
            <div className={styles.toolBody}>
              <p className={styles.guideText}>
                YouTube動画の「文字起こし」をそのまま貼り付けるか、字幕ファイル（<code>.srt</code> /{" "}
                <code>.vtt</code>）を読み込んで、曲の切り替わりと指導コメントをGemini AIで自動抽出します。
                （※空のまま実行すると、入力済みYouTube URLから字幕の自動取得も試みます）
              </p>

              <div className={styles.fileUploadRow}>
                <button
                  type="button"
                  className={styles.fileBtn}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <i className="fa-solid fa-file-arrow-up" /> 字幕ファイル(.srt/.vtt/.txt)を読込
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".srt,.vtt,.txt,text/plain"
                  className={styles.hiddenFileInput}
                  onChange={handleSubtitleFileChange}
                />
                {transcriptText.trim().length > 0 && (
                  <span className={styles.charCount}>
                    入力中: {transcriptText.trim().length.toLocaleString()}文字
                  </span>
                )}
              </div>

              <textarea
                className={styles.textarea}
                rows={5}
                value={transcriptText}
                onChange={(e) => setTranscriptText(e.target.value)}
                placeholder={
                  "YouTubeの「文字起こしを表示」からコピーした内容をそのまま貼り付けできます\n例:\n05:12\nはいじゃあ次は Sing Sing Sing やります\n11:40\n今のDセクションのトランペットもう少し強めで..."
                }
              />

              <div className={styles.toolActions}>
                <button
                  type="button"
                  className={styles.primaryActionBtn}
                  onClick={handleGenerateWithGemini}
                  disabled={isGenerating}
                >
                  <i className={isGenerating ? "fa-solid fa-spinner fa-spin" : "fa-solid fa-sparkles"} />
                  {isGenerating ? "Gemini APIで解析中..." : "アプリ内でAI自動生成（Gemini API）"}
                </button>
                <button
                  type="button"
                  className={styles.secondaryActionBtn}
                  onClick={() => handleCopyExternalPrompt(false)}
                >
                  <i className="fa-regular fa-copy" /> プロンプトのみコピー
                </button>
              </div>

              {/* Google AI Pro（Gemini Webアプリ / NotebookLM）連携 */}
              <div className={styles.geminiProBox}>
                <div className={styles.geminiProHeader}>
                  <span className={styles.geminiProTitle}>
                    <i className="fa-solid fa-gem" /> Google AI Pro（Gemini アプリ）連携
                  </span>
                  <span className={styles.geminiProBadge}>追加API課金なし・高性能モデル</span>
                </div>
                <p className={styles.geminiProDesc}>
                  契約中の Google AI Pro（Gemini 2.5 Pro）で高精度に生成できます。①プロンプトをコピーしてGeminiを開く → ②貼り付けて結果をコピー → ③下のボタン1タップで自動反映！
                </p>
                <div className={styles.geminiProActions}>
                  <button
                    type="button"
                    className={styles.geminiOpenBtn}
                    onClick={() => handleCopyExternalPrompt(true)}
                  >
                    <i className="fa-solid fa-arrow-up-right-from-square" />
                    プロンプトをコピーして Gemini を開く
                  </button>
                  <button
                    type="button"
                    className={styles.clipboardImportBtn}
                    onClick={handleImportFromClipboard}
                  >
                    <i className="fa-solid fa-clipboard-check" />
                    クリップボードから一括取り込み
                  </button>
                </div>
                <div>
                  <a
                    href="https://notebooklm.google.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.notebookLmLink}
                  >
                    <i className="fa-solid fa-book-open" /> NotebookLM を開く（長尺動画・複数資料のまとめ向け）
                  </a>
                </div>
              </div>
            </div>
          )}

          {activeTab === "paste" && (
            <div className={styles.toolBody}>
              <p className={styles.guideText}>
                YouTube概要欄のチャプターや、ChatGPT / Gemini Web版で作成したタイムスタンプをまとめて貼り付けて取り込めます。
                （「<code>05:12 [曲] 曲名｜コメント</code>」形式に対応）
              </p>

              <textarea
                className={styles.textarea}
                rows={5}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={
                  "00:00 [その他] 開始・チューニング\n05:12 [曲] Sing, Sing, Sing｜全体通し\n11:40 [コメント] Sing, Sing, Sing｜Dセクションのアウフタクトを揃える"
                }
              />

              <div className={styles.toolActions}>
                <button
                  type="button"
                  className={styles.primaryActionBtn}
                  onClick={() => handleBulkImport("append")}
                  disabled={!bulkText.trim()}
                >
                  <i className="fa-solid fa-plus" /> 既存リストに追加
                </button>
                <button
                  type="button"
                  className={styles.secondaryActionBtn}
                  onClick={() => handleBulkImport("replace")}
                  disabled={!bulkText.trim()}
                >
                  <i className="fa-solid fa-arrows-rotate" /> 置き換える
                </button>
              </div>
            </div>
          )}

          {activeTab === "live" && (
            <div className={styles.toolBody}>
              <p className={styles.guideText}>
                ライブ配信開始と同時に計測をスタートし、練習中に曲名を1タップするだけで秒ズレなしのタイムスタンプを記録できます。
              </p>

              <div className={styles.liveHeader}>
                <div>
                  <div style={{ fontSize: "0.72rem", color: "#64748b", fontWeight: 700 }}>
                    経過時間（配信開始からの目安）
                  </div>
                  <div className={styles.elapsedDisplay}>
                    {formatSecondsToTimestamp(elapsedSec)}
                  </div>
                </div>
                <button
                  type="button"
                  className={`${styles.liveToggleBtn} ${
                    liveStartMs !== null ? styles.liveToggleBtnRunning : ""
                  }`}
                  onClick={() => {
                    if (liveStartMs === null) {
                      setLiveStartMs(Date.now() - elapsedSec * 1000);
                    } else {
                      setLiveStartMs(null);
                    }
                  }}
                >
                  <i className={liveStartMs === null ? "fa-solid fa-play" : "fa-solid fa-pause"} />
                  {liveStartMs === null ? "計測スタート" : "一時停止"}
                </button>
              </div>

              {setlistSongs.length > 0 && (
                <div className={styles.songChipList}>
                  {setlistSongs.map((song) => (
                    <button
                      key={song}
                      type="button"
                      className={styles.songChipBtn}
                      onClick={() => handleStampNow(song, "song")}
                    >
                      <i className="fa-solid fa-music" /> {song}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`${styles.songChipBtn} ${styles.commentChipBtn}`}
                    onClick={() => handleStampNow("指導・コメント", "comment")}
                  >
                    <i className="fa-solid fa-comment-dots" /> コメント打刻
                  </button>
                </div>
              )}

              <div className={styles.customStampRow}>
                <input
                  type="text"
                  className={styles.customStampInput}
                  value={customStampLabel}
                  onChange={(e) => setCustomStampLabel(e.target.value)}
                  placeholder="自由入力で打刻（例: 休憩 / アンコール）"
                />
                <button
                  type="button"
                  className={styles.secondaryActionBtn}
                  style={{ flex: "0 0 auto" }}
                  disabled={!customStampLabel.trim()}
                  onClick={() => {
                    handleStampNow(customStampLabel, "other");
                    setCustomStampLabel("");
                  }}
                >
                  <i className="fa-solid fa-flag" /> 打刻
                </button>
              </div>
            </div>
          )}

          {aiError && (
            <div className={styles.errorBox} role="alert">
              <i className="fa-solid fa-circle-exclamation" style={{ marginTop: "2px" }} />
              <span>{aiError}</span>
            </div>
          )}
          {aiStatus && (
            <div className={styles.statusBox}>
              <i className="fa-solid fa-circle-info" style={{ marginTop: "2px" }} />
              <span>{aiStatus}</span>
            </div>
          )}
        </div>
      )}

      {/* タイムスタンプ一覧 */}
      {timestamps.length === 0 ? (
        <p className={styles.emptyText}>
          タイムスタンプはまだ登録されていません。「AI自動生成」「一括取り込み」「リアルタイム打刻」または下の「行を追加」から登録できます。
        </p>
      ) : (
        <div className={styles.list}>
          {timestamps.map((item, idx) => {
            const isTimeInvalid =
              item.time.trim().length > 0 && parseTimestampToSeconds(item.time) === null;
            return (
              <div key={idx} className={styles.rowCard}>
                <div className={styles.rowTop}>
                  <input
                    type="text"
                    className={`${styles.timeInput} ${isTimeInvalid ? styles.timeInputInvalid : ""}`}
                    value={item.time}
                    onChange={(e) => updateRow(idx, { time: e.target.value })}
                    placeholder="05:12"
                    aria-label={`タイムスタンプ${idx + 1}の時刻`}
                  />
                  <select
                    className={styles.kindSelect}
                    value={item.kind || "song"}
                    onChange={(e) =>
                      updateRow(idx, { kind: e.target.value as RecordingTimestampKind })
                    }
                    aria-label={`タイムスタンプ${idx + 1}の種別`}
                  >
                    <option value="song">🎵 曲</option>
                    <option value="comment">💬 コメント</option>
                    <option value="other">📌 その他</option>
                  </select>
                  {validYoutubeUrls.length > 1 && (
                    <select
                      className={styles.videoSelect}
                      value={item.videoIndex ?? 0}
                      onChange={(e) => updateRow(idx, { videoIndex: Number(e.target.value) })}
                      aria-label={`タイムスタンプ${idx + 1}の対象動画`}
                    >
                      {validYoutubeUrls.map((_, vIdx) => (
                        <option key={vIdx} value={vIdx}>
                          動画{vIdx + 1}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className={styles.removeRowBtn}
                    onClick={() => removeRow(idx)}
                    aria-label={`タイムスタンプ${idx + 1}を削除`}
                  >
                    <i className="fa-solid fa-xmark" />
                  </button>
                </div>

                <input
                  type="text"
                  list={setlistSongs.length > 0 ? datalistId : undefined}
                  className={styles.titleInput}
                  value={item.title}
                  onChange={(e) => updateRow(idx, { title: e.target.value })}
                  placeholder="曲名・見出し（例: Sing, Sing, Sing / チューニング）"
                />

                <input
                  type="text"
                  className={styles.commentInput}
                  value={item.comment || ""}
                  onChange={(e) => updateRow(idx, { comment: e.target.value })}
                  placeholder="指導コメント・メモ要約（任意：例 TpとSaxのバランス調整）"
                />
              </div>
            );
          })}
        </div>
      )}

      {setlistSongs.length > 0 && (
        <datalist id={datalistId}>
          {setlistSongs.map((song) => (
            <option key={song} value={song} />
          ))}
        </datalist>
      )}

      <div className={styles.footerActions}>
        <button type="button" className={styles.addBtn} onClick={addEmptyRow}>
          <i className="fa-solid fa-plus" /> 行を追加
        </button>
        {timestamps.length > 1 && (
          <button type="button" className={styles.sortBtn} onClick={handleSort}>
            <i className="fa-solid fa-arrow-down-short-wide" /> 時刻順に並び替え
          </button>
        )}
      </div>
    </div>
  );
}
