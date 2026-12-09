"use client";

import React, { useState } from "react";
import { showDialog } from "@/src/lib/functions";
import {
  formatRemindDayLabel,
  MAX_REMIND_DAYS,
  MIN_REMIND_DAYS,
} from "../lib/remind-days";
import styles from "../views/AppSettings.module.css";

interface RemindDaysFieldProps {
  idPrefix: string;
  title: string;
  description?: string;
  presets: number[];
  value: number[];
  onChange: (next: number[]) => void;
  onPreviewSample?: () => void;
}

export function RemindDaysField({
  idPrefix,
  title,
  description,
  presets,
  value,
  onChange,
  onPreviewSample,
}: RemindDaysFieldProps) {
  const [customInput, setCustomInput] = useState("");

  const toggleDay = (day: number) => {
    if (value.includes(day)) {
      onChange(value.filter(d => d !== day));
    } else {
      onChange([...value, day].sort((a, b) => b - a));
    }
  };

  const handleAddCustom = async () => {
    const trimmed = customInput.trim();
    if (!trimmed) return;
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < MIN_REMIND_DAYS || parsed > MAX_REMIND_DAYS) {
      await showDialog(`${MIN_REMIND_DAYS}〜${MAX_REMIND_DAYS}の整数で入力してください。`, true);
      return;
    }
    if (!value.includes(parsed)) {
      onChange([...value, parsed].sort((a, b) => b - a));
    }
    setCustomInput("");
  };

  return (
    <div className={styles.subSettingBlock}>
      <div className={styles.subSettingHeader}>
        <span className={styles.subSettingTitle}>{title}</span>
        <div className={styles.subSettingHeaderRight}>
          <span className={styles.subSettingSummary}>
            {value.length > 0 ? value.map(formatRemindDayLabel).join("・") : "未選択"}
          </span>
          {onPreviewSample && (
            <button
              type="button"
              className={styles.sampleBtn}
              onClick={onPreviewSample}
              aria-label={`${title}のメッセージサンプルを見る`}
            >
              <i className="fa-regular fa-eye" aria-hidden="true" /> サンプル
            </button>
          )}
        </div>
      </div>
      {description && <p className={styles.subSettingDesc}>{description}</p>}

      <div className={styles.presetGrid} role="group" aria-label={title}>
        {presets.map(day => {
          const isSelected = value.includes(day);
          const label = formatRemindDayLabel(day);
          return (
            <button
              key={day}
              type="button"
              role="checkbox"
              aria-checked={isSelected}
              aria-label={`${title} ${label}`}
              className={`${styles.presetButton} ${isSelected ? styles.presetButtonActive : ""}`}
              onClick={() => toggleDay(day)}
            >
              <span className={styles.presetCheck} aria-hidden="true">
                {isSelected && <i className="fa-solid fa-check" />}
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      <div className={styles.customInputRow}>
        <input
          id={`${idPrefix}-custom`}
          type="number"
          min={MIN_REMIND_DAYS}
          max={MAX_REMIND_DAYS}
          value={customInput}
          onChange={e => setCustomInput(e.target.value)}
          placeholder="任意日数"
          aria-label={`${title} 任意日数を追加`}
          className={styles.customInput}
        />
        <span className={styles.unitText}>日前</span>
        <button
          type="button"
          className={styles.addDayBtn}
          aria-label={`${title} に追加`}
          onClick={handleAddCustom}
        >
          <i className="fa-solid fa-plus" /> 追加
        </button>
      </div>

      {value.length > 0 ? (
        <div className={styles.selectedChips}>
          {value.map(day => {
            const label = formatRemindDayLabel(day);
            return (
              <span key={day} className={styles.selectedChip}>
                <span>{label}</span>
                <button
                  type="button"
                  className={styles.removeChipBtn}
                  onClick={() => onChange(value.filter(d => d !== day))}
                  aria-label={`${title}の${label}を削除`}
                >
                  ×
                </button>
              </span>
            );
          })}
        </div>
      ) : (
        <p className={styles.emptyWarning}>※ 1つ以上選択してください。</p>
      )}
    </div>
  );
}
