import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

vi.mock("@/src/lib/firebase", () => ({
  db: {},
  auth: {},
  storage: {},
}));

vi.mock("@/src/features/scores/components/ScoreFileListModal", () => ({
  ScoreFileListModal: ({
    isOpen,
    title,
    onClose,
  }: {
    isOpen: boolean;
    title: string;
    onClose: () => void;
  }) =>
    isOpen ? (
      <div data-testid="score-file-modal">
        <span>{title}</span>
        <button type="button" onClick={onClose}>
          譜面閉じる
        </button>
      </div>
    ) : null,
}));

import { PerformanceAssignModal } from "./PerformanceAssignModal";
import { LinkedPerformanceEventData } from "@/src/features/event/api/event-server-actions";
import { Score, User } from "@/src/lib/firestore/types";

const scoresMap: Record<string, Score> = {
  s1: { id: "s1", title: "In The Mood", abbreviation: "ITM", referenceTrack: "https://youtu.be/dQw4w9WgXcQ" },
  s2: { id: "s2", title: "Take The A Train", abbreviation: "A Train" },
};

const usersMap: Record<string, User> = {
  u1: { id: "u1", displayName: "たぴ", abbreviation: "たぴ", sectionId: "1" },
  u2: { id: "u2", displayName: "佐藤", abbreviation: "佐藤", sectionId: "2" },
};

const performances: LinkedPerformanceEventData[] = [
  {
    event: {
      id: "perf_1",
      title: "冬ライブ本番",
      attendanceType: "attendance",
      date: "2027.01.20",
      allowAssign: true,
      setlist: [{ title: "1st Set", songIds: ["s1"] }],
      instrumentConfig: {
        "1": [{ partName: "A1", instrumentId: "as" }],
        "2": [{ partName: "Tp1", instrumentId: "tp" }],
      },
      soloSections: [{ songId: "s1", sectionId: "1", count: 1 }],
      features: [],
    },
    assigns: [
      { id: "a1", eventId: "perf_1", songId: "s1", partName: "A1", userId: "u1", assignValue: "たぴ" },
      { id: "a2", eventId: "perf_1", songId: "s1", partName: "Tp1", userId: "u2", assignValue: "佐藤" },
    ],
    eventSolos: [
      { id: "perf_1_s1_1", eventId: "perf_1", songId: "s1", sectionId: "1", partNames: ["A1"] },
    ],
  },
  {
    event: {
      id: "perf_2",
      title: "春フェス本番",
      attendanceType: "attendance",
      date: "2027.03.10",
      allowAssign: true,
      setlist: [{ title: "本番曲", songIds: ["s2"] }],
      instrumentConfig: {},
    },
    assigns: [],
    eventSolos: [],
  },
];

describe("PerformanceAssignModal（本番イベントのセトリ・譜割り表示モーダル）", () => {
  it("選択した本番イベントのセトリと誰が何吹くかをセクション別に表示し、複数本番イベントを切り替えられる", () => {
    const onClose = vi.fn();

    render(
      <PerformanceAssignModal
        isOpen={true}
        onClose={onClose}
        performances={performances}
        initialEventId="perf_1"
        sectionsMap={{ "1": "Sax", "2": "Trumpet" }}
        instrumentsMap={{}}
        scoresMap={scoresMap}
        usersMap={usersMap}
        currentUserId="u1"
        currentUserSectionId="1"
      />
    );

    // 初期選択: perf_1 / Saxセクション
    expect(screen.getByRole("heading", { name: "冬ライブ本番" })).toBeInTheDocument();
    expect(screen.getByText("1st Set")).toBeInTheDocument();
    expect(screen.getByText("ITM")).toBeInTheDocument();
    expect(screen.getByText("たぴ")).toBeInTheDocument();
    expect(screen.getByText("Solo")).toBeInTheDocument();

    // セクション切替: Trumpet → 佐藤が表示される
    fireEvent.click(screen.getByRole("tab", { name: "Trumpet" }));
    expect(screen.getByText("Tp1")).toBeInTheDocument();
    expect(screen.getByText("佐藤")).toBeInTheDocument();

    // 曲名タップで譜面モーダルが開く
    fireEvent.click(screen.getByRole("button", { name: "ITM" }));
    expect(screen.getByTestId("score-file-modal")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "譜面閉じる" }));

    // 複数本番イベント切替: 春フェス本番（譜割り未設定でもセットリストは表示される）
    fireEvent.click(screen.getByRole("tab", { name: /春フェス本番/ }));
    expect(screen.getByRole("heading", { name: "春フェス本番" })).toBeInTheDocument();
    expect(screen.getByText(/楽器構成・譜割りはまだ登録されていません/)).toBeInTheDocument();
    expect(screen.getByText("Take The A Train")).toBeInTheDocument();

    // 閉じるボタン
    fireEvent.click(screen.getAllByRole("button", { name: "閉じる" })[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
