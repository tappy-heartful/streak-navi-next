"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AppSettings } from "@/src/lib/firestore/types";
import { useAuth } from "@/src/contexts/AuthContext";
import { useBreadcrumb } from "@/src/contexts/BreadcrumbContext";
import { BaseLayout } from "@/src/components/Layout/BaseLayout";
import { FormFooter } from "@/src/components/Form/FormFooter";
import { showDialog, showSpinner, hideSpinner, writeLog } from "@/src/lib/functions";
import { saveAppSettings, SaveAppSettingsInput } from "../api/app-settings-client-service";
import {
  MAX_INTERVAL_DAYS,
  MAX_MONTH_DAY,
  MIN_INTERVAL_DAYS,
  MIN_MONTH_DAY,
  normalizeAppSettings,
  PRESET_ACCEPTANCE_DAYS,
  PRESET_ATTENDANCE_DAYS,
  PRESET_TODO_DAYS,
} from "../lib/remind-days";
import { RemindDaysField } from "../components/RemindDaysField";
import styles from "./AppSettings.module.css";

type Props = {
  initialSettings: AppSettings;
};

function toEditableSettings(settings: AppSettings): SaveAppSettingsInput {
  const normalized = normalizeAppSettings(settings as unknown as Record<string, unknown>);
  return {
    attendanceRemindDaysBefore: normalized.attendanceRemindDaysBefore,
    acceptanceStartRemindDaysBefore: normalized.acceptanceStartRemindDaysBefore,
    acceptanceEndRemindDaysBefore: normalized.acceptanceEndRemindDaysBefore,
    todoRemindDaysBefore: normalized.todoRemindDaysBefore,
    todoOverdueRemindIntervalDays: normalized.todoOverdueRemindIntervalDays,
    travelSubsidyRemindIntervalDays: normalized.travelSubsidyRemindIntervalDays,
    accountingRemindIntervalDays: normalized.accountingRemindIntervalDays,
    yesterdayEventNoticeDaysAfter: normalized.yesterdayEventNoticeDaysAfter,
    seasonSettlementNoticeDay: normalized.seasonSettlementNoticeDay,
    seasonSettlementDeadlineDay: normalized.seasonSettlementDeadlineDay,
  };
}

