import { AppSettings } from "@/src/lib/firestore/types";
import { buildWeeklyGroupLineNotification } from "@/src/features/home/lib/announcement-builder";
import { buildAcceptanceReminderMessage } from "@/src/features/cron/lib/reminder-builder";
import { buildAttendanceReplyText } from "@/src/features/cron/lib/line-attendance-card";
import {
  buildTravelSubsidyApplyUrl,
  buildTravelSubsidyReminderMessage,
  buildVenueFeeApplyUrl,
} from "@/src/features/cron/lib/travel-subsidy-reminder";
import { formatRemindDayLabel, getDayOfWeekLabel } from "./remind-days";

export type SampleMessageKey =
  | "weekly_group"
  | "yesterday_event"
  | "season_settlement"
  | "attendance_card"
  | "acceptance_start"
  | "acceptance_end"
  | "todo_before"
  | "todo_overdue"
  | "travel_subsidy"
  | "accounting_remind";

export type SampleBubble =
  | {
      kind: "text";
      label?: string;
      text: string;
    }
  | {
      kind: "flex_attendance";
      label?: string;
      headerTitle: string;
      daysBadge: string;
      eventTitle: string;
      dateDisplay: string;
      placeName: string;
      bodyHint: string;
      buttons: { label: string; primary?: boolean }[];
      linkLabel: string;
      replySampleText: string;
    };

export interface NotificationSamplePreview {
  key: SampleMessageKey;
  title: string;
  channel: "group" | "individual";
  timingSummary: string;
  bubbles: SampleBubble[];
}

const SAMPLE_BASE_URL = "https://streak-navi.vercel.app";

