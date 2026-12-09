"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppSettings } from "@/src/lib/firestore/types";
import { useAuth } from "@/src/contexts/AuthContext";
import { useBreadcrumb } from "@/src/contexts/BreadcrumbContext";
import { BaseLayout } from "@/src/components/Layout/BaseLayout";
import { FormFooter } from "@/src/components/Form/FormFooter";
import { showDialog, showSpinner, hideSpinner, writeLog } from "@/src/lib/functions";
import { saveAppSettings } from "../api/app-settings-client-service";
import {
  formatRemindDayLabel,
  MAX_REMIND_DAYS,
  MIN_REMIND_DAYS,
  normalizeAttendanceRemindDays,
  PRESET_REMIND_DAYS,
} from "../lib/remind-days";
import styles from "./AppSettings.module.css";

type Props = {
  initialSettings: AppSettings;
};

export function AppSettingsClient({ initialSettings }: Props) {
  const router = useRouter();
  const { userData, loading } = useAuth();
  const { setBreadcrumbs } = useBreadcrumb();

  const canEdit = Boolean(userData?.isSystemAdmin);
  const initialDays = normalizeAttendanceRemindDays(initialSettings.attendanceRemindDaysBefore);

  const [remindDays, setRemindDays] = useState<number[]>(initialDays);
  const [savedDays, setSavedDays] = useState<number[]>(initialDays);
  const [customDayInput, setCustomDayInput] = useState<string>("");

  useEffect(() => {
    setBreadcrumbs([{ title: "アプリ設定", href: "/app-settings" }]);
  }, [setBreadcrumbs]);

  useEffect(() => {
    if (loading) return;
    if (!canEdit) {
      showDialog("アプリ設定を行う権限がありません。", true).then(() => router.push("/home"));
    }
  }, [loading, canEdit, router]);

  const isDirty =
    remindDays.length !== savedDays.length ||
    remindDays.some((d, idx) => d !== savedDays[idx]);

  const togglePresetDay = (day: number) => {
    setRemindDays(prev => {
      if (prev.includes(day)) {
        return prev.filter(d => d !== day);
      }
      return [...prev, day].sort((a, b) => b - a);
    });
  };

  const handleAddCustomDay = async () => {
    const trimmed = customDayInput.trim();
    if (!trimmed) return;
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < MIN_REMIND_DAYS || parsed > MAX_REMIND_DAYS) {
      await showDialog(`${MIN_REMIND_DAYS}〜${MAX_REMIND_DAYS}の整数で入力してください。`, true);
      return;
    }
    if (!remindDays.includes(parsed)) {
      setRemindDays(prev => [...prev, parsed].sort((a, b) => b - a));
    }
    setCustomDayInput("");
  };

  const handleRemoveDay = (day: number) => {
    setRemindDays(prev => prev.filter(d => d !== day));
  };

  const handleSave = async () => {
    if (!userData?.id) return;
    if (remindDays.length === 0) {
      await showDialog("通知タイミングを1つ以上設定してください。", true);
      return;
    }

    const summaryText = remindDays.map(formatRemindDayLabel).join("・");
    const confirmed = await showDialog(
      `イベント出欠の個人LINEリマインドを「${summaryText}」に保存しますか？`
    );
    if (!confirmed) return;

    showSpinner();
    try {
      await saveAppSettings({ attendanceRemindDaysBefore: remindDays }, userData.id);
      setSavedDays([...remindDays]);
      hideSpinner();
      await writeLog({
        dataId: "appSettings",
        action: `アプリ設定更新（出欠リマインド: ${summaryText}）`,
      });
      await showDialog("アプリ設定を保存しました", true);
      router.refresh();
    } catch (err) {
      hideSpinner();
      console.error(err);
      await writeLog({
        dataId: "appSettings",
        action: "アプリ設定更新",
        status: "error",
        errorDetail: { message: (err as Error).message },
      });
      await showDialog("設定の保存に失敗しました", true);
    }
  };

  if (loading || !canEdit) {
    return (
      <BaseLayout>
        <div className={styles.loadingBox}>権限を確認中...</div>
      </BaseLayout>
    );
  }

  const savedSummaryLabel = savedDays.map(formatRemindDayLabel).join("・");

  return (
    <BaseLayout>
      <div className="page-header">
        <h1>
          <i className="fa-solid fa-gear" /> アプリ設定
        </h1>
      </div>

      <main className="container">
        {/* イベント出欠 個人LINEリマインド設定カード */}
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>
              <i className="fa-brands fa-line" /> イベント出欠 個人LINEリマインド設定
            </h2>
            <span className={styles.currentBadge}>{savedSummaryLabel}</span>
          </div>

          <p className={styles.description}>
            開催日までの指定タイミング（N日前）に、<strong>出欠未回答のメンバーのみ</strong>へ個人LINEでカード形式（ワンタップ回答）の出欠確認を自動送信します。
            複数日を設定することもできます（0＝当日）。
          </p>

          {/* 定番プリセット */}
          <div className={styles.fieldBlock}>
            <label className={styles.fieldLabel}>定番タイミングから選択（複数選択可）</label>
            <div className={styles.presetGrid} role="group" aria-label="定番リマインド日数">
              {PRESET_REMIND_DAYS.map(day => {
                const isSelected = remindDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    role="checkbox"
                    aria-checked={isSelected}
                    className={`${styles.presetButton} ${isSelected ? styles.presetButtonActive : ""}`}
                    onClick={() => togglePresetDay(day)}
                  >
                    <span className={styles.presetCheck} aria-hidden="true">
                      {isSelected && <i className="fa-solid fa-check" />}
                    </span>
                    <span>{formatRemindDayLabel(day)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 任意の日数追加 */}
          <div className={styles.fieldBlock}>
            <label className={styles.fieldLabel} htmlFor="custom-remind-day">
              任意の日数を追加（{MIN_REMIND_DAYS}〜{MAX_REMIND_DAYS}日前）
            </label>
            <div className={styles.customInputRow}>
              <input
                id="custom-remind-day"
                type="number"
                min={MIN_REMIND_DAYS}
                max={MAX_REMIND_DAYS}
                value={customDayInput}
                onChange={e => setCustomDayInput(e.target.value)}
                placeholder="例: 5"
                className={styles.customInput}
              />
              <span className={styles.unitText}>日前</span>
              <button
                type="button"
                className={styles.addDayBtn}
                onClick={handleAddCustomDay}
              >
                <i className="fa-solid fa-plus" /> 追加
              </button>
            </div>
          </div>

          {/* 選択中タイミング一覧 */}
          <div className={styles.fieldBlock}>
            <label className={styles.fieldLabel}>設定中の通知タイミング</label>
            {remindDays.length > 0 ? (
              <div className={styles.selectedChips}>
                {remindDays.map(day => (
                  <span key={day} className={styles.selectedChip}>
                    <span>{formatRemindDayLabel(day)}</span>
                    <button
                      type="button"
                      className={styles.removeChipBtn}
                      onClick={() => handleRemoveDay(day)}
                      aria-label={`${formatRemindDayLabel(day)}を削除`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className={styles.emptyWarning}>
                ※ 少なくとも1つ以上のタイミングを選択してください。
              </p>
            )}
          </div>

          <div className={styles.previewNotice}>
            <i className="fa-solid fa-circle-info" aria-hidden="true" />
            <span>
              {remindDays.length > 0 ? (
                <>
                  イベント開催日の <strong>{remindDays.map(formatRemindDayLabel).join("・")}</strong> に、出欠未回答メンバーへカード回答付き個人LINEを送信します。
                </>
              ) : (
                "通知タイミングが未選択です。"
              )}
            </span>
          </div>

          <div className={styles.actions}>
            <button
              type="button"
              className={`save-button ${styles.saveBtn}`}
              onClick={handleSave}
              disabled={!isDirty || remindDays.length === 0}
            >
              <i className="fa-solid fa-floppy-disk" /> 設定を保存する
            </button>
          </div>
        </section>

        {/* 自動通知ルール一覧（参照用） */}
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>
              <i className="fa-solid fa-bell" /> 自動LINE通知の仕様一覧
            </h2>
          </div>

          <div className={styles.specGroup}>
            <h3 className={styles.specGroupTitle}>
              <span className={styles.groupBadge}>全体LINE</span>
            </h3>
            <ul className={styles.specList}>
              <li>
                <strong>経費・旅費補助申請案内</strong>：イベント開催日の翌日に送信
              </li>
              <li>
                <strong>会計シーズン清算案内</strong>：四半期初日（1/1・4/1・7/1・10/1）に送信
              </li>
            </ul>
          </div>

          <div className={styles.specGroup}>
            <h3 className={styles.specGroupTitle}>
              <span className={styles.personalBadge}>個人LINE</span>
            </h3>
            <ul className={styles.specList}>
              <li>
                <strong>イベント出欠確認（カード回答）</strong>：開催日の <strong>{savedSummaryLabel}</strong> に<strong>未回答者のみ</strong>へ送信（LINEカードからそのまま回答可能）
              </li>
              <li>
                <strong>日程調整・曲募集・曲投票リマインド</strong>：受付開始日・受付終了日に<strong>未回答者のみ</strong>へ送信
              </li>
              <li>
                <strong>TODO期限リマインド</strong>：期限の7日前・3日前・当日、および超過後（翌日・以降7日ごと）に担当者へ送信
              </li>
              <li>
                <strong>旅費補助未提出リマインド</strong>：イベント終了後7日ごとに未提出の出席者へ送信
              </li>
              <li>
                <strong>会計精算リマインド</strong>：シーズン終了後7日ごとに未清算メンバーおよび担当者へ送信
              </li>
            </ul>
          </div>
        </section>
      </main>

      <FormFooter backHref="/home" backText="ホーム" />
    </BaseLayout>
  );
}
