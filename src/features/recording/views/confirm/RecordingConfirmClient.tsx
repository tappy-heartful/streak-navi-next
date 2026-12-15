"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import { BaseLayout } from "@/src/components/Layout/BaseLayout";
import { ConfirmLayout } from "@/src/components/Layout/ConfirmLayout";
import { DisplayField } from "@/src/components/Form/DisplayField";
import { Recording, RecordingTimestampKind } from "@/src/lib/firestore/types";
import { useAuth } from "@/src/contexts/AuthContext";
import {
  getRecordingCategoryLabel,
  isAudioFile,
  isVideoFile,
  formatFileSize,
  extractSafeYouTubeId,
} from "@/src/features/recording/lib/recording-search-engine";
import {
  formatForYouTubeDescription,
  getTimestampKindLabel,
  parseTimestampToSeconds,
  sortTimestamps,
} from "@/src/features/recording/lib/timestamp-utils";
import { showDialog } from "@/src/lib/functions";
import styles from "./RecordingConfirm.module.css";

type Props = {
  recordingData: Recording;
  recordingId: string;
};

export function RecordingConfirmClient({ recordingData, recordingId }: Props) {
  const { user, isAdmin } = useAuth();

  const isCreator = Boolean(
    user?.uid && recordingData.createdBy && recordingData.createdBy === user.uid
  );
  const canEditOrDelete = isCreator || isAdmin;

  // 各YouTube動画ごとの再生ジャンプ位置管理
  const [seekState, setSeekState] = useState<
    Record<number, { seconds: number; key: number; activeId: string }>
  >({});
  const [kindFilter, setKindFilter] = useState<"all" | RecordingTimestampKind>("all");
  const playerRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const youtubeEntries = (recordingData.youtubeUrls || [])
    .map((url) => ({ url, videoId: extractSafeYouTubeId(url) }))
    .filter((entry) => entry.videoId.length > 0);

  const allTimestamps = sortTimestamps(recordingData.youtubeTimestamps || []);

  const handleJumpToTimestamp = (videoIdx: number, seconds: number, itemKey: string) => {
    setSeekState((prev) => ({
      ...prev,
      [videoIdx]: { seconds, key: (prev[videoIdx]?.key || 0) + 1, activeId: itemKey },
    }));
    const el = playerRefs.current[videoIdx];
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const handleCopyChapters = async (videoIdx: number) => {
    const text = formatForYouTubeDescription(
      allTimestamps,
      youtubeEntries.length > 1 ? videoIdx : undefined
    );
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      await showDialog(
        "YouTube概要欄用のチャプターテキストをコピーしました！\nそのままYouTubeの説明欄に貼り付けられます。",
        true
      );
    } catch {
      await showDialog("クリップボードへのコピーに失敗しました。", true);
    }
  };

  const playlistUrl =
    youtubeEntries.length > 1
      ? `https://www.youtube.com/watch_videos?video_ids=${youtubeEntries.map((e) => e.videoId).join(",")}`
      : "";

  const getCategoryBadgeClass = () => {
    switch (recordingData.category) {
      case "audio":
        return styles.badgeAudio;
      case "video":
        return styles.badgeVideo;
      default:
        return styles.badgeOther;
    }
  };

  const renderDescription = (text: string) => {
    const lines = text.split("\n");
    const urlRegex = /(https?:\/\/[^\s]+)/g;

    return lines.map((line, i) => {
      const parts = line.split(urlRegex);
      return (
        <React.Fragment key={i}>
          {parts.map((part, idx) =>
            /^https?:\/\/[^\s]+$/.test(part) ? (
              <a
                key={idx}
                href={part}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.inlineLink}
              >
                {part}
              </a>
            ) : (
              <React.Fragment key={idx}>{part}</React.Fragment>
            )
          )}
          {i < lines.length - 1 && <br />}
        </React.Fragment>
      );
    });
  };

  const isGoogleDriveUrl = (url: string) => url.includes("drive.google.com");

  return (
    <BaseLayout>
      <ConfirmLayout
        name="録音・録画"
        icon="fa-solid fa-microphone-lines"
        basePath="/recording"
        dataId={recordingId}
        featureIdKey="recordingId"
        collectionName="recordings"
        overrideAdmin={canEditOrDelete}
        afterDeletePath="/recording"
      >
        <div className={styles.metaBar}>
          <span className={`${styles.categoryBadge} ${getCategoryBadgeClass()}`}>
            <i
              className={
                recordingData.category === "audio"
                  ? "fa-solid fa-microphone"
                  : recordingData.category === "video"
                  ? "fa-solid fa-video"
                  : "fa-solid fa-clapperboard"
              }
            />
            {getRecordingCategoryLabel(recordingData.category)}
          </span>
          {recordingData.date && (
            <span className={styles.metaItem}>
              <i className="fa-regular fa-calendar" /> {recordingData.date}
            </span>
          )}
          <span className={styles.metaItem}>
            <i className="fa-solid fa-user" /> {recordingData.createdByName || "メンバー"}
          </span>
        </div>

        <DisplayField label="タイトル">
          <div className={styles.titleText}>{recordingData.title || "無題"}</div>
        </DisplayField>

        {recordingData.eventId && (
          <DisplayField label="関連イベント">
            <Link
              prefetch={false}
              href={`/event/confirm?eventId=${recordingData.eventId}`}
              className={styles.eventLink}
            >
              <i className="fa-solid fa-calendar-days" />
              <span>{recordingData.eventTitle || "イベント詳細を見る"}</span>
              <i className="fa-solid fa-chevron-right" />
            </Link>
          </DisplayField>
        )}

        {recordingData.description && (
          <DisplayField label="メモ・説明">
            <div className={styles.descriptionBox}>
              {renderDescription(recordingData.description)}
            </div>
          </DisplayField>
        )}

        {/* YouTube 埋め込みセクション */}
        {youtubeEntries.length > 0 && (
          <DisplayField label={`YouTube（${youtubeEntries.length}件）`}>
            <div className={styles.mediaStack}>
              {playlistUrl && (
                <a
                  href={playlistUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.playlistBanner}
                >
                  <i className="fa-brands fa-youtube" />
                  <span>{youtubeEntries.length}本の動画をプレイリストで連続再生</span>
                  <i className="fa-solid fa-arrow-up-right-from-square" />
                </a>
              )}
              {youtubeEntries.map((entry, idx) => {
                const videoTimestamps = allTimestamps.filter((t) =>
                  youtubeEntries.length > 1 ? (t.videoIndex ?? 0) === idx : true
                );
                const hasSongs = videoTimestamps.some((t) => (t.kind || "song") === "song");
                const hasComments = videoTimestamps.some((t) => t.kind === "comment");
                const filteredTimestamps =
                  kindFilter === "all"
                    ? videoTimestamps
                    : videoTimestamps.filter((t) => (t.kind || "song") === kindFilter);

                const seek = seekState[idx];
                const embedSrc = seek
                  ? `https://www.youtube.com/embed/${entry.videoId}?start=${seek.seconds}&autoplay=1&playsinline=1`
                  : `https://www.youtube.com/embed/${entry.videoId}?playsinline=1`;

                return (
                  <div
                    key={`${entry.videoId}_${idx}`}
                    className={styles.youtubeCard}
                    ref={(el) => {
                      playerRefs.current[idx] = el;
                    }}
                  >
                    <div className={styles.videoWrapper}>
                      <iframe
                        key={`${entry.videoId}_${seek?.key || 0}`}
                        src={embedSrc}
                        title={`${recordingData.title} YouTube ${idx + 1}`}
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className={styles.videoIframe}
                      />
                    </div>
                    <div className={styles.youtubeFooter}>
                      <a
                        href={entry.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.externalActionBtn}
                      >
                        <i className="fa-brands fa-youtube" />
                        <span>YouTubeで開く</span>
                        <i className="fa-solid fa-arrow-up-right-from-square" />
                      </a>
                    </div>

                    {videoTimestamps.length > 0 && (
                      <div className={styles.timestampsBox}>
                        <div className={styles.timestampsHeader}>
                          <span className={styles.timestampsTitle}>
                            <i className="fa-solid fa-clock" style={{ color: "#16a34a" }} />
                            タイムスタンプ（{videoTimestamps.length}件・タップで頭出し再生）
                          </span>
                          <button
                            type="button"
                            className={styles.copyChapterBtn}
                            onClick={() => handleCopyChapters(idx)}
                          >
                            <i className="fa-regular fa-copy" /> 概要欄用コピー
                          </button>
                        </div>

                        {hasSongs && hasComments && (
                          <div className={styles.filterRow}>
                            <button
                              type="button"
                              className={`${styles.filterChip} ${
                                kindFilter === "all" ? styles.filterChipActive : ""
                              }`}
                              onClick={() => setKindFilter("all")}
                            >
                              すべて ({videoTimestamps.length})
                            </button>
                            <button
                              type="button"
                              className={`${styles.filterChip} ${
                                kindFilter === "song" ? styles.filterChipActive : ""
                              }`}
                              onClick={() => setKindFilter("song")}
                            >
                              🎵 曲 ({videoTimestamps.filter((t) => (t.kind || "song") === "song").length})
                            </button>
                            <button
                              type="button"
                              className={`${styles.filterChip} ${
                                kindFilter === "comment" ? styles.filterChipActive : ""
                              }`}
                              onClick={() => setKindFilter("comment")}
                            >
                              💬 コメント ({videoTimestamps.filter((t) => t.kind === "comment").length})
                            </button>
                          </div>
                        )}

                        <ul className={styles.chapterList}>
                          {filteredTimestamps.map((ts, tIdx) => {
                            const sec = parseTimestampToSeconds(ts.time) ?? 0;
                            const itemKey = `${idx}_${ts.time}_${tIdx}`;
                            const isActive = seek?.activeId === itemKey;
                            const kind = ts.kind || "song";
                            const kindClass =
                              kind === "song"
                                ? styles.chapterKindSong
                                : kind === "comment"
                                ? styles.chapterKindComment
                                : styles.chapterKindOther;
                            const ytTimeUrl = `https://www.youtube.com/watch?v=${entry.videoId}&t=${sec}s`;

                            return (
                              <li key={itemKey} className={styles.chapterItem}>
                                <button
                                  type="button"
                                  className={`${styles.chapterJumpBtn} ${
                                    isActive ? styles.chapterJumpBtnActive : ""
                                  }`}
                                  onClick={() => handleJumpToTimestamp(idx, sec, itemKey)}
                                >
                                  <div className={styles.chapterTopRow}>
                                    <span className={styles.chapterTime}>{ts.time}</span>
                                    <span className={kindClass}>
                                      {getTimestampKindLabel(kind)}
                                    </span>
                                    <span className={styles.chapterTitle}>{ts.title}</span>
                                  </div>
                                  {ts.comment && (
                                    <div className={styles.chapterComment}>{ts.comment}</div>
                                  )}
                                </button>
                                <a
                                  href={ytTimeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={styles.chapterExternalBtn}
                                  title="YouTubeアプリ/別タブでこの時刻から開く"
                                  aria-label={`${ts.time} ${ts.title} をYouTubeで開く`}
                                >
                                  <i className="fa-solid fa-arrow-up-right-from-square" />
                                </a>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </DisplayField>
        )}

        {/* アップロードファイル再生・ダウンロードセクション */}
        {recordingData.files && recordingData.files.length > 0 && (
          <DisplayField label={`録音・録画ファイル（${recordingData.files.length}件）`}>
            <div className={styles.mediaStack}>
              {recordingData.files.map((file, idx) => {
                const audio = isAudioFile(file.name, file.contentType);
                const video = isVideoFile(file.name, file.contentType);
                const sizeLabel = formatFileSize(file.size);

                return (
                  <div key={`${file.path || file.name}_${idx}`} className={styles.filePlayerCard}>
                    <div className={styles.fileCardHeader}>
                      <div className={styles.fileTitleGroup}>
                        <i
                          className={
                            audio
                              ? `fa-solid fa-file-audio ${styles.fileIconAudio}`
                              : video
                              ? `fa-solid fa-file-video ${styles.fileIconVideo}`
                              : `fa-solid fa-file ${styles.fileIconOther}`
                          }
                        />
                        <div className={styles.fileNameWrap}>
                          <span className={styles.fileName}>{file.name}</span>
                          {sizeLabel && <span className={styles.fileSize}>{sizeLabel}</span>}
                        </div>
                      </div>
                      <a
                        href={file.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={styles.openFileBtn}
                      >
                        <span>開く</span>
                        <i className="fa-solid fa-arrow-up-right-from-square" />
                      </a>
                    </div>

                    {audio && (
                      <audio controls preload="metadata" src={file.url} className={styles.audioPlayer}>
                        お使いのブラウザは音声再生に対応していません。
                      </audio>
                    )}

                    {video && (
                      <video
                        controls
                        playsInline
                        preload="metadata"
                        src={file.url}
                        className={styles.nativeVideoPlayer}
                      >
                        お使いのブラウザは動画再生に対応していません。
                      </video>
                    )}
                  </div>
                );
              })}
            </div>
          </DisplayField>
        )}

        {/* 外部リンクセクション */}
        {recordingData.links && recordingData.links.length > 0 && (
          <DisplayField label={`外部リンク（${recordingData.links.length}件）`}>
            <div className={styles.linkList}>
              {recordingData.links.map((link, idx) => {
                const isDrive = isGoogleDriveUrl(link.url);
                return (
                  <a
                    key={idx}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.linkCard}
                  >
                    <div className={`${styles.linkIconBox} ${isDrive ? styles.linkIconDrive : styles.linkIconWeb}`}>
                      <i className={isDrive ? "fa-brands fa-google-drive" : "fa-solid fa-link"} />
                    </div>
                    <div className={styles.linkTextBox}>
                      <span className={styles.linkTitle}>
                        {link.title || (isDrive ? "Google Drive" : "外部リンク")}
                      </span>
                      <span className={styles.linkUrl}>{link.url}</span>
                    </div>
                    <i className={`fa-solid fa-arrow-up-right-from-square ${styles.linkArrow}`} />
                  </a>
                );
              })}
            </div>
          </DisplayField>
        )}
      </ConfirmLayout>
    </BaseLayout>
  );
}