export function AppSettingsClient({ initialSettings }: Props) {
  const router = useRouter();
  const { userData, loading } = useAuth();
  const { setBreadcrumbs } = useBreadcrumb();

  const canEdit = Boolean(userData?.isSystemAdmin);
  const initialEditable = useMemo(() => toEditableSettings(initialSettings), [initialSettings]);

  const [form, setForm] = useState<SaveAppSettingsInput>(initialEditable);
  const [savedForm, setSavedForm] = useState<SaveAppSettingsInput>(initialEditable);

  useEffect(() => {
    setBreadcrumbs([{ title: "アプリ設定", href: "/app-settings" }]);
  }, [setBreadcrumbs]);

  useEffect(() => {
    if (loading) return;
    if (!canEdit) {
      showDialog("アプリ設定を行う権限がありません。", true).then(() => router.push("/home"));
    }
  }, [loading, canEdit, router]);

  const isDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(savedForm),
    [form, savedForm]
  );

  const hasEmptyDayArray =
    form.attendanceRemindDaysBefore.length === 0 ||
    form.acceptanceStartRemindDaysBefore.length === 0 ||
    form.acceptanceEndRemindDaysBefore.length === 0 ||
    form.todoRemindDaysBefore.length === 0;

  const updateNumberField = (
    key:
      | "todoOverdueRemindIntervalDays"
      | "travelSubsidyRemindIntervalDays"
      | "accountingRemindIntervalDays"
      | "yesterdayEventNoticeDaysAfter"
      | "seasonSettlementNoticeDay"
      | "seasonSettlementDeadlineDay",
    raw: string
  ) => {
    const parsed = parseInt(raw, 10);
    setForm(prev => ({
      ...prev,
      [key]: Number.isNaN(parsed) ? 0 : parsed,
    }));
  };

  const handleReset = () => {
    setForm(savedForm);
  };

  const handleSave = async () => {
    if (!userData?.id) return;

    if (hasEmptyDayArray) {
      await showDialog("各N日前リマインド設定は、1つ以上のタイミングを選択してください。", true);
      return;
    }

    const intervalFields: { label: string; value: number; min: number; max: number }[] = [
      { label: "TODO期限超過後の間隔", value: form.todoOverdueRemindIntervalDays, min: MIN_INTERVAL_DAYS, max: MAX_INTERVAL_DAYS },
      { label: "旅費補助未提出リマインド間隔", value: form.travelSubsidyRemindIntervalDays, min: MIN_INTERVAL_DAYS, max: MAX_INTERVAL_DAYS },
      { label: "会計精算リマインド間隔", value: form.accountingRemindIntervalDays, min: MIN_INTERVAL_DAYS, max: MAX_INTERVAL_DAYS },
      { label: "イベント後の経費・旅費補助案内", value: form.yesterdayEventNoticeDaysAfter, min: MIN_INTERVAL_DAYS, max: MAX_INTERVAL_DAYS },
      { label: "会計シーズン清算案内の送信日", value: form.seasonSettlementNoticeDay, min: MIN_MONTH_DAY, max: MAX_MONTH_DAY },
      { label: "会計シーズン清算案内の清算期限日", value: form.seasonSettlementDeadlineDay, min: MIN_MONTH_DAY, max: MAX_MONTH_DAY },
    ];

    for (const f of intervalFields) {
      if (!Number.isInteger(f.value) || f.value < f.min || f.value > f.max) {
        await showDialog(`「${f.label}」は ${f.min}〜${f.max} の整数で入力してください。`, true);
        return;
      }
    }

    const confirmed = await showDialog("LINE自動通知タイミングのアプリ設定を保存しますか？");
    if (!confirmed) return;

    showSpinner();
    try {
      await saveAppSettings(form, userData.id);
      setSavedForm(form);
      hideSpinner();
      await writeLog({
        dataId: "appSettings",
        action: "アプリ設定更新（LINE通知タイミング）",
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
        {/* カード1: 個人LINE 通知タイミング設定 */}
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>
              <i className="fa-brands fa-line" /> 個人LINE 通知タイミング設定
            </h2>
            <span className={styles.personalBadge}>個人LINE</span>
          </div>

          <p className={styles.description}>
            メンバー個人宛に自動送信されるリマインドの通知日（N日前・N日ごと）を設定します。
            イベント出欠・日程調整・曲募集・曲投票は<strong>未回答者のみ</strong>へ送信されます。
          </p>

          <RemindDaysField
            idPrefix="attendance"
            title="イベント出欠確認（カード回答）"
            description="開催日の何日前に未回答者へワンタップ回答カードを送信するか（0＝当日）"
            presets={PRESET_ATTENDANCE_DAYS}
            value={form.attendanceRemindDaysBefore}
            onChange={next => setForm(prev => ({ ...prev, attendanceRemindDaysBefore: next }))}
          />

          <RemindDaysField
            idPrefix="acceptance-start"
            title="日程調整・曲募集・曲投票（受付開始案内）"
            description="受付開始日の何日前に未回答者へ案内を送信するか（0＝開始当日）"
            presets={PRESET_ACCEPTANCE_DAYS}
            value={form.acceptanceStartRemindDaysBefore}
            onChange={next => setForm(prev => ({ ...prev, acceptanceStartRemindDaysBefore: next }))}
          />

          <RemindDaysField
            idPrefix="acceptance-end"
            title="日程調整・曲募集・曲投票（受付終了リマインド）"
            description="受付終了日の何日前に未回答者へ締切リマインドを送信するか（0＝締切当日）"
            presets={PRESET_ACCEPTANCE_DAYS}
            value={form.acceptanceEndRemindDaysBefore}
            onChange={next => setForm(prev => ({ ...prev, acceptanceEndRemindDaysBefore: next }))}
          />

          <RemindDaysField
            idPrefix="todo-before"
            title="TODO 期限前リマインド"
            description="TODO期限日の何日前に担当者へリマインドを送信するか（0＝当日）"
            presets={PRESET_TODO_DAYS}
            value={form.todoRemindDaysBefore}
            onChange={next => setForm(prev => ({ ...prev, todoRemindDaysBefore: next }))}
          />

          <div className={styles.numberSettingList}>
            <div className={styles.numberSettingRow}>
              <div className={styles.numberSettingInfo}>
                <label className={styles.subSettingTitle} htmlFor="todo-overdue-interval">
                  TODO 期限超過リマインド間隔
                </label>
                <span className={styles.subSettingDesc}>
                  期限切れ翌日（1日後）および以降 N日ごとに担当者へ送信
                </span>
              </div>
              <div className={styles.numberInputGroup}>
                <input
                  id="todo-overdue-interval"
                  type="number"
                  min={MIN_INTERVAL_DAYS}
                  max={MAX_INTERVAL_DAYS}
                  value={form.todoOverdueRemindIntervalDays}
                  onChange={e => updateNumberField("todoOverdueRemindIntervalDays", e.target.value)}
                  className={styles.smallNumberInput}
                />
                <span className={styles.unitText}>日ごと</span>
              </div>
            </div>

            <div className={styles.numberSettingRow}>
              <div className={styles.numberSettingInfo}>
                <label className={styles.subSettingTitle} htmlFor="travel-interval">
                  旅費補助 未提出リマインド間隔
                </label>
                <span className={styles.subSettingDesc}>
                  イベント開催日の N日ごとに未申請の出席者へ送信
                </span>
              </div>
              <div className={styles.numberInputGroup}>
                <input
                  id="travel-interval"
                  type="number"
                  min={MIN_INTERVAL_DAYS}
                  max={MAX_INTERVAL_DAYS}
                  value={form.travelSubsidyRemindIntervalDays}
                  onChange={e => updateNumberField("travelSubsidyRemindIntervalDays", e.target.value)}
                  className={styles.smallNumberInput}
                />
                <span className={styles.unitText}>日ごと</span>
              </div>
            </div>

            <div className={styles.numberSettingRow}>
              <div className={styles.numberSettingInfo}>
                <label className={styles.subSettingTitle} htmlFor="accounting-interval">
                  会計精算 未入金・受取証跡リマインド間隔
                </label>
                <span className={styles.subSettingDesc}>
                  シーズン終了日の N日ごとに未清算メンバー・担当者へ送信
                </span>
              </div>
              <div className={styles.numberInputGroup}>
                <input
                  id="accounting-interval"
                  type="number"
                  min={MIN_INTERVAL_DAYS}
                  max={MAX_INTERVAL_DAYS}
                  value={form.accountingRemindIntervalDays}
                  onChange={e => updateNumberField("accountingRemindIntervalDays", e.target.value)}
                  className={styles.smallNumberInput}
                />
                <span className={styles.unitText}>日ごと</span>
              </div>
            </div>
          </div>
        </section>

        {/* カード2: 全体LINE 通知タイミング設定 */}
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>
              <i className="fa-solid fa-users" /> 全体LINE 通知タイミング設定
            </h2>
            <span className={styles.groupBadge}>全体LINE</span>
          </div>

          <p className={styles.description}>
            バンド全体LINEグループへ自動送信する案内のタイミングを設定します。
          </p>

          <div className={styles.numberSettingList}>
            <div className={styles.numberSettingRow}>
              <div className={styles.numberSettingInfo}>
                <label className={styles.subSettingTitle} htmlFor="yesterday-event-days">
                  イベント後の経費・旅費補助案内
                </label>
                <span className={styles.subSettingDesc}>
                  イベント開催日の何日後に全体LINEへ送信するか（デフォルト：1日後＝翌日）
                </span>
              </div>
              <div className={styles.numberInputGroup}>
                <input
                  id="yesterday-event-days"
                  type="number"
                  min={MIN_INTERVAL_DAYS}
                  max={MAX_INTERVAL_DAYS}
                  value={form.yesterdayEventNoticeDaysAfter}
                  onChange={e => updateNumberField("yesterdayEventNoticeDaysAfter", e.target.value)}
                  className={styles.smallNumberInput}
                />
                <span className={styles.unitText}>日後</span>
              </div>
            </div>

            <div className={styles.numberSettingRow}>
              <div className={styles.numberSettingInfo}>
                <label className={styles.subSettingTitle} htmlFor="season-notice-day">
                  会計シーズン清算案内（送信日）
                </label>
                <span className={styles.subSettingDesc}>
                  四半期初月（1月・4月・7月・10月）の何日に送信するか（デフォルト：1日）
                </span>
              </div>
              <div className={styles.numberInputGroup}>
                <input
                  id="season-notice-day"
                  type="number"
                  min={MIN_MONTH_DAY}
                  max={MAX_MONTH_DAY}
                  value={form.seasonSettlementNoticeDay}
                  onChange={e => updateNumberField("seasonSettlementNoticeDay", e.target.value)}
                  className={styles.smallNumberInput}
                />
                <span className={styles.unitText}>日</span>
              </div>
            </div>

            <div className={styles.numberSettingRow}>
              <div className={styles.numberSettingInfo}>
                <label className={styles.subSettingTitle} htmlFor="season-deadline-day">
                  会計シーズン清算案内（案内文の清算期限日）
                </label>
                <span className={styles.subSettingDesc}>
                  案内メッセージ内に記載する「〇月N日まで」の日付（デフォルト：7日）
                </span>
              </div>
              <div className={styles.numberInputGroup}>
                <input
                  id="season-deadline-day"
                  type="number"
                  min={MIN_MONTH_DAY}
                  max={MAX_MONTH_DAY}
                  value={form.seasonSettlementDeadlineDay}
                  onChange={e => updateNumberField("seasonSettlementDeadlineDay", e.target.value)}
                  className={styles.smallNumberInput}
                />
                <span className={styles.unitText}>日まで</span>
              </div>
            </div>
          </div>
        </section>

        {/* 保存・リセットボタン */}
        <div className={styles.actions}>
          <button
            type="button"
            className={`clear-button ${styles.resetBtn}`}
            onClick={handleReset}
            disabled={!isDirty}
          >
            元に戻す
          </button>
          <button
            type="button"
            className={`save-button ${styles.saveBtn}`}
            onClick={handleSave}
            disabled={!isDirty || hasEmptyDayArray}
          >
            <i className="fa-solid fa-floppy-disk" /> 設定を保存する
          </button>
        </div>
      </main>

      <FormFooter backHref="/home" backText="ホーム" />
    </BaseLayout>
  );
}
