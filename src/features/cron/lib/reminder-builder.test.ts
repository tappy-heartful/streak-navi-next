import { describe, it, expect } from "vitest";
import {
  buildAcceptanceReminderMessage,
  buildAcceptanceTargetUrl,
  findUnansweredUserIds,
  getAcceptanceReminderPhase,
} from "./reminder-builder";

describe("reminder-builder（個人LINE 受付開始/終了リマインド・未回答者抽出）", () => {
  it("受付開始日・終了日を正しく判定し、同日の場合は終了(end)を優先して重複を防ぐ", () => {
    expect(getAcceptanceReminderPhase("2026.12.10", "2026.12.20", "2026.12.10")).toBe("start");
    expect(getAcceptanceReminderPhase("2026.12.10", "2026.12.20", "2026.12.20")).toBe("end");
    expect(getAcceptanceReminderPhase("2026.12.10", "2026.12.20", "2026.12.15")).toBeNull();
    // 開始日と終了日が同日
    expect(getAcceptanceReminderPhase("2026.12.10", "2026.12.10", "2026.12.10")).toBe("end");
  });

  it("未回答者のみを抽出できる", () => {
    const allUsers = ["u1", "u2", "u3", "u4"];
    const answered = new Set(["u2", "u4"]);
    expect(findUnansweredUserIds(allUsers, answered)).toEqual(["u1", "u3"]);
  });

  it("日程調整・曲募集・曲投票それぞれのURLと開始/終了メッセージを生成できる", () => {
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
      title: "1月合宿",
      acceptStartDate: "2026.12.10",
      acceptEndDate: "2026.12.20",
      url: "https://streak-navi.vercel.app/event/confirm?eventId=ev1",
    });
    expect(startMsg).toContain("【日程調整・受付開始のお知らせ】");
    expect(startMsg).toContain("1月合宿");
    expect(startMsg).toContain("2026.12.10 ～ 2026.12.20");

    const endMsg = buildAcceptanceReminderMessage({
      kind: "vote",
      phase: "end",
      title: "春ライブ選曲投票",
      acceptStartDate: "2026.12.10",
      acceptEndDate: "2026.12.20",
      url: "https://streak-navi.vercel.app/vote/confirm?voteId=v1",
    });
    expect(endMsg).toContain("【曲投票・本日締切のリマインド】");
    expect(endMsg).toContain("本日（2026.12.20）まで");
    expect(endMsg).toContain("春ライブ選曲投票");
  });
});
