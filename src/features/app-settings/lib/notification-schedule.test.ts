import { describe, it, expect } from "vitest";
import {
  buildAcceptanceNotificationSchedule,
  buildEventNotificationSchedule,
  getDotDateWeekday,
  offsetDotDate,
} from "./notification-schedule";
import { DEFAULT_APP_SETTINGS } from "./remind-days";
import { AppSettings } from "@/src/lib/firestore/types";

describe("notification-schedule（LINE通知予定日ビルダー）", () => {
  it("offsetDotDate / getDotDateWeekday が月またぎや曜日を正確に計算する", () => {
    expect(offsetDotDate("2026.05.01", -1)).toBe("2026.04.30");
    expect(offsetDotDate("2026.05.01", 7)).toBe("2026.05.08");
    expect(offsetDotDate("invalid", 1)).toBeNull();
    // 2026.05.02 は土曜日
    expect(getDotDateWeekday("2026.05.02")).toBe("土");
  });

  it("出欠確認イベントの通知予定日（出欠カード・イベント後案内・旅費補助）を時系列順で構築する", () => {
    const settings: AppSettings = {
      ...DEFAULT_APP_SETTINGS,
      attendanceRemindDaysBefore: [14, 7, 1],
      yesterdayEventNoticeDaysAfter: 1,
      travelSubsidyRemindIntervalDays: 3,
    };

    const items = buildEventNotificationSchedule(
      {
        attendanceType: "attendance",
        date: "2026.05.15",
      },
      settings,
      "2026.05.08"
    );

    expect(items.map(i => `${i.date}:${i.label}:${i.channel}:${i.status}`)).toEqual([
      "2026.05.01:出欠確認（カード回答）:individual:past",
      "2026.05.08:出欠確認（カード回答）:individual:today",
      "2026.05.14:出欠確認（カード回答）:individual:upcoming",
      "2026.05.16:経費・旅費補助案内:group:upcoming",
      "2026.05.18:旅費補助 未提出リマインド:individual:upcoming",
    ]);

    expect(items[0].timingNote).toBe("開催14日前");
    expect(items[3].timingNote).toBe("開催翌日（1日後）");
    expect(items[4].timingNote).toBe("初回（以降3日ごと）");
  });

  it("出欠確認イベントで isAcceptingResponses === false の場合は出欠確認カード予定を出さない", () => {
    const items = buildEventNotificationSchedule(
      {
        attendanceType: "attendance",
        date: "2026.05.15",
        isAcceptingResponses: false,
      },
      DEFAULT_APP_SETTINGS,
      "2026.05.01"
    );

    expect(items.some(i => i.label === "出欠確認（カード回答）")).toBe(false);
    expect(items.some(i => i.label === "経費・旅費補助案内")).toBe(true);
  });

  it("日程調整イベント・曲投票・曲募集の受付開始／終了リマインドを構築し、同日重複時は終了リマインドを優先する", () => {
    const settings: AppSettings = {
      ...DEFAULT_APP_SETTINGS,
      acceptanceStartRemindDaysBefore: [0],
      acceptanceEndRemindDaysBefore: [3, 0],
    };

    // 開始 05.10、終了 05.13 → 終了3日前(05.10)と開始当日(05.10)が重複するため終了を優先
    const items = buildAcceptanceNotificationSchedule(
      {
        acceptStartDate: "2026.05.10",
        acceptEndDate: "2026.05.13",
      },
      settings,
      "2026.05.10"
    );

    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      date: "2026.05.10",
      label: "受付終了リマインド",
      timingNote: "締切3日前",
      status: "today",
    });
    expect(items[1]).toMatchObject({
      date: "2026.05.13",
      label: "受付終了リマインド",
      timingNote: "締切当日",
      status: "upcoming",
    });

    // 日程調整イベントでも同じ結果を返す
    const scheduleEventItems = buildEventNotificationSchedule(
      {
        attendanceType: "schedule",
        acceptStartDate: "2026.05.10",
        acceptEndDate: "2026.05.13",
      },
      settings,
      "2026.05.10"
    );
    expect(scheduleEventItems).toEqual(items);
  });

  it("通常の日程調整／投票／曲募集で開始・終了が別日なら両方出力する", () => {
    const settings: AppSettings = {
      ...DEFAULT_APP_SETTINGS,
      acceptanceStartRemindDaysBefore: [0],
      acceptanceEndRemindDaysBefore: [1, 0],
    };

    const items = buildAcceptanceNotificationSchedule(
      {
        acceptStartDate: "2026.06.01",
        acceptEndDate: "2026.06.10",
      },
      settings,
      "2026.06.05"
    );

    expect(items.map(i => `${i.date}:${i.label}:${i.timingNote}:${i.status}`)).toEqual([
      "2026.06.01:受付開始案内:開始当日:past",
      "2026.06.09:受付終了リマインド:締切1日前:upcoming",
      "2026.06.10:受付終了リマインド:締切当日:upcoming",
    ]);
  });

  it("開催日未設定の出欠イベントは空配列を返す", () => {
    const items = buildEventNotificationSchedule(
      {
        attendanceType: "attendance",
      },
      DEFAULT_APP_SETTINGS,
      "2026.05.01"
    );
    expect(items).toEqual([]);
  });
});
