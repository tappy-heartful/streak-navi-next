import { getRecordingServer } from "@/src/features/recording/api/recording-server-actions";
import { RecordingConfirmClient } from "@/src/features/recording/views/confirm/RecordingConfirmClient";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

type Props = {
  searchParams: Promise<{ recordingId?: string }>;
};

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { recordingId } = await searchParams;
  if (!recordingId) return { title: "録音・録画詳細" };

  const recordingData = await getRecordingServer(recordingId);
  return {
    title: recordingData?.title ? `${recordingData.title} - 録音・録画` : "録音・録画詳細",
  };
}

export default async function RecordingConfirmPage({ searchParams }: Props) {
  const { recordingId } = await searchParams;
  if (!recordingId) notFound();

  const recordingData = await getRecordingServer(recordingId);
  if (!recordingData) notFound();

  return <RecordingConfirmClient recordingData={recordingData} recordingId={recordingId} />;
}
