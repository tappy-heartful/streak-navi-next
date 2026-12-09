"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AppSettings, DayOfWeek } from "@/src/lib/firestore/types";
import { useAuth } from "@/src/contexts/AuthContext";
import { useBreadcrumb } from "@/src/contexts/BreadcrumbContext";
import { BaseLayout } from "@/src/components/Layout/BaseLayout";
import { FormFooter } from "@/src/components/Form/FormFooter";
import { showDialog, showSpinner, hideSpinner, writeLog } from "@/src/lib/functions";
import { saveAppSettings } from "../api/app-settings-client-service";
import { DAY_OF_WEEK_OPTIONS, getDayOfWeekLabel } from "../lib/day-of-week";
import styles from "./AppSettings.module.css";

type Props = {
  initialSettings: AppSettings;
};

export function AppSettingsClient({ initialSettings }: Props) {
  const router = useRouter();
  const { userData, loading } = useAuth();
  const { setBreadcrumbs } = useBreadcrumb();

  const canEdit = Boolean(userData?.isSystemAdmin);
  const [weeklyLineDayOfWeek, setWeeklyLineDayOfWeek] = useState<DayOfWeek>(
    initialSettings.weeklyLineDayOfWeek
  );
  const [savedDayOfWeek, setSavedDayOfWeek] = useState<DayOfWeek>(
    initialSettings.weeklyLineDayOfWeek
  );

  useEffect(() => {
    setBreadcrumbs([{ title: "アプリ設定", href: "/app-settings" }]);
  }, [setBreadcrumbs]);

  useEffect(() => {
    if (loading) return;
    if (!canEdit) {
      showDialog("アプリ設定を行う権限がありません。", true).then(() => router.push("/home"));
    }
  }, [loading, canEdit, router]);

  const isDirty = weeklyLineDayOfWeek !== savedDayOfWeek;
  const selectedDayLabel = getDayOfWeekLabel(weeklyLineDayOfWeek);

  const handleSave = async () => {
    if (!userData?.id) return;
    const confirmed = await showDialog(
      `全体LINEの週次お知らせ曜日を「毎週 ${selectedDayLabel}」に保存しますか？`
    );
    if (!confirmed) return;

    showSpinner();
    try {
      await saveAppSettings({ weeklyLineDayOfWeek }, userData.id);
      setSavedDayOfWeek(weeklyLineDayOfWeek);
      hideSpinner();
      await writeLog({
        dataId: "appSettings",
        action: `アプリ設定更新（全体LINE週次通知曜日: ${selectedDayLabel}）`,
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

  return (
    <BaseLayout>
      <div className="page-header">
        <h1>
          <i className="fa-solid fa-gear" /> アプリ設定
        </h1>
      </div>

      <main className="container">
        {/* 全体LINE 週次通知設定カード */}
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>
              <i className="fa-brands fa-line" /> 全体LINE 週次お知らせ設定
            </h2>
            <span className={styles.currentBadge}>毎週 {getDayOfWeekLabel(savedDayOfWeek)}</span>
          </div>

          <p className={styles.description}>
            次のイベント（出欠受付中）のお知らせを、全体LINEへ週1回自動送信する曜日を設定します。
            通知内容はホーム画面の「お知らせ」と共通のロジックで生成されます。
          </p>

          <div className={styles.fieldBlock}>
            <label className={styles.fieldLabel}>通知する曜日</label>
            <div
              className={styles.dayGrid}
              role="radiogroup"
              aria-label="全体LINEの週次お知らせ曜日"
            >
              {DAY_OF_WEEK_OPTIONS.map((opt) => {
                const isSelected = weeklyLineDayOfWeek === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    className={`${styles.dayButton} ${isSelected ? styles.dayButtonActive : ""} ${
                      opt.value === 0 ? styles.daySunday : opt.value === 6 ? styles.daySaturday : ""
                    }`}
                    onClick={() => setWeeklyLineDayOfWeek(opt.value)}
                  >
                    <span className={styles.dayShort}>{opt.shortLabel}</span>
                    <span className={styles.daySub}>{opt.fullLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className={styles.previewNotice}>
            <i className="fa-solid fa-circle-info" aria-hidden="true" />
            <span>
              現在の選択：毎週 <strong>{selectedDayLabel}</strong> の定期実行時に、次のイベント案内を全体LINEへ送信します。
            </span>
          </div>

          <div className={styles.actions}>
            <button
              type="button"
              className={`save-button ${styles.saveBtn}`}
              onClick={handleSave}
              disabled={!isDirty}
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
                <strong>次のイベント案内（出欠受付中）</strong>：毎週 {getDayOfWeekLabel(savedDayOfWeek)} に送信（ホーム画面のお知らせと共通処理）
              </li>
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
