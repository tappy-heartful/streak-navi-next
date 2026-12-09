"use client";

import React, { useEffect } from "react";
import { NotificationSamplePreview } from "../lib/notification-samples";
import styles from "../views/AppSettings.module.css";

interface SampleMessageModalProps {
  preview: NotificationSamplePreview | null;
  onClose: () => void;
}

export function SampleMessageModal({ preview, onClose }: SampleMessageModalProps) {
  useEffect(() => {
    if (!preview) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [preview, onClose]);

  if (!preview) return null;

  return (
    <div
      className={styles.modalOverlay}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="sample-message-modal-title"
    >
      <div className={styles.modalContent}>
        <div className={styles.modalHeader}>
          <div className={styles.modalTitleGroup}>
            <span
              className={
                preview.channel === "group" ? styles.groupBadge : styles.personalBadge
              }
            >
              {preview.channel === "group" ? "全体LINE" : "個人LINE"}
            </span>
            <h3 id="sample-message-modal-title" className={styles.modalTitle}>
              {preview.title}
            </h3>
          </div>
          <button
            type="button"
            className={styles.modalCloseBtn}
            onClick={onClose}
            aria-label="閉じる"
          >
            ×
          </button>
        </div>

        <div className={styles.modalTimingBar}>
          <i className="fa-regular fa-clock" aria-hidden="true" />
          <span>{preview.timingSummary}</span>
        </div>

        <div className={styles.modalBody}>
          <div className={styles.lineChatBackdrop}>
            {preview.bubbles.map((bubble, idx) => {
              if (bubble.kind === "flex_attendance") {
                return (
                  <div key={idx} className={styles.sampleBubbleBlock}>
                    {bubble.label && (
                      <div className={styles.sampleBubbleLabel}>{bubble.label}</div>
                    )}
                    {/* Flex Card 風プレビュー */}
                    <div className={styles.flexCardPreview}>
                      <div className={styles.flexCardHeader}>
                        <span>{bubble.headerTitle}</span>
                        <span className={styles.flexCardDays}>{bubble.daysBadge}</span>
                      </div>
                      <div className={styles.flexCardBody}>
                        <div className={styles.flexCardTitle}>{bubble.eventTitle}</div>
                        <div className={styles.flexCardInfoRow}>
                          <span className={styles.flexCardInfoKey}>日時</span>
                          <span className={styles.flexCardInfoVal}>{bubble.dateDisplay}</span>
                        </div>
                        <div className={styles.flexCardInfoRow}>
                          <span className={styles.flexCardInfoKey}>場所</span>
                          <span className={styles.flexCardInfoVal}>{bubble.placeName}</span>
                        </div>
                        <p className={styles.flexCardHint}>{bubble.bodyHint}</p>
                      </div>
                      <div className={styles.flexCardFooter}>
                        {bubble.buttons.map(btn => (
                          <div
                            key={btn.label}
                            className={
                              btn.primary ? styles.flexCardBtnPrimary : styles.flexCardBtnSecondary
                            }
                          >
                            {btn.label}
                          </div>
                        ))}
                        <div className={styles.flexCardBtnLink}>{bubble.linkLabel}</div>
                      </div>
                    </div>

                    {/* ボタンタップ後の自動返信サンプル */}
                    <div className={styles.sampleBubbleLabel} style={{ marginTop: "12px" }}>
                      ボタンタップ時の自動返信（Reply API・配信枠0通消費）
                    </div>
                    <div className={styles.lineBubble}>{bubble.replySampleText}</div>
                  </div>
                );
              }

              return (
                <div key={idx} className={styles.sampleBubbleBlock}>
                  {bubble.label && (
                    <div className={styles.sampleBubbleLabel}>{bubble.label}</div>
                  )}
                  <div className={styles.lineBubble}>{bubble.text}</div>
                </div>
              );
            })}
          </div>
          <p className={styles.modalFootnote}>
            ※ 曲名・イベント名・日付・金額・URL等はプレビュー用のダミー値です。現在の入力値（N日前・清算期限日等）が反映されています。
          </p>
        </div>

        <div className={styles.modalFooter}>
          <button type="button" className={styles.modalOkBtn} onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
