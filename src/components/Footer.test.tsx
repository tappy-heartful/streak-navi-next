import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/src/lib/firebase", () => ({
  db: {},
  auth: {},
  storage: {},
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/home",
}));

vi.mock("@/src/contexts/AuthContext", () => ({
  useAuth: () => ({
    userData: { id: "u1", displayName: "テスト太郎", pictureUrl: "" },
  }),
}));

import Footer from "./Footer";

describe("Footer（コピーライト年号の自動表示）", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("JST基準で2026年12月31日 23:59のときは 2026 を表示する", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-31T23:59:59+09:00"));

    render(<Footer />);
    expect(screen.getByText("© 2026 Swing Streak Jazz Orchestra")).toBeInTheDocument();
  });

  it("JST基準で2027年1月1日 00:00（UTCでは前年）のときは 2027 を表示する", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T00:00:00+09:00"));

    render(<Footer />);
    expect(screen.getByText("© 2027 Swing Streak Jazz Orchestra")).toBeInTheDocument();
  });
});
