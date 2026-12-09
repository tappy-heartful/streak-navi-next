import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/src/lib/firebase";
import { DayOfWeek } from "@/src/lib/firestore/types";

export interface SaveAppSettingsInput {
  weeklyLineDayOfWeek: DayOfWeek;
}

/**
 * アプリ設定 (configs/appSettings) を保存する (システム管理者専用)
 */
export async function saveAppSettings(
  input: SaveAppSettingsInput,
  updatedBy: string
): Promise<void> {
  await setDoc(
    doc(db, "configs", "appSettings"),
    {
      weeklyLineDayOfWeek: input.weeklyLineDayOfWeek,
      updatedBy,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}