export function buildNotificationSamplePreview(
  key: SampleMessageKey,
  settings: Omit<AppSettings, "updatedAt" | "updatedBy">
): NotificationSamplePreview {
  switch (key) {
    case "weekly_group": {
      const sampleDate = new Date("2026-12-12T00:00:00.000Z"); // 2026.12.12 (土) 09:00 JST
      const weekly = buildWeeklyGroupLineNotification(
        {
          events: [
            {
              id: "sample-ev-1",
              title: "冬ライブ本番",
              date: "2026.12.20",
              attendanceType: "attendance",
              allowAssign: true,
            },
            {
              id: "sample-ev-2",
              title: "1月通常練習",
              date: "2027.01.10",
              attendanceType: "attendance",
              allowAssign: false,
            },
            {
              id: "sample-adj-1",
              title: "2月合宿 日程調整",
              attendanceType: "schedule",
              acceptStartDate: "2026.12.10",
              acceptEndDate: "2026.12.20",
            },
          ],
          votes: [
            {
              id: "sample-vote-1",
              name: "春ライブ選曲投票",
              acceptStartDate: "2026.12.10",
              acceptEndDate: "2026.12.18",
            },
          ],
          calls: [
            {
              id: "sample-call-1",
              title: "夏ライブ候補曲募集",
              acceptStartDate: "2026.12.01",
              acceptEndDate: "2026.12.25",
            },
          ],
          recordings: [
            {
              id: "sample-rec-1",
              title: "第4回リハ 全体アーカイブ",
              date: "2026.12.06",
              category: "video",
              createdAt: sampleDate.getTime() - 5 * 24 * 60 * 60 * 1000,
            },
          ],
          boards: [
            {
              id: "sample-board-1",
              title: "冬ライブ当日の搬入・集合時間について",
              sectionId: null,
              createdAt: sampleDate.getTime() - 3 * 24 * 60 * 60 * 1000,
            },
          ],
        },
        SAMPLE_BASE_URL,
        sampleDate,
        { recentWeeks: settings.weeklyGroupNoticeRecentWeeks }
      );

      return {
        key,
        title: "週次お知らせ（ホーム画面共通）",
        channel: "group",
        timingSummary: settings.weeklyGroupNoticeEnabled
          ? `毎週 ${getDayOfWeekLabel(settings.weeklyGroupNoticeDayOfWeek)} に送信（新着録音・録画／掲示板：直近${settings.weeklyGroupNoticeRecentWeeks}週間）`
          : "現在OFF（送信停止中）",
        bubbles: [
          {
            kind: "text",
            label: "全体LINEグループへ送信されるメッセージ",
            text: weekly?.message || "お知らせはありません🍀",
          },
        ],
      };
    }

    case "yesterday_event": {
      return {
        key,
        title: "イベント後の経費・旅費補助案内",
        channel: "group",
        timingSummary: `イベント開催日の ${settings.yesterdayEventNoticeDaysAfter}日後 に送信`,
        bubbles: [
          {
            kind: "text",
            label: "全体LINEグループへ送信されるメッセージ",
            text:
              `お疲れ様です、先日の12/20の冬ライブ本番お疲れ様でした🍀\n\n` +
              `ーーーーーーーーーーーーーー\n\n` +
              `案内が遅くなってしまいましたが、参加してくださった方は以下より旅費補助申請をお願いいたします\n` +
              `※今回は東京都渋谷区在住の方は対象外です\n\n` +
              `⚠️シーズン内の旅費補助申請を忘れた場合、シーズン後のご自身への請求額が相対的に増えてしまいます。ご自身のため、お早めの申請をお願いします⚠️\n\n` +
              `▼ 今回の旅費補助申請はこちら\n` +
              `${buildTravelSubsidyApplyUrl(SAMPLE_BASE_URL, "sample-ev-1")}\n\n` +
              `ーーーーーーーーーーーーーー\n\n` +
              `なお、練習会場費（スタジオ代）などを立て替えてくださった方は、以下より申請をお願いいたします\n\n` +
              `▼ 練習会場費（スタジオ代）の申請はこちら\n` +
              `${buildVenueFeeApplyUrl(SAMPLE_BASE_URL, "sample-ev-1")}`,
          },
        ],
      };
    }

    case "season_settlement": {
      return {
        key,
        title: "会計シーズン清算案内",
        channel: "group",
        timingSummary: `四半期初月（1/4/7/10月）の ${settings.seasonSettlementNoticeDay}日 に送信（清算期限：同月${settings.seasonSettlementDeadlineDay}日まで）`,
        bubbles: [
          {
            kind: "text",
            label: "全体LINEグループへ送信されるメッセージ",
            text:
              `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
              `【バランス会計・秋シーズン 清算のお願い】\n` +
              `前シーズン（秋シーズン）の会計期間が終了しました！\n` +
              `参加メンバーの皆様は、以下のリンクより各自の精算額をご確認のうえ、清算手続きをお願いいたします。🙇‍♂️\n\n` +
              `⚠️ 清算期限: 1月${settings.seasonSettlementDeadlineDay}日まで ⚠️\n\n` +
              `▼ バランス会計確認画面はこちら\n` +
              `${SAMPLE_BASE_URL}/accounting/confirm?seasonId=2026-autumn\n\n` +
              `ーーーーーーーーーーーーーー\n` +
              `【清算・送金の手順】\n` +
              `① 上記リンクを開き、ご自身の「精算額（支払 または 受取）」を確認\n` +
              `②「支払」の方：\n` +
              `   PayPayアプリの「送る」より、シーズン担当（山田さん）へ精算額を送金してください\n` +
              `   ※担当者PayPay ID: sample_paypay_id\n` +
              `③「受取」の方：\n` +
              `   担当者からの送金をお待ちください（送金が完了すると画面に反映されます）\n` +
              `ーーーーーーーーーーーーーー`,
          },
        ],
      };
    }

    case "attendance_card": {
      const firstDay = settings.attendanceRemindDaysBefore[0] ?? 7;
      const daysBadge = firstDay === 0 ? "本日開催" : `あと${firstDay}日`;
      const timingSummary =
        settings.attendanceRemindDaysBefore.length > 0
          ? `開催日の ${settings.attendanceRemindDaysBefore.map(formatRemindDayLabel).join("・")} に未回答者のみへ送信`
          : "未設定";

      return {
        key,
        title: "イベント出欠確認（LINEカード回答）",
        channel: "individual",
        timingSummary,
        bubbles: [
          {
            kind: "flex_attendance",
            label: "未回答者の個人LINEへ届くFlexカード",
            headerTitle: "📅 イベント出欠確認",
            daysBadge,
            eventTitle: "冬ライブ本番",
            dateDisplay: "2026.12.20 (日)",
            placeName: "渋谷スタジオ A部屋",
            bodyHint: "まだ出欠が未回答のようです。下のボタンをタップしてそのまま回答できます！",
            buttons: [
              { label: "✋出ます！", primary: true },
              { label: "💤おやすみ" },
            ],
            linkLabel: "詳細を見る / コメント記入",
            replySampleText: buildAttendanceReplyText({
              title: "冬ライブ本番",
              date: "2026.12.20",
              statusName: "✋出ます！",
              isUpdate: false,
              eventUrl: `${SAMPLE_BASE_URL}/event/confirm?eventId=sample-ev-1`,
            }),
          },
        ],
      };
    }

    case "acceptance_start": {
      const sampleDays = settings.acceptanceStartRemindDaysBefore[0] ?? 0;
      const timingSummary =
        settings.acceptanceStartRemindDaysBefore.length > 0
          ? `受付開始日の ${settings.acceptanceStartRemindDaysBefore.map(formatRemindDayLabel).join("・")} に未回答者のみへ送信`
          : "未設定";
      return {
        key,
        title: "日程調整・曲募集・曲投票（受付開始案内）",
        channel: "individual",
        timingSummary,
        bubbles: [
          {
            kind: "text",
            label: `サンプル（日程調整・${formatRemindDayLabel(sampleDays)}）`,
            text: buildAcceptanceReminderMessage({
              kind: "event_adjust",
              phase: "start",
              daysBefore: sampleDays,
              title: "2月合宿 日程調整",
              acceptStartDate: "2026.12.10",
              acceptEndDate: "2026.12.20",
              url: `${SAMPLE_BASE_URL}/event/confirm?eventId=sample-adj-1`,
            }),
          },
        ],
      };
    }

    case "acceptance_end": {
      const sampleDays = settings.acceptanceEndRemindDaysBefore[0] ?? 0;
      const timingSummary =
        settings.acceptanceEndRemindDaysBefore.length > 0
          ? `受付終了日の ${settings.acceptanceEndRemindDaysBefore.map(formatRemindDayLabel).join("・")} に未回答者のみへ送信`
          : "未設定";
      return {
        key,
        title: "日程調整・曲募集・曲投票（受付終了リマインド）",
        channel: "individual",
        timingSummary,
        bubbles: [
          {
            kind: "text",
            label: `サンプル（曲投票・${formatRemindDayLabel(sampleDays)}）`,
            text: buildAcceptanceReminderMessage({
              kind: "vote",
              phase: "end",
              daysBefore: sampleDays,
              title: "春ライブ選曲投票",
              acceptStartDate: "2026.12.10",
              acceptEndDate: "2026.12.20",
              url: `${SAMPLE_BASE_URL}/vote/confirm?voteId=sample-vote-1`,
            }),
          },
        ],
      };
    }

    case "todo_before": {
      const sampleDays = settings.todoRemindDaysBefore[0] ?? 7;
      const remainingLabel = sampleDays === 0 ? "本日" : `${sampleDays}日後`;
      const timingSummary =
        settings.todoRemindDaysBefore.length > 0
          ? `期限日の ${settings.todoRemindDaysBefore.map(formatRemindDayLabel).join("・")} に担当者へ送信`
          : "未設定";
      return {
        key,
        title: "TODO 期限前リマインド",
        channel: "individual",
        timingSummary,
        bubbles: [
          {
            kind: "text",
            label: `サンプル（${formatRemindDayLabel(sampleDays)}）`,
            text:
              `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
              `【TODO期限前のリマインド】\n` +
              `担当として設定されているTODOの期限が${remainingLabel}となりましたので、お知らせいたします。\n\n` +
              `■ タイトル: ライブフライヤー入稿\n` +
              `■ 期限日: 2026.12.20 まで\n` +
              `■ 状態: 進行中\n\n` +
              `進捗状況に変化がございましたら、お手数ですがアプリよりステータスの更新をお願いいたします。\n\n` +
              `▼ TODOの確認・更新はこちら\n` +
              `${SAMPLE_BASE_URL}/issue/confirm?issueId=sample-issue-1\n\n` +
              `※本メッセージはTODOの期限日を基準に自動送信されています。`,
          },
        ],
      };
    }

    case "todo_overdue": {
      return {
        key,
        title: "TODO 期限超過リマインド",
        channel: "individual",
        timingSummary: `期限切れ翌日（1日後）および以降 ${settings.todoOverdueRemindIntervalDays}日ごと に担当者へ送信`,
        bubbles: [
          {
            kind: "text",
            label: "担当者へ送信されるメッセージ",
            text:
              `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
              `【TODO期限超過のリマインド】\n` +
              `担当として設定されているTODOが期限を超過しています。⚠️\n\n` +
              `■ タイトル: ライブフライヤー入稿\n` +
              `■ 期限日: 2026.12.20 まで (期限を1日過ぎています)\n` +
              `■ 状態: 進行中\n\n` +
              `進捗状況に変化がございましたら、お手数ですがアプリよりステータスの更新をお願いいたします。すでに完了している場合は、お早めにステータスを「実施済」に変更してください。\n\n` +
              `▼ TODOの確認・更新はこちら\n` +
              `${SAMPLE_BASE_URL}/issue/confirm?issueId=sample-issue-1\n\n` +
              `※本メッセージはTODOの期限日を基準に自動送信されています。`,
          },
        ],
      };
    }

    case "travel_subsidy": {
      return {
        key,
        title: "旅費補助 未提出リマインド",
        channel: "individual",
        timingSummary: `イベント開催日の ${settings.travelSubsidyRemindIntervalDays}日ごと に未申請の出席者へ送信`,
        bubbles: [
          {
            kind: "text",
            label: "① 居住地登録済み・未申請メンバー向け",
            text: buildTravelSubsidyReminderMessage({
              eventId: "sample-ev-1",
              eventTitle: "冬ライブ本番",
              dateStr: "12/20",
              baseUrl: SAMPLE_BASE_URL,
              isLocationUnregistered: false,
            }),
          },
          {
            kind: "text",
            label: "② 居住地未登録・未申請メンバー向け",
            text: buildTravelSubsidyReminderMessage({
              eventId: "sample-ev-1",
              eventTitle: "冬ライブ本番",
              dateStr: "12/20",
              baseUrl: SAMPLE_BASE_URL,
              isLocationUnregistered: true,
            }),
          },
        ],
      };
    }

    case "accounting_remind": {
      return {
        key,
        title: "会計精算 未入金・受取証跡リマインド",
        channel: "individual",
        timingSummary: `シーズン終了日の ${settings.accountingRemindIntervalDays}日ごと に未清算メンバー・担当者へ送信`,
        bubbles: [
          {
            kind: "text",
            label: "① 支払い未清算メンバー向け",
            text:
              `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
              `【バランス会計・お支払いのお願い】\n` +
              `「2026年 秋シーズン」の未払い分（未清算）がございます。⚠️\n` +
              `金額をご確認のうえ、送金担当者への送金をお願いいたします。🙇‍♂️\n\n` +
              `■ お支払い金額: ¥3,500\n` +
              `■ 送金担当者: 山田 さん (PayPay ID: sample_paypay_id)\n\n` +
              `▼ バランス会計の確認はこちら\n` +
              `${SAMPLE_BASE_URL}/accounting/confirm?seasonId=2026-autumn`,
          },
          {
            kind: "text",
            label: "② シーズン会計担当者（受取証跡未登録あり）向け",
            text:
              `お疲れ様です！Streak Navi コンシェルジュです🍀\n\n` +
              `【バランス会計・受取証跡アップロードのお願い】\n` +
              `「2026年 秋シーズン」について、送金完了後の受取証明（スクショ）が未提出のメンバーがいます。\n` +
              `（対象: 鈴木、佐藤）\n\n` +
              `以下の画面より送金状況をご確認のうえ、送金およびスクショのアップロードをお願いいたします。🙇‍♂️\n\n` +
              `▼ バランス会計確認・スクショアップロードはこちら\n` +
              `${SAMPLE_BASE_URL}/accounting/confirm?seasonId=2026-autumn`,
          },
        ],
      };
    }
  }
}
