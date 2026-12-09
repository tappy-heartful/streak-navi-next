import { describe, it, expect } from "vitest";
import {
  buildAttendanceFlexMessage,
  buildAttendancePostbackData,
  buildAttendanceReplyText,
  parseAttendancePostbackData,
} from "./line-attendance-card";

describe("line-attendance-card（LINE出欠カード＆Postback）", () => {
  it("Postback data の生成とパースが往復一致し、不正データはnullを返す", () => {
    const data = buildAttendancePostbackData("ev123", "1");
    expect(parseAttendancePostbackData(data)).toEqual({ eventId: "ev123", statusId: "1" });

    expect(parseAttendancePostbackData("action=other&eventId=ev1&statusId=1")).toBeNull();
    expect(parseAttendancePostbackData("action=attendance&eventId=ev1")).toBeNull();
    expect(parseAttendancePostbackData("")).toBeNull();
  });

  it("attendanceStatusesに応じたPostbackボタンと詳細リンクを含むFlexカードを生成できる", () => {
    const flex = buildAttendanceFlexMessage({
      eventId: "ev123",
      title: "冬ライブ本番",
      date: "2026.12.20",
      placeName: "ブルーノート東京",
      diffDays: 7,
      statuses: [
        { id: "1", name: "✋出ます！" },
        { id: "2", name: "💤おやすみ" },
      ],
      baseUrl: "https://streak-navi.vercel.app/",
    });

    expect(flex.type).toBe("flex");
    expect(typeof flex.altText).toBe("string");
    expect(flex.altText as string).toContain("冬ライブ本番");
    expect(flex.altText as string).toContain("あと7日");

    const bubble = flex.contents as {
      type: string;
      footer: { contents: Array<{ type: string; action?: Record<string, string> }> };
    };
    expect(bubble.type).toBe("bubble");

    const buttons = bubble.footer.contents.filter(c => c.type === "button");
    expect(buttons).toHaveLength(3);
    expect(buttons[0].action).toMatchObject({
      type: "postback",
      label: "✋出ます！",
      data: "action=attendance&eventId=ev123&statusId=1",
    });
    expect(buttons[1].action).toMatchObject({
      type: "postback",
      label: "💤おやすみ",
      data: "action=attendance&eventId=ev123&statusId=2",
    });
    expect(buttons[2].action).toMatchObject({
      type: "uri",
      uri: "https://streak-navi.vercel.app/event/confirm?eventId=ev123",
    });
  });

  it("新規登録と更新で適切なReply返信メッセージを生成する", () => {
    const created = buildAttendanceReplyText({
      title: "冬ライブ本番",
      date: "2026.12.20",
      statusName: "✋出ます！",
      isUpdate: false,
      eventUrl: "https://streak-navi.vercel.app/event/confirm?eventId=ev123",
    });
    expect(created).toContain("出欠を登録しました！");
    expect(created).toContain("回答：✋出ます！");

    const updated = buildAttendanceReplyText({
      title: "冬ライブ本番",
      date: "2026.12.20",
      statusName: "💤おやすみ",
      isUpdate: true,
      eventUrl: "https://streak-navi.vercel.app/event/confirm?eventId=ev123",
    });
    expect(updated).toContain("出欠を更新しました！");
    expect(updated).toContain("回答：💤おやすみ");
  });
});
