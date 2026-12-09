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

describe("AppSettingsClient（アプリ設定画面：全LINE通知タイミング管理）", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("個人LINE・全体LINEすべての通知タイミングを編集して一括保存できる", async () => {
    mockShowDialog
      .mockResolvedValueOnce(true)  // 保存確認OK
      .mockResolvedValueOnce(true); // 完了ダイアログOK

    render(<AppSettingsClient initialSettings={DEFAULT_APP_SETTINGS} />);

    const saveButton = screen.getByRole("button", { name: /設定を保存する/ });
    expect(saveButton).toBeDisabled();

    // 1. イベント出欠確認に「3日前」を追加
    const attendanceDay3 = screen.getByRole("checkbox", { name: "イベント出欠確認（カード回答） 3日前" });
    fireEvent.click(attendanceDay3);
    expect(attendanceDay3).toHaveAttribute("aria-checked", "true");

    // 2. 日程調整・曲募集・曲投票（受付終了リマインド）に「1日前」を追加
    const acceptanceEndDay1 = screen.getByRole("checkbox", {
      name: "日程調整・曲募集・曲投票（受付終了リマインド） 1日前",
    });
    fireEvent.click(acceptanceEndDay1);
    expect(acceptanceEndDay1).toHaveAttribute("aria-checked", "true");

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
});
