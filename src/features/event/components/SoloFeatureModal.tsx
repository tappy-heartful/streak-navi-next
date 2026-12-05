"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  EventFeature,
  EventSoloSection,
  Instrument,
  InstrumentPart,
  Score,
  Section,
} from "@/src/lib/firestore/types";
import {
  extractSoloSectionsFromScores,
  normalizeSoloCount,
} from "@/src/features/assign/lib/solo-utils";
import styles from "./SoloFeatureModal.module.css";

interface SetlistGroupItem {
  title: string;
  songIds: string[];
}

export interface SoloFeatureModalProps {
  isOpen: boolean;
  onClose: () => void;
  setlistGroups: SetlistGroupItem[];
  scores: Score[];
  sections: Section[];
  availableParts: string[];
  instrumentConfig?: Record<string, InstrumentPart[]>;
  instruments?: Instrument[];
  soloSections: EventSoloSection[];
  features: EventFeature[];
  onSave: (newSoloSections: EventSoloSection[], newFeatures: EventFeature[]) => void;
}

export function SoloFeatureModal({
  isOpen,
  onClose,
  setlistGroups,
  scores,
  sections,
  availableParts,
  instrumentConfig,
  instruments = [],
  soloSections,
  features,
  onSave,
}: SoloFeatureModalProps) {
  const [localSoloSections, setLocalSoloSections] = useState<EventSoloSection[]>(soloSections);
  const [localFeatures, setLocalFeatures] = useState<EventFeature[]>(features);

  const instrumentsMap = useMemo(() => {
    const map: Record<string, Instrument> = {};
    instruments.forEach((inst) => {
      map[inst.id] = inst;
    });
    return map;
  }, [instruments]);

  const sectionMap = useMemo(() => {
    const map = new Map<string, Section>();
    sections.forEach((sec) => map.set(sec.id, sec));
    return map;
  }, [sections]);

  // モーダルを開くたびにPropsの値を同期
  useEffect(() => {
    if (isOpen) {
      setLocalSoloSections(soloSections);
      setLocalFeatures(features);
    }
  }, [isOpen, soloSections, features]);

  // Escキーで閉じる
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  // スコアのマップ
  const scoreMap = new Map<string, Score>();
  scores.forEach((s) => scoreMap.set(s.id, s));

  // ソロ（セクション単位）追加（既に存在する場合は枠数を+1）
  const handleAddSoloSection = (songId: string, sectionId: string) => {
    if (!songId || !sectionId) return;
    setLocalSoloSections((prev) => {
      const idx = prev.findIndex((s) => s.songId === songId && s.sectionId === sectionId);
      if (idx >= 0) {
        return prev.map((s, i) =>
          i === idx ? { ...s, count: normalizeSoloCount(s.count) + 1 } : s
        );
      }
      return [...prev, { songId, sectionId, count: 1 }];
    });
  };

  // ソロ（セクション単位）枠数を変更（0以下で削除）
  const handleChangeSoloSectionCount = (songId: string, sectionId: string, delta: number) => {
    setLocalSoloSections((prev) =>
      prev.flatMap((s) => {
        if (s.songId !== songId || s.sectionId !== sectionId) return [s];
        const nextCount = normalizeSoloCount(s.count) + delta;
        if (nextCount <= 0) return [];
        return [{ ...s, count: nextCount }];
      })
    );
  };

  // ソロ（セクション単位）削除
  const handleRemoveSoloSection = (songId: string, sectionId: string) => {
    setLocalSoloSections((prev) =>
      prev.filter((s) => !(s.songId === songId && s.sectionId === sectionId))
    );
  };

  // フィーチャー追加
  const handleAddFeature = (songId: string, partName: string) => {
    if (!songId || !partName) return;
    setLocalFeatures((prev) => {
      if (prev.some((f) => f.songId === songId && f.partName === partName)) return prev;
      return [...prev, { songId, partName }];
    });
  };

  // フィーチャー削除
  const handleRemoveFeature = (songId: string, partName: string) => {
    setLocalFeatures((prev) =>
      prev.filter((f) => !(f.songId === songId && f.partName === partName))
    );
  };

  // 譜面マスタからソロ（セクション単位）・Featを読み込む
  const handleLoadFromScores = () => {
    const allSongIds = Array.from(new Set(setlistGroups.flatMap((g) => g.songIds).filter(Boolean)));
    const targetScores = allSongIds
      .map((id) => scoreMap.get(id))
      .filter((s): s is Score => !!s);

    const newSoloSections = extractSoloSectionsFromScores(
      targetScores,
      instrumentConfig,
      instrumentsMap
    );

    const newFeatures: EventFeature[] = [];
    targetScores.forEach((score) => {
      (score.features || []).forEach((f) => {
        const pName = f.partName.trim();
        if (pName && !newFeatures.some((exist) => exist.songId === score.id && exist.partName === pName)) {
          newFeatures.push({ songId: score.id, partName: pName });
        }
      });
    });

    setLocalSoloSections(newSoloSections);
    setLocalFeatures(newFeatures);
  };

  // 保存処理
  const handleSave = () => {
    onSave(
      localSoloSections.map((s) => ({
        songId: s.songId,
        sectionId: s.sectionId,
        count: normalizeSoloCount(s.count),
      })),
      localFeatures
    );
    onClose();
  };

  // セットリスト全体の有効な曲ID数
  const totalSongsCount = setlistGroups.reduce((acc, g) => acc + g.songIds.filter(Boolean).length, 0);

  return (
    <div
      className={styles.modalOverlay}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="solo-feature-modal-title"
    >
      <div className={styles.modalContent}>
        <div className={styles.modalHeader}>
          <div className={styles.titleArea}>
            <i className={`fa-solid fa-star ${styles.headerIcon}`} />
            <h2 id="solo-feature-modal-title" className={styles.modalTitle}>
              ソロ・フィーチャー設定
            </h2>
          </div>
          <button
            type="button"
            className={styles.closeIconButton}
            onClick={onClose}
            aria-label="閉じる"
          >
            ×
          </button>
        </div>

        <div className={styles.modalSubHeader}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
            <span>
              ソロは<strong>パート（セクション）</strong>単位で設定します（具体的な番手は譜割り編集画面で設定）。<br />
              プルダウンから選択して追加してください（同じパートに複数ソロがある場合は「＋」で枠数を増やせます）。
            </span>
            {totalSongsCount > 0 && sections.length > 0 && (
              <button
                type="button"
                className="add-choice"
                style={{
                  width: "auto",
                  padding: "5px 12px",
                  fontSize: "12px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  backgroundColor: "#f0f9ff",
                  borderColor: "#0284c7",
                  color: "#0284c7",
                }}
                onClick={handleLoadFromScores}
                title="セットリストの各譜面マスタに設定されているソロ（セクション変換）・Featパートを読み込みます"
              >
                <i className="fa-solid fa-wand-magic-sparkles" /> 譜面マスタからソロ・Featを読み込む
              </button>
            )}
          </div>
        </div>

        <div className={styles.modalBody}>
          {totalSongsCount === 0 ? (
            <div className={styles.emptyState}>
              <i className="fa-solid fa-music" style={{ fontSize: "28px", color: "#cbd5e1", marginBottom: "8px", display: "block" }} />
              セットリストに曲が登録されていません。<br />先にセットリストに曲を追加してください。
            </div>
          ) : sections.length === 0 ? (
            <div className={styles.emptyState}>
              <i className="fa-solid fa-guitar" style={{ fontSize: "28px", color: "#cbd5e1", marginBottom: "8px", display: "block" }} />
              パート（セクション）マスタが登録されていません。
            </div>
          ) : (
            setlistGroups.map((group, gIdx) => {
              const validSongIds = group.songIds.filter(Boolean);
              if (validSongIds.length === 0) return null;

              return (
                <div key={gIdx} className={styles.groupBlock}>
                  <div className={styles.groupTitle}>
                    <i className="fa-solid fa-layer-group" style={{ fontSize: "11px" }} />
                    <span>{group.title || `第${gIdx + 1}ステージ`}</span>
                  </div>

                  {validSongIds.map((songId) => {
                    const score = scoreMap.get(songId);
                    const songName = score?.abbreviation || score?.title || "曲名不明";
                    const isAbbrDiff = score?.abbreviation && score.abbreviation !== score.title;

                    const songSoloSections = localSoloSections.filter((s) => s.songId === songId);
                    const songFeatures = localFeatures.filter((f) => f.songId === songId);

                    return (
                      <div key={songId} className={styles.songCard}>
                        <div className={styles.songCardHeader}>
                          <div>
                            <span className={styles.songName}>{songName}</span>
                            {isAbbrDiff && (
                              <span className={styles.songFullName}>({score?.title})</span>
                            )}
                          </div>
                        </div>

                        {/* ソロ設定（パート/セクション単位） */}
                        <div className={styles.settingRow}>
                          <span className={`${styles.rowLabel} ${styles.soloLabel}`}>
                            <i className="fa-solid fa-music" /> ソロ (Solo)
                          </span>
                          <div className={styles.badgeList}>
                            {songSoloSections.map((s) => {
                              const secName = sectionMap.get(s.sectionId)?.name || s.sectionId;
                              const count = normalizeSoloCount(s.count);
                              return (
                                <span key={s.sectionId} className={`${styles.badgeItem} ${styles.soloBadgeItem}`}>
                                  <span>{secName}</span>
                                  {count > 1 && (
                                    <span className={styles.soloCountChip}>×{count}</span>
                                  )}
                                  <span className={styles.soloStepper}>
                                    {count > 1 && (
                                      <button
                                        type="button"
                                        className={styles.stepperBtn}
                                        onClick={() => handleChangeSoloSectionCount(songId, s.sectionId, -1)}
                                        title="ソロ数を1減らす"
                                        aria-label={`${songName}のソロ${secName}を1枠減らす`}
                                      >
                                        −
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className={styles.stepperBtn}
                                      onClick={() => handleChangeSoloSectionCount(songId, s.sectionId, 1)}
                                      title="同じパートのソロ数を1増やす"
                                      aria-label={`${songName}のソロ${secName}を1枠増やす`}
                                    >
                                      ＋
                                    </button>
                                  </span>
                                  <button
                                    type="button"
                                    className={styles.removeBadgeBtn}
                                    onClick={() => handleRemoveSoloSection(songId, s.sectionId)}
                                    title="削除"
                                    aria-label={`${songName}のソロ${secName}を削除`}
                                  >
                                    ×
                                  </button>
                                </span>
                              );
                            })}

                            <div className={styles.selectWrapper}>
                              <select
                                className={styles.partSelect}
                                aria-label={`${songName}のソロパートを追加`}
                                value=""
                                onChange={(e) => {
                                  if (e.target.value) {
                                    handleAddSoloSection(songId, e.target.value);
                                  }
                                }}
                              >
                                <option value="">＋ ソロパートを追加...</option>
                                {sections.map((sec) => {
                                  const existing = songSoloSections.find((s) => s.sectionId === sec.id);
                                  const existingCount = existing ? normalizeSoloCount(existing.count) : 0;
                                  return (
                                    <option key={sec.id} value={sec.id}>
                                      {existingCount > 0 ? `${sec.name}（+1枠 / 現在${existingCount}）` : sec.name}
                                    </option>
                                  );
                                })}
                              </select>
                            </div>
                          </div>
                        </div>

                        {/* フィーチャー設定 */}
                        <div className={styles.settingRow}>
                          <span className={`${styles.rowLabel} ${styles.featureLabel}`}>
                            <i className="fa-solid fa-star" /> フィーチャー (Feat)
                          </span>
                          <div className={styles.badgeList}>
                            {songFeatures.map((f) => (
                              <span key={f.partName} className={`${styles.badgeItem} ${styles.featureBadgeItem}`}>
                                <span>{f.partName}</span>
                                <button
                                  type="button"
                                  className={styles.removeBadgeBtn}
                                  onClick={() => handleRemoveFeature(songId, f.partName)}
                                  title="削除"
                                  aria-label={`${songName}のFeat${f.partName}を削除`}
                                >
                                  ×
                                </button>
                              </span>
                            ))}

                            <div className={styles.selectWrapper}>
                              <select
                                className={styles.partSelect}
                                aria-label={`${songName}のFeatパートを追加`}
                                value=""
                                disabled={availableParts.length === 0}
                                onChange={(e) => {
                                  if (e.target.value) {
                                    handleAddFeature(songId, e.target.value);
                                  }
                                }}
                              >
                                <option value="">
                                  {availableParts.length === 0
                                    ? "先に楽器構成を登録してください"
                                    : "＋ Featパートを追加..."}
                                </option>
                                {availableParts
                                  .filter((p) => !songFeatures.some((f) => f.partName === p))
                                  .map((p) => (
                                    <option key={p} value={p}>
                                      {p}
                                    </option>
                                  ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div className={styles.modalFooter}>
          <button type="button" className={styles.cancelBtn} onClick={onClose}>
            キャンセル
          </button>
          <button type="button" className={styles.saveBtn} onClick={handleSave}>
            設定を反映する
          </button>
        </div>
      </div>
    </div>
  );
}
