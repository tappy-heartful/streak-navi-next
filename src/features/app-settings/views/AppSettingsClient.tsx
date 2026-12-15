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
  DAY_OF_WEEK_OPTIONS,
  getDayOfWeekLabel,
  MAX_INTERVAL_DAYS,
  MAX_MONTH_DAY,
  MAX_RECENT_WEEKS,
  MIN_INTERVAL_DAYS,
  MIN_MONTH_DAY,
  MIN_RECENT_WEEKS,
  normalizeAppSettings,
  PRESET_ACCEPTANCE_DAYS,
  PRESET_ATTENDANCE_DAYS,
  PRESET_TODO_DAYS,
} from "../lib/remind-days";
import {
  buildNotificationSamplePreview,
  SampleMessageKey,
} from "../lib/notification-samples";
import { RemindDaysField } from "../components/RemindDaysField";
import { SampleMessageModal } from "../components/SampleMessageModal";
import styles from "./AppSettings.module.css";

type Props = {
  initialSettings: AppSettings;
};

function toEditableSettings(settings: AppSettings): SaveAppSettingsInput {
  const normalized = normalizeAppSettings(settings as unknown as Record<string, unknown>);
  return {
    weeklyGroupNoticeEnabled: normalized.weeklyGroupNoticeEnabled,
    weeklyGroupNoticeDayOfWeek: normalized.weeklyGroupNoticeDayOfWeek,
    weeklyGroupNoticeRecentWeeks: normalized.weeklyGroupNoticeRecentWeeks,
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
  const [activeSampleKey, setActiveSampleKey] = useState<SampleMessageKey | null>(null);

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

  const activeSamplePreview = useMemo(() => {
    if (!activeSampleKey) return null;
    return buildNotificationSamplePreview(activeSampleKey, form);
  }, [activeSampleKey, form]);

  const updateNumberField = (
    key:
      | "weeklyGroupNoticeRecentWeeks"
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
      { label: "新着録音・録画／掲示板の対象期間", value: form.weeklyGroupNoticeRecentWeeks, min: MIN_RECENT_WEEKS, max: MAX_RECENT_WEEKS },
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

    const confirmed = await showDialog("LINE自動通知のアプリ設定を保存しますか？");
    if (!confirmed) return;

    showSpinner();
    try {
      await saveAppSettings(form, userData.id);
      setSavedForm(form);
      hideSpinner();
      await writeLog({
        dataId: "appSettings",
        action: "アプリ設定更新（LINE通知設定）",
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
        {/* カード1: 全体LINE 通知設定 */}
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>
              <i className="fa-solid fa-users" /> 全体LINE 通知設定
            </h2>
            <span className={styles.groupBadge}>全体LINE</span>
          </div>

          <p className={styles.description}>
            バンド全体LINEグループへ自動送信する案内のON/OFFや送信タイミングを設定します。
            各「サンプル」ボタンから実際の送信イメージを確認できます。
          </p>

          {/* 週次お知らせ（ホーム画面共通） */}
          <div className={styles.subSettingBlock}>
            <div className={styles.subSettingHeader}>
              <span className={styles.subSettingTitle}>週1回のお知らせ（ホーム画面共通）</span>
              <div className={styles.subSettingHeaderRight}>
                <span
                  className={
                    form.weeklyGroupNoticeEnabled
                      ? styles.subSettingSummary
                      : styles.subSettingSummaryOff
                  }
                >
                  {form.weeklyGroupNoticeEnabled
                    ? `毎週 ${getDayOfWeekLabel(form.weeklyGroupNoticeDayOfWeek)}（直近${form.weeklyGroupNoticeRecentWeeks}週間）`
                    : "送信しない"}
                </span>
                <button
                  type="button"
                  className={styles.sampleBtn}
                  onClick={() => setActiveSampleKey("weekly_group")}
                  aria-label="週1回のお知らせのメッセージサンプルを見る"
                >
                  <i className="fa-regular fa-eye" aria-hidden="true" /> サンプル
                </button>
              </div>
            </div>
            <p className={styles.subSettingDesc}>
              ホーム画面の「お知らせ」と同じ内容（次のイベントの「あとN日」表示・受付中の投票/募集/日程調整・譜割り・今後の予定）に加え、直近{form.weeklyGroupNoticeRecentWeeks}週間の新着録音・録画および全体向け掲示板を週1回全体LINEへ送信します。
            </p>

            {/* 送る / 送らない 切替 */}
            <div
              className={styles.toggleRow}
              role="radiogroup"
              aria-label="全体LINE週次お知らせの送信有無"
            >
              <button
                type="button"
                role="radio"
                aria-checked={form.weeklyGroupNoticeEnabled}
                className={`${styles.toggleBtn} ${
                  form.weeklyGroupNoticeEnabled ? styles.toggleBtnActive : ""
                }`}
                onClick={() => setForm(prev => ({ ...prev, weeklyGroupNoticeEnabled: true }))}
              >
                <i className="fa-solid fa-bell" aria-hidden="true" /> 送る
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!form.weeklyGroupNoticeEnabled}
                className={`${styles.toggleBtn} ${
                  !form.weeklyGroupNoticeEnabled ? styles.toggleBtnOff : ""
                }`}
                onClick={() => setForm(prev => ({ ...prev, weeklyGroupNoticeEnabled: false }))}
              >
                <i className="fa-solid fa-bell-slash" aria-hidden="true" /> 送らない
              </button>
            </div>

            {/* 曜日選択（デフォルト土曜）＆ 新着対象期間（デフォルト4週間） */}
            {form.weeklyGroupNoticeEnabled && (
              <>
                <div
                  className={styles.dayGrid}
                  role="radiogroup"
                  aria-label="全体LINE週次お知らせの送信曜日"
                >
                  {DAY_OF_WEEK_OPTIONS.map(opt => {
                    const isSelected = form.weeklyGroupNoticeDayOfWeek === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        aria-label={`週次お知らせ曜日 ${opt.fullLabel}`}
                        className={`${styles.dayButton} ${
                          isSelected ? styles.dayButtonActive : ""
                        } ${
                          opt.value === 0
                            ? styles.daySunday
                            : opt.value === 6
                            ? styles.daySaturday
                            : ""
                        }`}
                        onClick={() =>
                          setForm(prev => ({ ...prev, weeklyGroupNoticeDayOfWeek: opt.value }))
                        }
                      >
                        <span className={styles.dayShort}>{opt.shortLabel}</span>
                        <span className={styles.daySub}>{opt.fullLabel}</span>
                      </button>
                    );
                  })}
                </div>

                <div className={styles.numberSettingRow} style={{ marginTop: "12px" }}>
                  <div className={styles.numberSettingInfo}>
                    <label className={styles.subSettingTitle} htmlFor="weekly-recent-weeks">
                      新着録音・録画／掲示板の対象期間
                    </label>
                    <span className={styles.subSettingDesc}>
                      直近何週間以内に登録された録音・録画および全体向け掲示板を含めるか（デフォルト：4週間）
                    </span>
                  </div>
                  <div className={styles.numberInputGroup}>
                    <span className={styles.numberPrefix}>直近</span>
                    <input
                      id="weekly-recent-weeks"
                      type="number"
                      min={MIN_RECENT_WEEKS}
                      max={MAX_RECENT_WEEKS}
                      className={styles.numberInput}
                      value={form.weeklyGroupNoticeRecentWeeks}
                      onChange={e => updateNumberField("weeklyGroupNoticeRecentWeeks", e.target.value)}
                    />
                    <span className={styles.numberUnit}>週間</span>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className={styles.numberSettingList}>
            <div className={styles.numberSettingRow}>
              <div className={styles.numberSettingInfo}>
                <div className={styles.inlineTitleRow}>
                  <label className={styles.subSettingTitle} htmlFor="yesterday-event-days">
                    イベント後の経費・旅費補助案内
                  </label>
                  <button
                    type="button"
                    className={styles.sampleBtn}
                    onClick={() => setActiveSampleKey("yesterday_event")}
                    aria-label="イベント後の経費・旅費補助案内のメッセージサンプルを見る"
                  >
                    <i className="fa-regular fa-eye" aria-hidden="true" /> サンプル
                  </button>
                </div>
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
                <div className={styles.inlineTitleRow}>
                  <label className={styles.subSettingTitle} htmlFor="season-notice-day">
                    会計シーズン清算案内（送信日）
                  </label>
                  <button
                    type="button"
                    className={styles.sampleBtn}
                    onClick={() => setActiveSampleKey("season_settlement")}
                    aria-label="会計シーズン清算案内のメッセージサンプルを見る"
                  >
                    <i className="fa-regular fa-eye" aria-hidden="true" /> サンプル
                  </button>
                </div>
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

        {/* カード2: 個人LINE 通知タイミング設定 */}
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
            onPreviewSample={() => setActiveSampleKey("attendance_card")}
          />

          <RemindDaysField
            idPrefix="acceptance-start"
            title="日程調整・曲募集・曲投票（受付開始案内）"
            description="受付開始日の何日前に未回答者へ案内を送信するか（0＝開始当日）"
            presets={PRESET_ACCEPTANCE_DAYS}
            value={form.acceptanceStartRemindDaysBefore}
            onChange={next => setForm(prev => ({ ...prev, acceptanceStartRemindDaysBefore: next }))}
            onPreviewSample={() => setActiveSampleKey("acceptance_start")}
          />

          <RemindDaysField
            idPrefix="acceptance-end"
            title="日程調整・曲募集・曲投票（受付終了リマインド）"
            description="受付終了日の何日前に未回答者へ締切リマインドを送信するか（0＝締切当日）"
            presets={PRESET_ACCEPTANCE_DAYS}
            value={form.acceptanceEndRemindDaysBefore}
            onChange={next => setForm(prev => ({ ...prev, acceptanceEndRemindDaysBefore: next }))}
            onPreviewSample={() => setActiveSampleKey("acceptance_end")}
          />

          <RemindDaysField
            idPrefix="todo-before"
            title="TODO 期限前リマインド"
            description="TODO期限日の何日前に担当者へリマインドを送信するか（0＝当日）"
            presets={PRESET_TODO_DAYS}
            value={form.todoRemindDaysBefore}
            onChange={next => setForm(prev => ({ ...prev, todoRemindDaysBefore: next }))}
            onPreviewSample={() => setActiveSampleKey("todo_before")}
          />

          <div className={styles.numberSettingList}>
            <div className={styles.numberSettingRow}>
              <div className={styles.numberSettingInfo}>
                <div className={styles.inlineTitleRow}>
                  <label className={styles.subSettingTitle} htmlFor="todo-overdue-interval">
                    TODO 期限超過リマインド間隔
                  </label>
                  <button
                    type="button"
                    className={styles.sampleBtn}
                    onClick={() => setActiveSampleKey("todo_overdue")}
                    aria-label="TODO期限超過リマインドのメッセージサンプルを見る"
                  >
                    <i className="fa-regular fa-eye" aria-hidden="true" /> サンプル
                  </button>
                </div>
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
                <div className={styles.inlineTitleRow}>
                  <label className={styles.subSettingTitle} htmlFor="travel-interval">
                    旅費補助 未提出リマインド間隔
                  </label>
                  <button
                    type="button"
                    className={styles.sampleBtn}
                    onClick={() => setActiveSampleKey("travel_subsidy")}
                    aria-label="旅費補助未提出リマインドのメッセージサンプルを見る"
                  >
                    <i className="fa-regular fa-eye" aria-hidden="true" /> サンプル
                  </button>
                </div>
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
                <div className={styles.inlineTitleRow}>
                  <label className={styles.subSettingTitle} htmlFor="accounting-interval">
                    会計精算 未入金・受取証跡リマインド間隔
                  </label>
                  <button
                    type="button"
                    className={styles.sampleBtn}
                    onClick={() => setActiveSampleKey("accounting_remind")}
                    aria-label="会計精算リマインドのメッセージサンプルを見る"
                  >
                    <i className="fa-regular fa-eye" aria-hidden="true" /> サンプル
                  </button>
                </div>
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

      <SampleMessageModal
        preview={activeSamplePreview}
        onClose={() => setActiveSampleKey(null)}
      />
    </BaseLayout>
  );
}
