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

describe("AppSettingsClient（アプリ設定画面）", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("初期設定の曜日が選択状態で表示され、曜日を変更して保存できる", async () => {
    mockShowDialog
      .mockResolvedValueOnce(true)  // 保存確認OK
      .mockResolvedValueOnce(true); // 完了ダイアログOK

    render(<AppSettingsClient initialSettings={{ weeklyLineDayOfWeek: 0 }} />);

    const sundayRadio = screen.getByRole("radio", { name: /日曜日/ });
    const wednesdayRadio = screen.getByRole("radio", { name: /水曜日/ });
    const saveButton = screen.getByRole("button", { name: /設定を保存する/ });

    expect(sundayRadio).toHaveAttribute("aria-checked", "true");
    expect(saveButton).toBeDisabled();

    // 水曜日に変更
    fireEvent.click(wednesdayRadio);
    expect(wednesdayRadio).toHaveAttribute("aria-checked", "true");
    expect(sundayRadio).toHaveAttribute("aria-checked", "false");
    expect(saveButton).not.toBeDisabled();

    // 保存
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(mockSaveAppSettings).toHaveBeenCalledWith({ weeklyLineDayOfWeek: 3 }, "admin1");
    });
    expect(mockShowDialog).toHaveBeenNthCalledWith(
      1,
      "全体LINEの週次お知らせ曜日を「毎週 水曜日」に保存しますか？"
    );
    expect(mockWriteLog).toHaveBeenCalledTimes(1);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });
});
