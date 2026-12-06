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
      { partName: "Bs", instrumentId: "bs" },
    ],
    "3": [
      { partName: "Tp2", instrumentId: "tp" },
    ],
  },
  soloSections: [
    { songId: "song1", sectionId: "1", count: 1 },
    { songId: "song1", sectionId: "3", count: 1 },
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
    user2: {
      id: "user2",
      displayName: "花子",
      abbreviation: "花子",
      sectionId: "1",
      instrumentIds: ["as"],
    },
    user3: {
      id: "user3",
      displayName: "太郎",
      abbreviation: "太郎",
      sectionId: "3",
      instrumentIds: ["tp"],
    },
  },
  sections: {
    "1": { id: "1", name: "🎷サックス" },
    "3": { id: "3", name: "🎺トランペット" },
  },
  instruments: {
    as: { id: "as", name: "Alto Sax", sectionId: "1" },
    ts: { id: "ts", name: "Tenor Sax", sectionId: "1" },
    bs: { id: "bs", name: "Baritone Sax", sectionId: "1" },
    tp: { id: "tp", name: "Trumpet", sectionId: "3" },
  },
};

const sampleAssigns: Assign[] = [
  {
    id: "ev1_song1_As1",
    eventId: "ev1",
    songId: "song1",
    partName: "As1",
    userId: "user2",
    assignValue: "花子",
  },
  {
    id: "ev1_song1_Ts1",
    eventId: "ev1",
    songId: "song1",
    partName: "Ts1",
    userId: "user1",
    assignValue: "たぴ",
  },
  {
    id: "ev1_song1_Tp2",
    eventId: "ev1",
    songId: "song1",
    partName: "Tp2",
    userId: "user3",
    assignValue: "太郎",
  },
];

