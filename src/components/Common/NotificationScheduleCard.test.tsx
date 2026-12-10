import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { NotificationScheduleCard } from "./NotificationScheduleCard";
import { ScheduledNotificationItem } from "@/src/features/app-settings/lib/notification-schedule";

describe("NotificationScheduleCard（管理者向けLINE通知予定日カード）", () => {
  const sampleItems: ScheduledNotificationItem[] = [
    {
      id: "att_7_2026.05.08",
      date: "2026.05.08",
      weekday: "金",
      channel: "individual",
      label: "出欠確認（カード回答）",
      targetAudience: "未回答者のみ",
      timingNote: "開催7日前",
      status: "today",
    },
    {
      id: "after_2026.05.16",
      date: "2026.05.16",
      weekday: "土",
      channel: "group",
      label: "経費・旅費補助案内",
      targetAudience: "全体グループ",
      timingNote: "開催翌日（1日後）",
      status: "upcoming",
    },
  ];

  it("予定日・曜日・チャネル・ステータス・詳細と管理者のみ表示バッジを描画する", () => {
    render(<NotificationScheduleCard items={sampleItems} showSettingsLink={false} />);

    expect(screen.getByText("LINE通知予定日")).toBeInTheDocument();
    expect(screen.getByText("管理者のみ表示")).toBeInTheDocument();
    expect(screen.getByText("2026.05.08")).toBeInTheDocument();
    expect(screen.getByText("(金)")).toBeInTheDocument();
    expect(screen.getByText("個人LINE")).toBeInTheDocument();
    expect(screen.getByText("本日予定")).toBeInTheDocument();
    expect(screen.getByText("出欠確認（カード回答）")).toBeInTheDocument();
    expect(screen.getByText("開催7日前・未回答者のみ")).toBeInTheDocument();

    expect(screen.getByText("全体LINE")).toBeInTheDocument();
    expect(screen.getByText("予定")).toBeInTheDocument();
    expect(screen.getByText("経費・旅費補助案内")).toBeInTheDocument();

    expect(screen.queryByRole("link", { name: /設定を変更/ })).not.toBeInTheDocument();
  });

  it("showSettingsLink=true のときアプリ設定画面へのリンクを表示する", () => {
    render(<NotificationScheduleCard items={sampleItems} showSettingsLink />);

    const link = screen.getByRole("link", { name: /設定を変更/ });
    expect(link).toHaveAttribute("href", "/app-settings");
  });

  it("予定が空のときは空メッセージを表示する", () => {
    render(<NotificationScheduleCard items={[]} />);

    expect(
      screen.getByText("通知予定日はありません（対象の日付・受付期間が未設定です）。")
    ).toBeInTheDocument();
  });
});
