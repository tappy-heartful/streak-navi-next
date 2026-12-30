"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Instrument, Score, User } from "@/src/lib/firestore/types";
import { LinkedPerformanceEventData } from "@/src/features/event/api/event-server-actions";
import { buildPerformanceAssignGroups } from "@/src/features/event/lib/performance-link-utils";
import { extractYouTubeId, getDayOfWeek } from "@/src/lib/functions";
import { ScoreFileListModal } from "@/src/features/scores/components/ScoreFileListModal";
import styles from "./PerformanceAssignModal.module.css";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  performances: LinkedPerformanceEventData[];
  initialEventId?: string;
  sectionsMap: Record<string, string>;
  instrumentsMap: Record<string, Instrument>;
  scoresMap: Record<string, Score>;
  usersMap: Record<string, User>;
  currentUserId?: string;
  currentUserSectionId?: string;
};

export function PerformanceAssignModal({
  isOpen,
  onClose,
  performances,
  initialEventId,
  sectionsMap,
  instrumentsMap,
  scoresMap,
  usersMap,
  currentUserId,
  currentUserSectionId,
}: Props) {
  const [activeEventId, setActiveEventId] = useState<string>(
    initialEventId || performances[0]?.event.id || ""
  );
  const [activeSectionId, setActiveSectionId] = useState<string>("");
  const [selectedScoreForModal, setSelectedScoreForModal] = useState<Score | null>(null);

  // モーダルを開いた時に対象イベントを同期
  useEffect(() => {
    if (!isOpen) return;
    const targetId =
      initialEventId && performances.some(p => p.event.id === initialEventId)
        ? initialEventId
        : performances[0]?.event.id || "";
    setActiveEventId(targetId);
  }, [isOpen, initialEventId, performances]);

  // モーダル表示中は背景ページのスクロールを固定（スマホでのガタつき・貫通スクロール防止）
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Esc キーで閉じる（譜面モーダルが開いている時は譜面モーダル側を優先）
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !selectedScoreForModal) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose, selectedScoreForModal]);

  const activePerformance = useMemo(() => {
    return performances.find(p => p.event.id === activeEventId) || performances[0] || null;
  }, [performances, activeEventId]);

  const sectionIds = useMemo(() => {
    const config = activePerformance?.event.instrumentConfig;
    if (!config) return [];
    return Object.keys(config)
      .filter(secId => (config[secId] || []).length > 0)
      .sort((a, b) => {
        const na = Number(a);
        const nb = Number(b);
        if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
        return a.localeCompare(b);
      });
  }, [activePerformance]);

  // 本番イベント切替時に自分の所属セクションを優先選択
  useEffect(() => {
    if (sectionIds.length === 0) {
      setActiveSectionId("");
      return;
    }
    if (currentUserSectionId && sectionIds.includes(currentUserSectionId)) {
      setActiveSectionId(currentUserSectionId);
    } else if (!sectionIds.includes(activeSectionId)) {
      setActiveSectionId(sectionIds[0]);
    }
  }, [activePerformance?.event.id, sectionIds, currentUserSectionId]);

  const assignGroups = useMemo(() => {
    if (!activePerformance) return [];
    return buildPerformanceAssignGroups({
      event: activePerformance.event,
      assigns: activePerformance.assigns,
      eventSolos: activePerformance.eventSolos,
      scoresMap,
      usersMap,
      instrumentsMap,
      activeSectionId,
      currentUserId,
    });
  }, [
    activePerformance,
    scoresMap,
    usersMap,
    instrumentsMap,
    activeSectionId,
    currentUserId,
  ]);

  const playlistUrl = useMemo(() => {
    if (!activePerformance) return null;
    const videoIds = new Set<string>();
    (activePerformance.event.setlist || []).forEach(group => {
      (group.songIds || []).forEach(songId => {
        const score = scoresMap[songId];
        if (score?.referenceTrack) {
          const id = extractYouTubeId(score.referenceTrack);
          if (id) videoIds.add(id);
        }
      });
    });
    if (videoIds.size === 0) return null;
    return `https://www.youtube.com/watch_videos?video_ids=${Array.from(videoIds).join(",")}`;
  }, [activePerformance, scoresMap]);

  if (!isOpen || !activePerformance) return null;

  const activeEvent = activePerformance.event;
  const activeParts =
    activeSectionId && activeEvent.instrumentConfig?.[activeSectionId]
      ? activeEvent.instrumentConfig[activeSectionId]
      : [];

  const hasAssignTable = assignGroups.length > 0 && sectionIds.length > 0;

  return (
    <>
      <div
        className={styles.overlay}
        role="dialog"
        aria-modal="true"
        aria-label="本番イベントのセットリスト・譜割り"
        onClick={e => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className={styles.modal}>
          {/* 1. ヘッダー（固定） */}
          <div className={styles.header}>
            <div className={styles.headerTitleGroup}>
              <i className="fa-solid fa-star" aria-hidden="true" />
              <span className={styles.headerTitle}>本番セトリ・譜割り</span>
            </div>
            <button
              type="button"
              className={styles.closeBtn}
              onClick={onClose}
              aria-label="閉じる"
            >
              ×
            </button>
          </div>

          {/* 2. 複数本番イベント切替タブ（固定・縮小しない） */}
          {performances.length > 1 && (
            <div className={styles.eventTabs} role="tablist" aria-label="本番イベント切替">
              {performances.map(perf => {
                const isActive = perf.event.id === activeEvent.id;
                return (
                  <button
                    key={perf.event.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`${styles.eventTabBtn} ${isActive ? styles.eventTabBtnActive : ""}`}
                    onClick={() => setActiveEventId(perf.event.id)}
                  >
                    {perf.event.date && <span className={styles.eventTabDate}>{perf.event.date}</span>}
                    <span className={styles.eventTabTitle}>{perf.event.title}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* 3. 本番イベント概要バー（コンパクト固定・縮小しない） */}
          <div className={styles.eventSummaryBar}>
            <div className={styles.eventSummaryMeta}>
              <span className={styles.eventDateText}>
                <i className="fa-regular fa-calendar" aria-hidden="true" />{" "}
                {activeEvent.date ? getDayOfWeek(activeEvent.date) : "日付未定"}
              </span>
              <h3 className={styles.eventNameHeading}>{activeEvent.title}</h3>
            </div>
            <div className={styles.eventQuickLinks}>
              <Link
                prefetch={false}
                href={`/event/confirm?eventId=${activeEvent.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.quickLinkBtn}
              >
                <i className="fa-solid fa-calendar-days" aria-hidden="true" /> 本番詳細
              </Link>
              {activeEvent.allowAssign && (
                <Link
                  prefetch={false}
                  href={`/assign/confirm?eventId=${activeEvent.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.quickLinkBtnPrimary}
                >
                  <i className="fa-solid fa-people-group" aria-hidden="true" /> 譜割り画面
                </Link>
              )}
              {playlistUrl && (
                <a
                  href={playlistUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={styles.quickLinkBtnYoutube}
                >
                  <i className="fa-brands fa-youtube" aria-hidden="true" /> 参考音源
                </a>
              )}
            </div>
          </div>

          {/* 4. パート（楽器セクション）切替タブ（固定・絶対に潰れない） */}
          {hasAssignTable && (
            <div className={styles.sectionTabs} role="tablist" aria-label="パート切替">
              {sectionIds.map(secId => {
                const isActive = activeSectionId === secId;
                return (
                  <button
                    key={secId}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`${styles.sectionTabBtn} ${isActive ? styles.sectionTabBtnActive : ""}`}
                    onClick={() => setActiveSectionId(secId)}
                  >
                    {sectionsMap[secId] || secId}
                  </button>
                );
              })}
            </div>
          )}

          {/* 5. メインコンテンツ領域（単一スクロール領域でガタつき防止） */}
          {assignGroups.length === 0 ? (
            <div className={styles.fallbackBody}>
              <div className={styles.emptyBox}>
                この本番イベントにはまだセットリストが登録されていません。
              </div>
            </div>
          ) : sectionIds.length === 0 ? (
            <div className={styles.fallbackBody}>
              <div className={styles.setlistFallbackBox}>
                <p className={styles.fallbackNotice}>
                  <i className="fa-solid fa-circle-info" aria-hidden="true" /> 楽器構成・譜割りはまだ登録されていません。セットリストのみ表示しています。
                </p>
                {assignGroups.map((group, gIdx) => (
                  <div key={gIdx} className={styles.fallbackGroup}>
                    {group.title && <h4 className={styles.fallbackGroupTitle}>{group.title}</h4>}
                    <ul className={styles.fallbackSongList}>
                      {group.songs.map((song, sIdx) => (
                        <li key={`${song.songId}_${sIdx}`} className={styles.fallbackSongItem}>
                          <span className={styles.songNum}>{sIdx + 1}.</span>
                          {song.score ? (
                            <button
                              type="button"
                              className={styles.songLinkBtn}
                              onClick={() => setSelectedScoreForModal(song.score!)}
                            >
                              {song.songTitle}
                            </button>
                          ) : (
                            <span>{song.songTitle}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className={styles.tableViewport}>
              <table className={styles.assignTable}>
                <thead>
                  <tr>
                    <th className={styles.songColHeader}>曲名</th>
                    {activeParts.map(p => (
                      <th key={p.partName} className={styles.partColHeader}>
                        {p.partName}
                      </th>
                    ))}
                    <th className={styles.unassignedColHeader}>控え</th>
                  </tr>
                </thead>
                <tbody>
                  {assignGroups.map((group, gIdx) => (
                    <React.Fragment key={gIdx}>
                      {group.title && (
                        <tr className={styles.groupRow}>
                          <td colSpan={activeParts.length + 2}>
                            <span className={styles.groupLabelSticky}>{group.title}</span>
                          </td>
                        </tr>
                      )}
                      {group.songs.map((song, sIdx) => (
                        <tr key={`${song.songId}_${sIdx}`} className={styles.songTr}>
                          <td className={styles.songColCell}>
                            <div className={styles.songCellInner}>
                              {song.score ? (
                                <button
                                  type="button"
                                  className={styles.songLinkBtn}
                                  onClick={() => setSelectedScoreForModal(song.score!)}
                                  title={`${song.songTitle}の譜面一覧を表示`}
                                >
                                  {song.songAbbreviation}
                                </button>
                              ) : (
                                <span className={styles.songText}>{song.songAbbreviation}</span>
                              )}
                              {song.isSoloPending && (
                                <span className={styles.soloPendingTag}>
                                  {song.requiredSoloCount > 1 && song.assignedSoloCount > 0
                                    ? `Solo未定(${song.assignedSoloCount}/${song.requiredSoloCount})`
                                    : "Solo未定"}
                                </span>
                              )}
                            </div>
                          </td>
                          {song.parts.map(cell => {
                            const highlightClass = cell.isFeature
                              ? styles.featureCell
                              : cell.isSolo
                              ? styles.soloCell
                              : cell.isMe
                              ? styles.meCell
                              : "";
                            return (
                              <td
                                key={cell.partName}
                                className={`${styles.assignCell} ${highlightClass}`}
                              >
                                <div className={styles.cellInner}>
                                  {cell.isFeature && <span className={styles.featBadge}>Feat</span>}
                                  {cell.isSolo && <span className={styles.soloBadge}>Solo</span>}
                                  <span className={cell.isMe ? styles.meName : styles.memberName}>
                                    {cell.assigneeName}
                                  </span>
                                </div>
                              </td>
                            );
                          })}
                          <td className={styles.unassignedCell}>{song.unassignedNames}</td>
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* 6. フッター（固定） */}
          <div className={styles.footer}>
            {hasAssignTable && (
              <p className={styles.tableHint}>
                <i className="fa-solid fa-hand-pointer" aria-hidden="true" />
                <span>曲名タップで譜面確認／表は上下左右にスクロール可能</span>
              </p>
            )}
            <button type="button" className={styles.footerCloseBtn} onClick={onClose}>
              閉じる
            </button>
          </div>
        </div>
      </div>

      <ScoreFileListModal
        isOpen={Boolean(selectedScoreForModal)}
        onClose={() => setSelectedScoreForModal(null)}
        title={selectedScoreForModal?.title || ""}
        scoreId={selectedScoreForModal?.id}
        files={selectedScoreForModal?.files}
        legacyScoreUrl={selectedScoreForModal?.scoreUrl}
        referenceTrack={selectedScoreForModal?.referenceTrack}
        youtubeId={selectedScoreForModal?.youtubeId}
      />
    </>
  );
}
