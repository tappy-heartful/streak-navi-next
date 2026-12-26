import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AppSettingsClient } from "./AppSettingsClient";
import { DEFAULT_APP_SETTINGS } from "../lib/remind-days";

const mockPush = vi.fn();
const mockRefresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: mockPush,
    refresh: mockRefresh,
  }),
}));

vi.mock("@/src/contexts/BreadcrumbContext", () => ({
  useBreadcrumb: () => ({
    setBreadcrumbs: vi.fn(),
  }),
}));

vi.mock("@/src/contexts/AuthContext", () => ({
  useAuth: () => ({
    userData: { id: "admin1", displayName: "管理者", isSystemAdmin: true },
    loading: false,
  }),
}));

vi.mock("@/src/components/Layout/BaseLayout", () => ({
  BaseLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/src/components/Form/FormFooter", () => ({
  FormFooter: () => <div data-testid="form-footer" />,
}));

const mockShowDialog = vi.fn();
const mockShowSpinner = vi.fn();
const mockHideSpinner = vi.fn();
const mockWriteLog = vi.fn().mockResolvedValue(undefined);

vi.mock("@/src/lib/functions", () => ({
  showDialog: (...args: unknown[]) => mockShowDialog(...args),
  showSpinner: () => mockShowSpinner(),
  hideSpinner: () => mockHideSpinner(),
  writeLog: (...args: unknown[]) => mockWriteLog(...args),
}));

const mockSaveAppSettings = vi.fn().mockResolvedValue(undefined);

vi.mock("../api/app-settings-client-service", () => ({
  saveAppSettings: (...args: unknown[]) => mockSaveAppSettings(...args),
}));

