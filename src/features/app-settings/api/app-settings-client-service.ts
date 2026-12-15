import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/src/lib/firebase";
import { AppSettings } from "@/src/lib/firestore/types";
import { normalizeAppSettings } from "../lib/remind-days";

export type SaveAppSettingsInput = Omit<AppSettings, "updatedAt" | "updatedBy">;

/**
 * アプリ設定 (configs/appSettings) を保存する (システム管理者専用)
 */
export async function saveAppSettings(
  input: SaveAppSettingsInput,
  updatedBy: string
): Promise<void> {
  const normalized = normalizeAppSettings(input as unknown as Record<string, unknown>);
  await setDoc(
    doc(db, "configs", "appSettings"),
    {
      weeklyGroupNoticeEnabled: normalized.weeklyGroupNoticeEnabled,
      weeklyGroupNoticeDayOfWeek: normalized.weeklyGroupNoticeDayOfWeek,
      weeklyGroupNoticeRecentWeeks: normalized.weeklyGroupNoticeRecentWeeks,
      attendanceRemindDaysBefore: normalized.attendanceRemindDaysBefore,
      acceptanceStartRemindDaysBefore: normalized.acceptanceStartRemindDaysBefore,
      acceptanceEndRemindDaysBefore: normalized.acceptanceEndRemindDaysBefore,
      todoRemindDaysBefore: normalized.todoRemindDaysBefore,
      todoOverdueRemindIntervalDays: normalized.todoOverdueRemindIntervalDays,
      travelSubsidyRemindIntervalDays: normalized.travelSubsidyRemindIntervalDays,
      accountingRemindIntervalDays: normalized.accountingRemindIntervalDays,
      yesterdayEventNoticeDaysAfter: normalized.yesterdayEventNoticeDaysAfter,
      seasonSettlementNoticeDay: normalized.seasonSettlementNoticeDay,
      seasonSettlementDeadlineDay: normalized.seasonSettlementDeadlineDay,
      updatedBy,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}
