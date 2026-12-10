import { getCallServer, getCallConfirmDataServer } from "@/src/features/call/api/call-server-actions";
import { CallConfirmClient } from "@/src/features/call/views/confirm/CallConfirmClient";
import { getAppSettingsServer } from "@/src/features/app-settings/api/app-settings-server-actions";
import { buildAcceptanceNotificationSchedule } from "@/src/features/app-settings/lib/notification-schedule";
import { format } from "@/src/lib/functions";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

type Props = {
  searchParams: Promise<{ callId?: string }>;
};

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { callId } = await searchParams;
  if (!callId) return { title: "曲募集詳細" };

  const callData = await getCallServer(callId);
  return {
    title: callData?.title ? `${callData.title} - 曲募集詳細` : "曲募集詳細",
  };
}

export const dynamic = "force-dynamic";

export default async function CallConfirmPage({ searchParams }: Props) {
  const { callId } = await searchParams;

  if (!callId) notFound();

  const [callData, confirmData, appSettings] = await Promise.all([
    getCallServer(callId),
    getCallConfirmDataServer(callId),
    getAppSettingsServer(),
  ]);

  if (!callData) notFound();

  const todayStr = format(new Date(), "yyyy.MM.dd");
  const notificationSchedule = buildAcceptanceNotificationSchedule(
    { acceptStartDate: callData.acceptStartDate, acceptEndDate: callData.acceptEndDate },
    appSettings,
    todayStr
  );

  return (
    <CallConfirmClient
      callData={callData}
      callId={callId}
      callAnswers={confirmData.callAnswers}
      usersMap={confirmData.usersMap}
      scoreStatusMap={confirmData.scoreStatusMap}
      notificationSchedule={notificationSchedule}
    />
  );
}
