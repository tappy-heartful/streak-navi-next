import "server-only";
import { adminDb } from "@/src/lib/firebase-admin";
import { AppSettings } from "@/src/lib/firestore/types";
import { DEFAULT_ATTENDANCE_REMIND_DAYS, normalizeAttendanceRemindDays } from "../lib/remind-days";

/**
 * アプリ設定 (configs/appSettings) を取得する
 */
export async function getAppSettingsServer(): Promise<AppSettings> {
  try {
    const docSnap = await adminDb.collection("configs").doc("appSettings").get();
    if (!docSnap.exists) {
      return {
        attendanceRemindDaysBefore: [...DEFAULT_ATTENDANCE_REMIND_DAYS],
      };
    }
    const data = docSnap.data() || {};
    return {
      attendanceRemindDaysBefore: normalizeAttendanceRemindDays(data.attendanceRemindDaysBefore),
      updatedAt: data.updatedAt?.toMillis
        ? data.updatedAt.toMillis()
        : typeof data.updatedAt === "number"
        ? data.updatedAt
        : undefined,
      updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : undefined,
    };
  } catch (err) {
    console.error("Failed to load appSettings on server:", err);
    return {
      attendanceRemindDaysBefore: [...DEFAULT_ATTENDANCE_REMIND_DAYS],
    };
  }
}
