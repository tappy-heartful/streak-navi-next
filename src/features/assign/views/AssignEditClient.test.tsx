import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AssignEditClient } from "./AssignEditClient";
import { Assign, Event, Instrument, Score, Section, SoloAssignment, User } from "@/src/lib/firestore/types";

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
    user: { uid: "user1" },
    userData: { id: "user1", sectionId: "1", displayName: "たぴ" },
  }),
}));

vi.mock("@/src/components/Layout/BaseLayout", () => ({
  BaseLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/src/components/Form/FormFooter", () => ({
  FormFooter: () => <div data-testid="form-footer" />,
}));

vi.mock("@/src/features/assign/components/AssignMemberDetailModal", () => ({
  AssignMemberDetailModal: () => null,
}));

vi.mock("@/src/features/assign/api/assign-server-actions", () => ({
  getPastAssignHistory: vi.fn().mockResolvedValue([]),
}));

const mockShowDialog = vi.fn();
const mockShowSpinner = vi.fn();
const mockHideSpinner = vi.fn();
const mockWriteLog = vi.fn().mockResolvedValue(undefined);

vi.mock("@/src/lib/functions", () => ({
  extractYouTubeId: () => "",
  showDialog: (...args: unknown[]) => mockShowDialog(...args),
  showSpinner: () => mockShowSpinner(),
  hideSpinner: () => mockHideSpinner(),
  writeLog: (...args: unknown[]) => mockWriteLog(...args),
}));

const mockSaveAssign = vi.fn().mockResolvedValue("assign_id");
const mockReleaseAssign = vi.fn().mockResolvedValue(undefined);
const mockSaveEventSolo = vi.fn().mockResolvedValue("solo_id");
const mockDeleteEventSolo = vi.fn().mockResolvedValue(undefined);

vi.mock("@/src/features/assign/api/assign-client-service", () => ({
  saveAssign: (...args: unknown[]) => mockSaveAssign(...args),
  releaseAssign: (...args: unknown[]) => mockReleaseAssign(...args),
  saveEventSolo: (...args: unknown[]) => mockSaveEventSolo(...args),
  deleteEventSolo: (...args: unknown[]) => mockDeleteEventSolo(...args),
}));

const sampleEvent: Event = {
  id: "ev1",
  title: "定演リハーサル",
  attendanceType: "attendance",
  date: "2026.12.20",
  acceptStartDate: "2026.12.01",
  acceptEndDate: "2026.12.19",
  allowAssign: true,
  setlist: [{ title: "1st Set", songIds: ["song1", "song2"] }],
  instrumentConfig: {
    "1": [
      { partName: "As1", instrumentId: "as" },
      { partName: "Ts1", instrumentId: "ts" },
    ],
  },
  soloSections: [
    { songId: "song1", sectionId: "1" },
  ],
};

const sampleMasterData: {
  scores: Record<string, Score>;
  users: Record<string, User>;
  sections: Record<string, Section>;
  instruments: Record<string, Instrument>;
} = {
  scores: {
    song1: { id: "song1", title: "Take The A Train", abbreviation: "A Train" },
    song2: { id: "song2", title: "Sing Sing Sing", abbreviation: "Sing" },
  },
  users: {
    user1: {
      id: "user1",
      displayName: "たぴ",
      abbreviation: "たぴ",
      sectionId: "1",
      instrumentIds: ["as", "ts"],
    },
  },
  sections: {
    "1": { id: "1", name: "🎷サックス" },
  },
  instruments: {
    as: { id: "as", name: "Alto Sax", sectionId: "1" },
    ts: { id: "ts", name: "Tenor Sax", sectionId: "1" },
  },
};

const sampleAssigns: Assign[] = [
  {
    id: "ev1_song1_Ts1",
    eventId: "ev1",
    songId: "song1",
    partName: "Ts1",
    userId: "user1",
    assignValue: "たぴ",
  },
];

describe("AssignEditClient（ソロ番手設定と未設定確認ダイアログ）", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ソロ未設定の曲がある状態で更新ボタンを押すと未設定確認ダイアログが表示され、キャンセル時は保存されない", async () => {
    mockShowDialog.mockResolvedValueOnce(false);

    render(
      <AssignEditClient
        event={sampleEvent}
        initialAssigns={sampleAssigns}
        initialEventSolos={[]}
        masterData={sampleMasterData}
      />
    );

    // 未設定バッジが表示されている
    expect(screen.getByText("Solo未設定")).toBeInTheDocument();
    // ソロ対象曲(song1)にはソロトグルボタンが表示され、非対象曲(song2)には表示されない
    expect(screen.getByLabelText("A Train Ts1 のソロ設定")).toBeInTheDocument();
    expect(screen.queryByLabelText("Sing Ts1 のソロ設定")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "更新する" }));

    await waitFor(() => {
      expect(mockShowDialog).toHaveBeenCalledTimes(1);
    });
    const dialogMessage = mockShowDialog.mock.calls[0][0] as string;
    expect(dialogMessage).toContain("ソロ（何番が担当するか）が未設定の曲があります");
    expect(dialogMessage).toContain("A Train（🎷サックス）");
    expect(mockSaveEventSolo).not.toHaveBeenCalled();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("譜割り編集画面でソロ番手(Ts1)をONにして更新すると通常確認ダイアログになり、eventSolosに保存される", async () => {
    mockShowDialog
      .mockResolvedValueOnce(true) // 更新確認OK
      .mockResolvedValueOnce(true); // 完了ダイアログOK

    render(
      <AssignEditClient
        event={sampleEvent}
        initialAssigns={sampleAssigns}
        initialEventSolos={[]}
        masterData={sampleMasterData}
      />
    );

    // Ts1 をソロに設定
    const soloToggle = screen.getByLabelText("A Train Ts1 のソロ設定");
    fireEvent.click(soloToggle);

    // 未設定バッジが消え、ボタンがアクティブになる
    expect(screen.queryByText("Solo未設定")).not.toBeInTheDocument();
    expect(soloToggle).toHaveAttribute("aria-pressed", "true");

    // 更新ボタン押下
    fireEvent.click(screen.getByRole("button", { name: "更新する" }));

    await waitFor(() => {
      expect(mockSaveEventSolo).toHaveBeenCalledWith("ev1", "song1", "1", ["Ts1"]);
    });
    expect(mockShowDialog).toHaveBeenCalledWith("譜割りを更新しますか？");
    expect(mockPush).toHaveBeenCalledWith("/assign/confirm?eventId=ev1");
  });

  it("既存のeventSolosデータを引き継いで初期表示し、解除するとdeleteEventSoloが呼ばれる", async () => {
    const existingSolos: SoloAssignment[] = [
      { id: "ev1_song1_1", eventId: "ev1", songId: "song1", sectionId: "1", partNames: ["Ts1"] },
    ];
    mockShowDialog
      .mockResolvedValueOnce(true) // 未設定確認ダイアログで続行OK
      .mockResolvedValueOnce(true); // 完了ダイアログOK

    render(
      <AssignEditClient
        event={sampleEvent}
        initialAssigns={sampleAssigns}
        initialEventSolos={existingSolos}
        masterData={sampleMasterData}
      />
    );

    const soloToggle = screen.getByLabelText("A Train Ts1 のソロ設定");
    expect(soloToggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Solo未設定")).not.toBeInTheDocument();

    // ソロを解除
    fireEvent.click(soloToggle);
    expect(soloToggle).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Solo未設定")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "更新する" }));

    await waitFor(() => {
      expect(mockDeleteEventSolo).toHaveBeenCalledWith("ev1", "song1", "1");
    });
  });
});
