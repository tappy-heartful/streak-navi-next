import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { RecordingConfirmClient } from "./RecordingConfirmClient";
import { Recording } from "@/src/lib/firestore/types";

vi.mock("@/src/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { uid: "u1" },
    isAdmin: false,
  }),
}));

vi.mock("@/src/components/Layout/BaseLayout", () => ({
  BaseLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/src/components/Layout/ConfirmLayout", () => ({
  ConfirmLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/src/lib/functions", () => ({
  showDialog: vi.fn().mockResolvedValue(true),
}));

describe("RecordingConfirmClient（タイムスタンプ頭出し再生・フィルタ）", () => {
  const sampleRecording: Recording = {
    id: "rec-1",
    title: "2026 第5回リハ アーカイブ",
    date: "2026.12.20",
    category: "video",
    youtubeUrls: ["https://www.youtube.com/live/dQw4w9WgXcQ"],
    youtubeTimestamps: [
      { time: "05:12", title: "Sing, Sing, Sing", comment: "全体通し", kind: "song", videoIndex: 0 },
      {
        time: "12:40",
        title: "Sing, Sing, Sing",
        comment: "Tp・Saxバランス調整",
        kind: "comment",
        videoIndex: 0,
      },
    ],
    createdBy: "u1",
    createdByName: "リーダー",
  };

  it("タイムスタンプをクリックすると埋め込みYouTubeが指定秒数で頭出し再生される", () => {
    render(<RecordingConfirmClient recordingData={sampleRecording} recordingId="rec-1" />);

    const iframeBefore = screen.getByTitle("2026 第5回リハ アーカイブ YouTube 1") as HTMLIFrameElement;
    expect(iframeBefore.src).toContain("https://www.youtube.com/embed/dQw4w9WgXcQ?playsinline=1");

    // 12:40 (760秒) のコメントタイムスタンプをクリック
    fireEvent.click(screen.getByText("Tp・Saxバランス調整"));

    const iframeAfter = screen.getByTitle("2026 第5回リハ アーカイブ YouTube 1") as HTMLIFrameElement;
    expect(iframeAfter.src).toContain(
      "https://www.youtube.com/embed/dQw4w9WgXcQ?start=760&autoplay=1&playsinline=1"
    );
  });

  it("曲・コメントの種別フィルタでタイムスタンプを絞り込める", () => {
    render(<RecordingConfirmClient recordingData={sampleRecording} recordingId="rec-1" />);

    expect(screen.getByText("全体通し")).toBeInTheDocument();
    expect(screen.getByText("Tp・Saxバランス調整")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /💬 コメント/ }));
    expect(screen.queryByText("全体通し")).not.toBeInTheDocument();
    expect(screen.getByText("Tp・Saxバランス調整")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /🎵 曲/ }));
    expect(screen.getByText("全体通し")).toBeInTheDocument();
    expect(screen.queryByText("Tp・Saxバランス調整")).not.toBeInTheDocument();
  });
});
