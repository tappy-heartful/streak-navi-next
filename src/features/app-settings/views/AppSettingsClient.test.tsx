import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AppSettingsClient } from "./AppSettingsClient";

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

describe("AppSettingsClient（アプリ設定画面：イベント出欠リマインド日数）", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("初期設定のN日前が選択表示され、プリセットや任意日数を追加して保存できる", async () => {
    mockShowDialog
      .mockResolvedValueOnce(true)  // 保存確認OK
      .mockResolvedValueOnce(true); // 完了ダイアログOK

    render(<AppSettingsClient initialSettings={{ attendanceRemindDaysBefore: [7] }} />);

    const day7Check = screen.getByRole("checkbox", { name: "7日前" });
    const day3Check = screen.getByRole("checkbox", { name: "3日前" });
    const saveButton = screen.getByRole("button", { name: /設定を保存する/ });

    expect(day7Check).toHaveAttribute("aria-checked", "true");
    expect(day3Check).toHaveAttribute("aria-checked", "false");
    expect(saveButton).toBeDisabled();

    // プリセット「3日前」を追加
    fireEvent.click(day3Check);
    expect(day3Check).toHaveAttribute("aria-checked", "true");
    expect(saveButton).not.toBeDisabled();

    // 任意日数「5日前」を追加
    const input = screen.getByLabelText(/任意の日数を追加/);
    fireEvent.change(input, { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: /追加/ }));

    expect(screen.getByLabelText("5日前を削除")).toBeInTheDocument();

    // 保存
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockSaveAppSettings).toHaveBeenCalledWith(
        { attendanceRemindDaysBefore: [7, 5, 3] },
        "admin1"
      );
    });
    expect(mockShowDialog).toHaveBeenNthCalledWith(
      1,
      "イベント出欠の個人LINEリマインドを「7日前・5日前・3日前」に保存しますか？"
    );
    expect(mockWriteLog).toHaveBeenCalledTimes(1);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });
});