describe("AppSettingsClient（アプリ設定画面：全LINE通知タイミング＆サンプルモーダル）", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("全体LINE週次お知らせ(デフォルト土曜)・個人LINEすべての通知タイミングを編集して一括保存できる", async () => {
    mockShowDialog
      .mockResolvedValueOnce(true)  // 保存確認OK
      .mockResolvedValueOnce(true); // 完了ダイアログOK

    render(<AppSettingsClient initialSettings={DEFAULT_APP_SETTINGS} />);

    const saveButton = screen.getByRole("button", { name: /設定を保存する/ });
    expect(saveButton).toBeDisabled();

    // デフォルトは「送る」「土曜日」
    expect(screen.getByRole("radio", { name: "送る" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "週次お知らせ曜日 土曜日" })).toHaveAttribute("aria-checked", "true");

    // 週次お知らせを日曜日に変更 ＆ 新着対象期間を 2週間へ変更
    fireEvent.click(screen.getByRole("radio", { name: "週次お知らせ曜日 日曜日" }));
    expect(screen.getByRole("radio", { name: "週次お知らせ曜日 日曜日" })).toHaveAttribute("aria-checked", "true");

    fireEvent.change(screen.getByLabelText("新着録音・録画／掲示板の対象期間"), {
      target: { value: "2" },
    });

    // 1. イベント出欠確認に「3日前」を追加
    const attendanceDay3 = screen.getByRole("checkbox", { name: "イベント出欠確認（カード回答） 3日前" });
    fireEvent.click(attendanceDay3);

    // 2. 日程調整・曲募集・曲投票（受付終了リマインド）に「1日前」を追加
    const acceptanceEndDay1 = screen.getByRole("checkbox", {
      name: "日程調整・曲募集・曲投票（受付終了リマインド） 1日前",
    });
    fireEvent.click(acceptanceEndDay1);

    // 3. TODO期限超過リマインド間隔を 5日ごとへ変更
    fireEvent.change(screen.getByLabelText("TODO 期限超過リマインド間隔"), {
      target: { value: "5" },
    });

    // 4. 全体LINE：イベント後の経費・旅費補助案内を 2日後へ変更
    fireEvent.change(screen.getByLabelText("イベント後の経費・旅費補助案内"), {
      target: { value: "2" },
    });

    // 5. 全体LINE：会計シーズン清算案内の清算期限日を 10日へ変更
    fireEvent.change(screen.getByLabelText("会計シーズン清算案内（案内文の清算期限日）"), {
      target: { value: "10" },
    });

    expect(saveButton).not.toBeDisabled();
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockSaveAppSettings).toHaveBeenCalledWith(
        {
          weeklyGroupNoticeEnabled: true,
          weeklyGroupNoticeDayOfWeek: 0,
          weeklyGroupNoticeRecentWeeks: 2,
          attendanceRemindDaysBefore: [7, 3],
          acceptanceStartRemindDaysBefore: [0],
          acceptanceEndRemindDaysBefore: [1, 0],
          todoRemindDaysBefore: [7, 3, 0],
          todoOverdueRemindIntervalDays: 5,
          travelSubsidyRemindIntervalDays: 7,
          accountingRemindIntervalDays: 7,
          yesterdayEventNoticeDaysAfter: 2,
          seasonSettlementNoticeDay: 1,
          seasonSettlementDeadlineDay: 10,
        },
        "admin1"
      );
    });
    expect(mockWriteLog).toHaveBeenCalledTimes(1);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it("各通知の「サンプル」ボタンでメッセージサンプルモーダルが開き、現在の入力内容が反映される", () => {
    render(<AppSettingsClient initialSettings={DEFAULT_APP_SETTINGS} />);

    // 1. 全体LINE 週次お知らせサンプル（ホーム画面同様「あとN日」＋直近M週間の新着録音・録画＆掲示板が含まれる）
    fireEvent.click(screen.getByLabelText("週1回のお知らせのメッセージサンプルを見る"));
    const dialog1 = screen.getByRole("dialog");
    expect(dialog1.textContent).toContain("イベントまであと8日です！");
    expect(dialog1.textContent).toContain("毎週 土曜日 に送信（新着録音・録画／掲示板：直近4週間）");
    expect(dialog1.textContent).toContain("新着の録音・録画（直近4週間）");
    expect(dialog1.textContent).toContain("新着の掲示板（直近4週間）");
    fireEvent.click(screen.getAllByRole("button", { name: "閉じる" })[0]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // 2. イベント出欠確認（LINEカード回答）サンプル
    fireEvent.click(screen.getByLabelText("イベント出欠確認（カード回答）のメッセージサンプルを見る"));
    const dialog2 = screen.getByRole("dialog");
    expect(dialog2.textContent).toContain("📅 イベント出欠確認");
    expect(dialog2.textContent).toContain("✋出ます！");
    expect(dialog2.textContent).toContain("💤おやすみ");
    fireEvent.click(screen.getAllByRole("button", { name: "閉じる" })[0]);

    // 3. 清算期限日を 12日 に変えてから会計シーズン清算案内サンプルを開くと即反映される
    fireEvent.change(screen.getByLabelText("会計シーズン清算案内（案内文の清算期限日）"), {
      target: { value: "12" },
    });
    fireEvent.click(screen.getByLabelText("会計シーズン清算案内のメッセージサンプルを見る"));
    const dialog3 = screen.getByRole("dialog");
    expect(dialog3.textContent).toContain("1月12日まで");
    fireEvent.click(screen.getAllByRole("button", { name: "閉じる" })[0]);

    // 4. 旅費補助未提出リマインドのサンプルに旅費補助URLと会場費（スタジオ代）経費申請の催促・URLが含まれる
    fireEvent.click(screen.getByLabelText("旅費補助未提出リマインドのメッセージサンプルを見る"));
    const dialog4 = screen.getByRole("dialog");
    expect(dialog4.textContent).toContain("会場費（スタジオ代）を出してくださった方は、以下より会場費の経費申請もお願いいたします");
    expect(dialog4.textContent).toContain("itemId=bMLkvqIclyWwVJl0qydm&eventId=sample-ev-1");
    expect(dialog4.textContent).toContain("itemId=CvkhOp2UV0chRO4dlbL8&eventId=sample-ev-1");
  });
});
