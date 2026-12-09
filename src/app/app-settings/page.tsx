import type { Metadata } from "next";
import { getAppSettingsServer } from "@/src/features/app-settings/api/app-settings-server-actions";
import { AppSettingsClient } from "@/src/features/app-settings/views/AppSettingsClient";

export const metadata: Metadata = {
  title: "アプリ設定 - Streak Navi",
};

export const dynamic = "force-dynamic";

export default async function AppSettingsPage() {
  const initialSettings = await getAppSettingsServer();
  return <AppSettingsClient initialSettings={initialSettings} />;
}