describe("AssignEditClient（ソロ設定カードと未設定確認ダイアログ）", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ソロ設定は表内ではなく小計の前の別カードに配置され、割り当てソロ数と既に決まっている人が表示される", () => {
    const existingSolos: SoloAssignment[] = [
      { id: "ev1_song1_1", eventId: "ev1", songId: "song1", sectionId: "1", partNames: ["Ts1"] },
      { id: "ev1_song1_3", eventId: "ev1", songId: "song1", sectionId: "3", partNames: ["Tp2"] },
    ];

    render(
      <AssignEditClient
        event={sampleEvent}
        initialAssigns={sampleAssigns}
        initialEventSolos={existingSolos}
        masterData={sampleMasterData}
      />
    );

    const table = screen.getByRole("table");
    const soloCard = screen.getByRole("region", { name: "ソロ設定" });
    const summaryHeading = screen.getByRole("heading", { name: /🎷サックス 小計/ });

    // 表内にはソロ設定トグルボタンが存在しない
    expect(table.querySelector("button")).toBeNull();

    // DOM順序: 表 -> ソロ設定カード -> 小計
    expect(table.compareDocumentPosition(soloCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(soloCard.compareDocumentPosition(summaryHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // 該当セクションのこの曲に割り当てられたソロ数が表示される
    expect(soloCard.textContent).toContain("🎷サックスのこの曲のソロ数: 1枠");

    // 既にソロが決まっている人（自パート・他パート双方）が表示される
    expect(soloCard.textContent).toContain("既にソロが決まっている人");
    expect(soloCard.textContent).toContain("Ts1 (たぴ)");
    expect(soloCard.textContent).toContain("🎺トランペット: Tp2(太郎)");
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
    // ソロ設定カード内に song1 の番手ボタンが表示され、非対象曲 song2 には表示されない
    expect(screen.getByLabelText("A Train 🎷サックス Ts1 のソロ設定")).toBeInTheDocument();
    expect(screen.queryByLabelText("Sing 🎷サックス Ts1 のソロ設定")).not.toBeInTheDocument();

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

  it("ソロが1枠の場合はラジオボタン制御となり、別番手を選ぶと自動で切り替わり1枠を超えない", async () => {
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

    const soloCard = screen.getByRole("region", { name: "ソロ設定" });
    expect(soloCard.textContent).toContain("1つ選択");

    const ts1Radio = screen.getByRole("radio", { name: "A Train 🎷サックス Ts1 のソロ設定" });
    const as1Radio = screen.getByRole("radio", { name: "A Train 🎷サックス As1 のソロ設定" });

    // Ts1 を選択
    fireEvent.click(ts1Radio);
    expect(screen.queryByText("Solo未設定")).not.toBeInTheDocument();
    expect(ts1Radio).toHaveAttribute("aria-checked", "true");
    expect(as1Radio).toHaveAttribute("aria-checked", "false");

    // 別番手 As1 を選ぶと Ts1 が自動で外れて As1 のみに切り替わる（1枠を上回らない）
    fireEvent.click(as1Radio);
    expect(ts1Radio).toHaveAttribute("aria-checked", "false");
    expect(as1Radio).toHaveAttribute("aria-checked", "true");
    expect(soloCard.textContent).toContain("設定済 (1/1)");

    // Ts1 に戻して保存
    fireEvent.click(ts1Radio);
    fireEvent.click(screen.getByRole("button", { name: "更新する" }));

    await waitFor(() => {
      expect(mockSaveEventSolo).toHaveBeenCalledWith("ev1", "song1", "1", ["Ts1"]);
    });
    expect(mockShowDialog).toHaveBeenCalledWith("譜割りを更新しますか？");
    expect(mockPush).toHaveBeenCalledWith("/assign/confirm?eventId=ev1");
  });

  it("ソロが複数枠(count: 2)の場合はチェックボックス制御となり、上限到達時は未選択項目が無効化されて枠数を超えない", async () => {
    const multiSoloEvent: Event = {
      ...sampleEvent,
      soloSections: [{ songId: "song1", sectionId: "1", count: 2 }],
    };
    mockShowDialog
      .mockResolvedValueOnce(false) // 1枠目の未設定確認キャンセル
      .mockResolvedValueOnce(true)  // 2枠設定後の通常確認OK
      .mockResolvedValueOnce(true); // 完了ダイアログOK

    render(
      <AssignEditClient
        event={multiSoloEvent}
        initialAssigns={sampleAssigns}
        initialEventSolos={[]}
        masterData={sampleMasterData}
      />
    );

    const soloCard = screen.getByRole("region", { name: "ソロ設定" });
    expect(soloCard.textContent).toContain("🎷サックスのこの曲のソロ数: 2枠");
    expect(soloCard.textContent).toContain("最大2つ選択");

    const ts1Check = screen.getByRole("checkbox", { name: "A Train 🎷サックス Ts1 のソロ設定" });
    const as1Check = screen.getByRole("checkbox", { name: "A Train 🎷サックス As1 のソロ設定" });
    const bsCheck = screen.getByRole("checkbox", { name: "A Train 🎷サックス Bs のソロ設定" });

    // 1枠目のみ選択（Ts1）
    fireEvent.click(ts1Check);
    expect(ts1Check).toHaveAttribute("aria-checked", "true");
    expect(bsCheck).not.toBeDisabled();
    expect(soloCard.textContent).toContain("あと1枠未設定 (1/2)");

    // 1枠不足で更新すると未設定確認ダイアログ
    fireEvent.click(screen.getByRole("button", { name: "更新する" }));
    await waitFor(() => {
      expect(mockShowDialog).toHaveBeenCalledTimes(1);
    });
    expect(mockShowDialog.mock.calls[0][0] as string).toContain("A Train（🎷サックス：1/2枠 設定済）");

    // 2枠目を選択（As1）→ 上限2枠に到達し、未選択の Bs は無効化される
    fireEvent.click(as1Check);
    expect(as1Check).toHaveAttribute("aria-checked", "true");
    expect(bsCheck).toBeDisabled();
    expect(soloCard.textContent).toContain("設定済 (2/2)");
    expect(soloCard.textContent).toContain("上限（2枠）に達しています");
    expect(screen.queryByText("Solo未設定")).not.toBeInTheDocument();

    // 無効化された Bs を押しても3枠目は追加されない
    fireEvent.click(bsCheck);
    expect(bsCheck).toHaveAttribute("aria-checked", "false");

    // 選択済みの Ts1 を解除すると Bs が再び選択可能になる
    fireEvent.click(ts1Check);
    expect(ts1Check).toHaveAttribute("aria-checked", "false");
    expect(bsCheck).not.toBeDisabled();

    // Ts1 を再び選択して2枠で保存
    fireEvent.click(ts1Check);
    fireEvent.click(screen.getByRole("button", { name: "更新する" }));
    await waitFor(() => {
      expect(mockSaveEventSolo).toHaveBeenCalledWith("ev1", "song1", "1", ["As1", "Ts1"]);
    });
    expect(mockShowDialog).toHaveBeenNthCalledWith(2, "譜割りを更新しますか？");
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

    const soloToggle = screen.getByRole("radio", { name: "A Train 🎷サックス Ts1 のソロ設定" });
    expect(soloToggle).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByText("Solo未設定")).not.toBeInTheDocument();

    fireEvent.click(soloToggle);
    expect(soloToggle).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("Solo未設定")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "更新する" }));

    await waitFor(() => {
      expect(mockDeleteEventSolo).toHaveBeenCalledWith("ev1", "song1", "1");
    });
  });
});
