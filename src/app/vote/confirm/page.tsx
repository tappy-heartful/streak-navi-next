import { notFound } from "next/navigation";
import { fetchVote, fetchVoteAnswersByVoteId } from "@/src/features/vote/api/vote-server-actions";
import { VoteConfirmClient } from "@/src/features/vote/views/confirm/VoteConfirmClient";
import { getAppSettingsServer } from "@/src/features/app-settings/api/app-settings-server-actions";
import { buildAcceptanceNotificationSchedule } from "@/src/features/app-settings/lib/notification-schedule";
import { format } from "@/src/lib/functions";
import { adminDb as db } from "@/src/lib/firebase-admin";

import type { Metadata } from "next";

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ voteId?: string }>;
}): Promise<Metadata> {
  const { voteId } = await searchParams;
  if (!voteId) return { title: "曲投票詳細" };

  const vote = await fetchVote(voteId);
  return {
    title: vote?.name ? `${vote.name} - 曲投票詳細` : "曲投票詳細",
  };
}

export default async function VoteConfirmPage({ searchParams }: { searchParams: Promise<{ voteId: string }> }) {
  const { voteId } = await searchParams;
  if (!voteId) notFound();

  const [vote, voteAnswers, usersSnap, appSettings] = await Promise.all([
    fetchVote(voteId),
    fetchVoteAnswersByVoteId(voteId),
    db.collection("users").get(),
    getAppSettingsServer(),
  ]);

  if (!vote) notFound();

  const usersMap: Record<string, {name: string; pictureUrl: string}> = {};
  usersSnap.docs.forEach((doc) => {
    const data = doc.data();
    usersMap[doc.id] = {
      name: data.displayName || "名無し",
      pictureUrl: data.pictureUrl || ""
    };
  });

  const todayStr = format(new Date(), "yyyy.MM.dd");
  const notificationSchedule = buildAcceptanceNotificationSchedule(
    { acceptStartDate: vote.acceptStartDate, acceptEndDate: vote.acceptEndDate },
    appSettings,
    todayStr
  );

  return (
    <VoteConfirmClient
      voteData={vote}
      voteId={voteId}
      voteAnswers={voteAnswers}
      usersMap={usersMap}
      notificationSchedule={notificationSchedule}
    />
  );
}
