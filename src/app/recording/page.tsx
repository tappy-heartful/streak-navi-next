import { getRecordingsServer } from "@/src/features/recording/api/recording-server-actions";
import { RecordingListClient } from "@/src/features/recording/views/list/RecordingListClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "録音・録画一覧",
};

export const dynamic = "force-dynamic";

export default async function RecordingListPage() {
  const recordings = await getRecordingsServer();

  return <RecordingListClient initialData={{ recordings }} />;
}
