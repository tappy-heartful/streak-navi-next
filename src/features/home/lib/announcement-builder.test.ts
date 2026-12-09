import { describe, it, expect } from "vitest";
import {
  buildAnnouncementSummary,
  buildHomeAnnouncements,
  buildWeeklyGroupLineNotification,
  AnnouncementSourceData,
} from "./announcement-builder";

describe("announcement-builder（ホームお知らせ＆週次全体LINE共通ロジック）", () => {
  // 2026-12-10 09:00 JST (00:00 UTC)
  const baseDate = new Date("2026-12-10T00:00:00.000Z");

  const sampleSource: AnnouncementSourceData = {
    events: [
      {
        id: "ev_past",
        title: "過去の練習",
        date: "2026.12.09",
        attendanceType: "attendance",
      },
      {
        id: "ev_next",
        title: "冬ライブ本番",
        date: "2026.12.20",
        attendanceType: "attendance",
        // 過去に設定された期限切れの受付期間が残っていても、出欠確認は常に受付中扱い
        acceptStartDate: "2026.11.01",
        acceptEndDate: "2026.11.30",
        allowAssign: true,
      },
      {
        id: "ev_future",
        title: "新年会ライブ",
        date: "2027.01.15",
        attendanceType: "attendance",
        allowAssign: false,
      },
      {
        id: "ev_adj_active",
        title: "1月合宿 日程調整",
        attendanceType: "schedule",
        acceptStartDate: "2026.12.05",
        acceptEndDate: "2026.12.15",
      },
      {
        id: "ev_adj_closed",
        title: "締切済みの日程調整",
        attendanceType: "schedule",
        acceptStartDate: "2026.11.01",
        acceptEndDate: "2026.11.10",
      },
    ],
    votes: [
      {
        id: "v1",
        name: "春ライブ選曲投票",
        acceptStartDate: "2026.12.08",
        acceptEndDate: "2026.12.12",
      },
    ],
    calls: [
      {
        id: "c1",
        title: "夏ライブ曲募集",
        acceptStartDate: "2026.12.01",
        acceptEndDate: "2026.12.20",
      },
    ],
  };

  it("出欠確認イベントは受付期間を廃止し、過去日でなければ常に次のイベントとして出欠受付中になる", () => {
    const summary = buildAnnouncementSummary(sampleSource, baseDate);

    expect(summary.todayStr).toBe("2026.12.10");
    expect(summary.nextEvent?.event.id).toBe("ev_next");
    expect(summary.nextEvent?.diffDays).toBe(10);
    expect(summary.nextEvent?.headerMessage).toBe("イベントまであと10日です！\n出欠確認、受付中です！");
    expect(summary.nextEvent?.itemLabel).toBe("📅2026.12.20 冬ライブ本番");

    // 日程調整は受付期間内のもののみ抽出
    expect(summary.activeSchedules.map(e => e.id)).toEqual(["ev_adj_active"]);
    expect(summary.upcomingAttendance.map(e => e.id)).toEqual(["ev_next", "ev_future"]);
  });

  it("ホーム画面のお知らせと週次全体LINEお知らせで次のイベント文言・ラベル・リンクが完全に一致する", () => {
    const homeItems = buildHomeAnnouncements(sampleSource, baseDate);
    const weekly = buildWeeklyGroupLineNotification(
      sampleSource,
      "https://streak-navi.vercel.app",
      baseDate
    );

    expect(weekly).not.toBeNull();
    expect(weekly?.eventId).toBe("ev_next");

    // ホーム画面の「次のイベント」表示と完全一致
    const nextHeader = homeItems.find(
      item => item.type === "pending" && item.message?.includes("イベントまであと10日です！")
    );
    const nextItem = homeItems.find(
      item => item.type === "item" && item.link === "/event/confirm?eventId=ev_next"
    );
    expect(nextHeader?.message).toBeDefined();
    expect(nextItem?.label).toBe("📅2026.12.20 冬ライブ本番");

    expect(weekly?.message).toContain(nextHeader!.message!);
    expect(weekly?.message).toContain(nextItem!.label!);
    expect(weekly?.message).toContain("https://streak-navi.vercel.app/event/confirm?eventId=ev_next");
    // ホームのお知らせの他セクション（投票・曲募集・日程調整・譜割り・今後の予定）も共通収録される
    expect(weekly?.message).toContain("曲投票、受付中です！");
    expect(weekly?.message).toContain("春ライブ選曲投票");
    expect(weekly?.message).toContain("候補曲、募集中です！");
    expect(weekly?.message).toContain("夏ライブ曲募集");
    expect(weekly?.message).toContain("日程調整、受付中です！");
    expect(weekly?.message).toContain("1月合宿 日程調整");
    expect(weekly?.message).toContain("譜割り、受付中です！");
    expect(weekly?.message).toContain("今後のイベント予定");
    expect(weekly?.message).toContain("新年会ライブ");
  });

  it("イベント当日は「今日はイベント当日です！」になり、今後のイベントが無い場合は週次通知nullを返す", () => {
    const todayOnly: AnnouncementSourceData = {
      events: [{ id: "ev_today", title: "定演当日", date: "2026.12.10", attendanceType: "attendance" }],
      votes: [],
      calls: [],
    };
    const todayWeekly = buildWeeklyGroupLineNotification(todayOnly, "https://example.com", baseDate);
    expect(todayWeekly?.message).toContain("今日はイベント当日です！");
    expect(todayWeekly?.message).toContain("📅2026.12.10 定演当日");

    const emptyWeekly = buildWeeklyGroupLineNotification(
      { events: [], votes: [], calls: [] },
      "https://example.com",
      baseDate
    );
    expect(emptyWeekly).toBeNull();
  });
});
