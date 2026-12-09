import "server-only";
import { adminDb } from "@/src/lib/firebase-admin";
import { AppSettings } from "@/src/lib/firestore/types";
import { DEFAULT_APP_SETTINGS, normalizeAppSettings } from "../lib/remind-days";

/**
 * アプリ設定 (configs/appSettings) を取得する
 */
export async function getAppSettingsServer(): Promise<AppSettings> {
  try {
    const docSnap = await adminDb.collection("configs").doc("appSettings").get();
    if (!docSnap.exists) {
      return { ...DEFAULT_APP_SETTINGS };
    }
    return normalizeAppSettings(docSnap.data() as Record<string, unknown>);
  } catch (err) {
    console.error("Failed to load appSettings on server:", err);
    return { ...DEFAULT_APP_SETTINGS };
  }
}
