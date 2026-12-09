import "server-only";
import { adminDb } from "@/src/lib/firebase-admin";
import { AppSettings } from "@/src/lib/firestore/types";
import { DEFAULT_WEEKLY_LINE_DAY_OF_WEEK, normalizeDayOfWeek } from "../lib/day-of-week";

/**
 * アプリ設定 (configs/appSettings) を取得する
 */
export async function getAppSettingsServer(): Promise<AppSettings> {
  try {
    const docSnap = await adminDb.collection("configs").doc("appSettings").get();
    if (!docSnap.exists) {
      return {
        weeklyLineDayOfWeek: DEFAULT_WEEKLY_LINE_DAY_OF_WEEK,
      };
    }
    const data = docSnap.data() || {};
    return {
      weeklyLineDayOfWeek: normalizeDayOfWeek(data.weeklyLineDayOfWeek),
      updatedAt: data.updatedAt?.toMillis ? data.updatedAt.toMillis() : (typeof data.updatedAt === "number" ? data.updatedAt : undefined),
      updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : undefined,
    };
  } catch (err) {
    console.error("Failed to load appSettings on server:", err);
    return {
      weeklyLineDayOfWeek: DEFAULT_WEEKLY_LINE_DAY_OF_WEEK,
    };
  }
}
