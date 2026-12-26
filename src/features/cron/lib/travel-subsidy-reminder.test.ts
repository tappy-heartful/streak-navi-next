import { describe, it, expect } from "vitest";
import {
  ATTENDING_STATUS_ID,
  buildTravelSubsidyApplyUrl,
  buildTravelSubsidyReminderMessage,
  buildVenueFeeApplyUrl,
  extractAttendingUserIds,
  getCurrentAccountingSeasonPeriod,
  isSubmittedTravelSubsidyExpense,
  shouldRemindEventTravelSubsidy,
  STUDIO_CATEGORY_ID,
  STUDIO_ITEM_ID,
  STUDIO_TYPE_ID,
  TRAVEL_CATEGORY_ID,
  TRAVEL_ITEM_ID,
  TRAVEL_TYPE_ID,
} from "./travel-subsidy-reminder";

describe("travel-subsidy-reminder（旅費補助未提出リマインド判定ロジック）", () => {
  it("attendanceStatuses マスタの出席ID '1' のみを出席者として抽出し、欠席('2')や推測値('attending')を除外する", () => {
    expect(ATTENDING_STATUS_ID).toBe("1");

    const uids = extractAttendingUserIds(
      [
        { eventId: "ev1", uid: "u_attend_1", status: "1" },
        { docId: "ev1_u_attend_2", status: "1" },
        { eventId: "ev1", uid: "u_absent", status: "2" },
        { eventId: "ev1", uid: "u_legacy_wrong", status: "attending" },
        { eventId: "ev2", uid: "u_other_event", status: "1" },
      ],
      "ev1"
    );

    expect(uids).toEqual(["u_attend_1", "u_attend_2"]);
  });

  it("現行会計シーズン内の過去イベントのみをN日周期で催促対象にし、過去シーズンの土曜イベントによる暴発を防ぐ", () => {
    // 2026.12.19 (土) は 2026秋シーズン (2026.10.01〜2026.12.31)
    expect(getCurrentAccountingSeasonPeriod("2026.12.19")).toEqual({
      start: "2026.10.01",
      end: "2026.12.31",
    });

    // 2026.11.28 (土) → 7日後(12.05)・14日後(12.12)・21日後(12.19) にヒット
    expect(shouldRemindEventTravelSubsidy("2026.11.28", "2026.12.05", 7)).toBe(true);
    expect(shouldRemindEventTravelSubsidy("2026.11.28", "2026.12.12", 7)).toBe(true);
    expect(shouldRemindEventTravelSubsidy("2026.11.28", "2026.12.19", 7)).toBe(true);
    // 周期外の日は対象外
    expect(shouldRemindEventTravelSubsidy("2026.11.28", "2026.12.16", 7)).toBe(false);
    // 開催当日・未来イベントは対象外
    expect(shouldRemindEventTravelSubsidy("2026.12.19", "2026.12.19", 7)).toBe(false);
    expect(shouldRemindEventTravelSubsidy("2026.12.26", "2026.12.19", 7)).toBe(false);

    // 2026.09.26 (夏シーズン・土曜) や 2025.12.13 (前年・土曜) は 7の倍数日後でもシーズン外なので必ず除外
    expect(shouldRemindEventTravelSubsidy("2026.09.26", "2026.12.19", 7)).toBe(false);
    expect(shouldRemindEventTravelSubsidy("2025.12.13", "2026.12.19", 7)).toBe(false);
    // isForce でも過去シーズンのイベントは暴発させない
    expect(shouldRemindEventTravelSubsidy("2026.09.26", "2026.12.19", 7, true)).toBe(false);
  });

  it("旅費補助申請を厳密判定し、同じtypeIdのスタジオ代申請や差し戻し済みを『申請済み』と誤認しない", () => {
    // 承認済み・審査待ちの旅費補助は提出済み
    expect(
      isSubmittedTravelSubsidyExpense({
        typeId: TRAVEL_TYPE_ID,
        categoryId: TRAVEL_CATEGORY_ID,
        itemId: TRAVEL_ITEM_ID,
        isTravel: true,
        status: "approved",
      })
    ).toBe(true);

    expect(
      isSubmittedTravelSubsidyExpense({
        typeId: TRAVEL_TYPE_ID,
        categoryId: TRAVEL_CATEGORY_ID,
        itemId: TRAVEL_ITEM_ID,
        status: "pending",
      })
    ).toBe(true);

    // 同じ typeId (支出) でもスタジオ代申請は旅費補助ではない
    expect(
      isSubmittedTravelSubsidyExpense({
        typeId: TRAVEL_TYPE_ID,
        categoryId: "YgrT3vCEkoYC88ZDFeWo",
        itemId: "CvkhOp2UV0chRO4dlbL8",
        isTravel: false,
        status: "approved",
      })
    ).toBe(false);

    // 差し戻し (returned) は再提出が必要なため未提出扱い
    expect(
      isSubmittedTravelSubsidyExpense({
        typeId: TRAVEL_TYPE_ID,
        categoryId: TRAVEL_CATEGORY_ID,
        itemId: TRAVEL_ITEM_ID,
        isTravel: true,
        status: "returned",
      })
    ).toBe(false);
  });

  it("旅費補助・会場費の申請URLが正しいマスタIDとイベントID付きで生成される", () => {
    expect(buildTravelSubsidyApplyUrl("https://streak-navi.vercel.app/", "ev_123")).toBe(
      `https://streak-navi.vercel.app/expense-apply/edit?mode=new&typeId=${TRAVEL_TYPE_ID}&categoryId=${TRAVEL_CATEGORY_ID}&itemId=${TRAVEL_ITEM_ID}&eventId=ev_123`
    );
    expect(buildVenueFeeApplyUrl("https://streak-navi.vercel.app/", "ev_123")).toBe(
      `https://streak-navi.vercel.app/expense-apply/edit?mode=new&typeId=${STUDIO_TYPE_ID}&categoryId=${STUDIO_CATEGORY_ID}&itemId=${STUDIO_ITEM_ID}&eventId=ev_123`
    );
  });

  it("旅費補助リマインド本文に旅費補助URLだけでなく会場費の催促文言と会場費経費申請URLも含まれる（居住地登録済／未登録の両方）", () => {
    const expectedTravelUrl = buildTravelSubsidyApplyUrl("https://streak-navi.vercel.app", "ev_99");
    const expectedVenueFeeUrl = buildVenueFeeApplyUrl("https://streak-navi.vercel.app", "ev_99");

    const registeredMsg = buildTravelSubsidyReminderMessage({
      eventId: "ev_99",
      eventTitle: "冬ライブ練習",
      dateStr: "12/20",
      baseUrl: "https://streak-navi.vercel.app/",
      isLocationUnregistered: false,
    });
    expect(registeredMsg).toContain("【旅費補助申請のリマインド】");
    expect(registeredMsg).toContain(expectedTravelUrl);
    expect(registeredMsg).toContain("会場費（スタジオ代）を出してくださった方は、以下より会場費の経費申請もお願いいたします");
    expect(registeredMsg).toContain(expectedVenueFeeUrl);
    expect(registeredMsg).toContain("https://streak-navi.vercel.app/user/edit");

    const unregisteredMsg = buildTravelSubsidyReminderMessage({
      eventId: "ev_99",
      eventTitle: "冬ライブ練習",
      dateStr: "12/20",
      baseUrl: "https://streak-navi.vercel.app",
      isLocationUnregistered: true,
    });
    expect(unregisteredMsg).toContain("【登録情報（居住地）登録と旅費補助申請のお願い】");
    expect(unregisteredMsg).toContain(expectedTravelUrl);
    expect(unregisteredMsg).toContain("会場費（スタジオ代）を出してくださった方は、以下より会場費の経費申請もお願いいたします");
    expect(unregisteredMsg).toContain(expectedVenueFeeUrl);
    expect(unregisteredMsg).toContain("https://streak-navi.vercel.app/user/edit");
  });
});
