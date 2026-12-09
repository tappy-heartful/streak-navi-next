import { describe, it, expect } from "vitest";
import {
  buildAcceptanceReminderMessage,
  buildAcceptanceTargetUrl,
  findUnansweredUserIds,
  getAcceptanceReminderMatch,
  getAcceptanceReminderPhase,
} from "./reminder-builder";

describe("reminder-builder（個人LINE 受付開始/終了リマインド・未回答者抽出）", () => {
  it("受付開始日・終了日の当日判定および同日時の終了優先が正しく動く", () => {
    expect(getAcceptanceReminderPhase("2026.12.10", "2026.12.20", "2026.12.10")).toBe("start");
    expect(getAcceptanceReminderPhase("2026.12.10", "2026.12.20", "2026.12.20")).toBe("end");
    expect(getAcceptanceReminderPhase("2026.12.10", "2026.12.20", "2026.12.15")).toBeNull();
    // 開始日と終了日が同日
    expect(getAcceptanceReminderPhase("2026.12.10", "2026.12.10", "2026.12.10")).toBe("end");
  });

  it("アプリ設定のN日前配列（例: 開始1日前・終了3日前/1日前/当日）に従って送信フェーズと残日数を判定できる", () => {
    // 開始1日前
    expect(
      getAcceptanceReminderMatch("2026.12.10", "2026.12.20", "2026.12.09", [1, 0], [3, 1, 0])
    ).toEqual({ phase: "start", daysBefore: 1 });

    // 終了3日前
    expect(
      getAcceptanceReminderMatch("2026.12.10", "2026.12.20", "2026.12.17", [0], [3, 1, 0])
    ).toEqual({ phase: "end", daysBefore: 3 });

    // 該当しない日
    expect(
      getAcceptanceReminderMatch("2026.12.10", "2026.12.20", "2026.12.15", [0], [3, 1, 0])
    ).toBeNull();
  });

  it("未回答者のみを抽出できる", () => {
    const allUsers = ["u1", "u2", "u3", "u4"];
    const answered = new Set(["u2", "u4"]);
    expect(findUnansweredUserIds(allUsers, answered)).toEqual(["u1", "u3"]);
  });

  it("日程調整・曲募集・曲投票それぞれのURLと当日/N日前メッセージを生成できる", () => {
    const base = "https://streak-navi.vercel.app";
    expect(buildAcceptanceTargetUrl("event_adjust", "ev1", base)).toBe(
      "https://streak-navi.vercel.app/event/confirm?eventId=ev1"
    );
    expect(buildAcceptanceTargetUrl("call", "c1", base)).toBe(
      "https://streak-navi.vercel.app/call/confirm?callId=c1"
    );
    expect(buildAcceptanceTargetUrl("vote", "v1", base)).toBe(
      "https://streak-navi.vercel.app/vote/confirm?voteId=v1"
    );

    const startMsg = buildAcceptanceReminderMessage({
      kind: "event_adjust",
      phase: "start",
      daysBefore: 0,
      title: "1月合宿",
      acceptStartDate: "2026.12.10",
      acceptEndDate: "2026.12.20",
      url: "https://streak-navi.vercel.app/event/confirm?eventId=ev1",
    });
    expect(startMsg).toContain("【日程調整・受付開始のお知らせ】");
    expect(startMsg).toContain("1月合宿");

    const endBeforeMsg = buildAcceptanceReminderMessage({
      kind: "vote",
      phase: "end",
      daysBefore: 3,
      title: "春ライブ選曲投票",
      acceptStartDate: "2026.12.10",
      acceptEndDate: "2026.12.20",
      url: "https://streak-navi.vercel.app/vote/confirm?voteId=v1",
    });
    expect(endBeforeMsg).toContain("【曲投票・締切3日前のリマインド】");
    expect(endBeforeMsg).toContain("あと3日（2026.12.20まで）");
  });
});
