import { describe, it, expect } from "vitest";
import {
  dotDateToJstRangeMillis,
  formatAccountingSeasonDisplayName,
  getPreviousAccountingSeasonId,
  shouldRemindAccountingSeason,
} from "./accounting-reminder";

describe("accounting-reminder（会計精算リマインド対象判定・JST境界ユーティリティ）", () => {
  it("基準日から直前に終了した前シーズンIDを正確に判定できる（年またぎ含む）", () => {
    expect(getPreviousAccountingSeasonId("2026.12.16")).toBe("2026-summer");
    expect(getPreviousAccountingSeasonId("2027.01.08")).toBe("2026-autumn");
    expect(getPreviousAccountingSeasonId("2027.04.08")).toBe("2027-winter");
    expect(getPreviousAccountingSeasonId("2027.07.08")).toBe("2027-spring");
  });

  it("name未設定のシーズンでも undefined にせず安全に表示名を生成する", () => {
    expect(
      formatAccountingSeasonDisplayName({
        year: 2026,
        seasonKey: "spring",
        name: undefined,
      })
    ).toBe("2026年 春シーズン");

    expect(
      formatAccountingSeasonDisplayName({
        year: 2026,
        seasonKey: "summer",
        name: "2026年 夏シーズン",
      })
    ).toBe("2026年 夏シーズン");
  });

  it("直前終了シーズン(未完了)のみN日周期で催促し、古い過去シーズン(spring等)や清算完了済みは除外する", () => {
    const summer = {
      id: "2026-summer",
      year: 2026,
      seasonKey: "summer" as const,
      endDate: "2026.09.30",
    };
    const springOld = {
      id: "2026-spring",
      year: 2026,
      seasonKey: "spring" as const,
      endDate: "2026.06.30",
    };
    const summerSettled = {
      ...summer,
      settledAt: 1791000000000,
    };

    // 2026.09.30 + 7日 = 2026.10.07 → ヒット
    expect(shouldRemindAccountingSeason(summer, "2026.10.07", 7)).toBe(true);
    // 周期外 (10.08) → 対象外
    expect(shouldRemindAccountingSeason(summer, "2026.10.08", 7)).toBe(false);
    // 終了当日以前 → 対象外
    expect(shouldRemindAccountingSeason(summer, "2026.09.30", 7)).toBe(false);
    // 清算完了済み (settledAt あり) → 除外
    expect(shouldRemindAccountingSeason(summerSettled, "2026.10.07", 7)).toBe(false);
    // 2つ以上前の過去シーズン (2026-spring) → 暴発防止のため必ず除外
    expect(shouldRemindAccountingSeason(springOld, "2026.10.06", 7)).toBe(false);
    expect(shouldRemindAccountingSeason(springOld, "2026.10.06", 7, true)).toBe(false);
  });

  it("dotDateToJstRangeMillis が実行環境のタイムゾーンに依存せずJST(+09:00)境界を返す", () => {
    const { startMs, endMs } = dotDateToJstRangeMillis("2026.10.01", "2026.12.31");
    // 2026-10-01 00:00:00 JST = 2026-09-30 15:00:00 UTC
    expect(new Date(startMs).toISOString()).toBe("2026-09-30T15:00:00.000Z");
    // 2026-12-31 23:59:59.999 JST = 2026-12-31 14:59:59.999 UTC
    expect(new Date(endMs).toISOString()).toBe("2026-12-31T14:59:59.999Z");
  });
});
