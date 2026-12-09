import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/src/lib/firebase";
import { normalizeAttendanceRemindDays } from "../lib/remind-days";

export interface SaveAppSettingsInput {
  attendanceRemindDaysBefore: number[];
}

/**
 * アプリ設定 (configs/appSettings) を保存する (システム管理者専用)
 */
export async function saveAppSettings(
  input: SaveAppSettingsInput,
  updatedBy: string
): Promise<void> {
  const normalizedDays = normalizeAttendanceRemindDays(input.attendanceRemindDaysBefore);
  await setDoc(
    doc(db, "configs", "appSettings"),
    {
      attendanceRemindDaysBefore: normalizedDays,
      updatedBy,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}
