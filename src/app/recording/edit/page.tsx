import {
  getRecordingServer,
  getRecordingEventsServer,
} from "@/src/features/recording/api/recording-server-actions";
import { RecordingEditClient } from "@/src/features/recording/views/edit/RecordingEditClient";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

type Props = {
  searchParams: Promise<{ mode?: string; recordingId?: string; eventId?: string }>;
};

export const dynamic = "force-dynamic";

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { mode = "new", recordingId } = await searchParams;

  if (mode === "new" || !recordingId) {
    return { title: "録音・録画新規登録" };
  }

  const recording = await getRecordingServer(recordingId);
  return {
    title: recording?.title ? `${recording.title} - 録音・録画編集` : "録音・録画編集",
  };
}

export default async function RecordingEditPage({ searchParams }: Props) {
  const { mode = "new", recordingId, eventId } = await searchParams;
  const validModes = ["new", "edit", "copy"];
  if (!validModes.includes(mode)) notFound();

  const isEditOrCopy = mode === "edit" || mode === "copy";

  const [initialRecording, events] = await Promise.all([
    isEditOrCopy && recordingId ? getRecordingServer(recordingId) : Promise.resolve(null),
    getRecordingEventsServer(),
  ]);

  if (isEditOrCopy && !initialRecording) {
    notFound();
  }

  return (
    <RecordingEditClient
      mode={mode as "new" | "edit" | "copy"}
      recordingId={recordingId}
      initialRecording={initialRecording}
      events={events}
      defaultEventId={eventId}
    />
  );
}
