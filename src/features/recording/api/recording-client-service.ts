"use client";

import { auth, db } from "@/src/lib/firebase";
import { collection, addDoc, doc, updateDoc, serverTimestamp, deleteDoc } from "firebase/firestore";
import {
  RecordingCategory,
  RecordingFile,
  RecordingLink,
  RecordingTimestamp,
} from "@/src/lib/firestore/types";
import { normalizeTimestampString, sortTimestamps } from "@/src/features/recording/lib/timestamp-utils";

export interface RecordingFormPayload {
  title: string;
  date: string; // "yyyy-MM-dd" or "yyyy.MM.dd"
  category: RecordingCategory;
  eventId?: string;
  eventTitle?: string;
  description?: string;
  youtubeUrls: string[];
  youtubeTimestamps?: RecordingTimestamp[];
  links: RecordingLink[];
  files: RecordingFile[];
}

export async function saveRecording(
  mode: "new" | "edit" | "copy",
  data: RecordingFormPayload,
  actor: { uid?: string; displayName?: string },
  recordingId?: string
): Promise<string> {
  const uid = auth.currentUser?.uid || actor.uid || "";
  const displayName = actor.displayName || "メンバー";

  if (!uid) {
    throw new Error("validation:ログイン情報が確認できませんでした。再度ログインしてください。");
  }

  const normalizedDate = data.date.replace(/-/g, ".");
  const cleanYoutubeUrls = data.youtubeUrls.map((u) => u.trim()).filter(Boolean);
  const cleanYoutubeTimestamps = sortTimestamps(
    (data.youtubeTimestamps || [])
      .map((t) => {
        const normalizedTime = normalizeTimestampString(t.time);
        const title = (t.title || "").trim();
        const comment = (t.comment || "").trim();
        if (!normalizedTime || !title) return null;
        return {
          time: normalizedTime,
          title,
          ...(comment ? { comment } : {}),
          kind: t.kind === "comment" || t.kind === "other" ? t.kind : ("song" as const),
          videoIndex:
            typeof t.videoIndex === "number" && Number.isInteger(t.videoIndex) && t.videoIndex >= 0
              ? t.videoIndex
              : 0,
        };
      })
      .filter((t): t is NonNullable<typeof t> => t !== null)
  );
  const cleanLinks = data.links
    .map((l) => ({ title: l.title.trim(), url: l.url.trim() }))
    .filter((l) => l.url.length > 0);
  const cleanFiles = data.files.map((f) => ({
    name: f.name,
    url: f.url,
    path: f.path,
    ...(f.contentType ? { contentType: f.contentType } : {}),
    ...(typeof f.size === "number" ? { size: f.size } : {}),
  }));

  if (cleanFiles.length === 0 && cleanYoutubeUrls.length === 0 && cleanLinks.length === 0) {
    throw new Error("validation:ファイル、YouTube URL、外部リンクのいずれか1つ以上を登録してください。");
  }

  const payload = {
    title: data.title.trim(),
    date: normalizedDate,
    category: data.category,
    eventId: data.eventId || "",
    eventTitle: data.eventTitle || "",
    description: (data.description || "").trim(),
    youtubeUrls: cleanYoutubeUrls,
    youtubeTimestamps: cleanYoutubeTimestamps,
    links: cleanLinks,
    files: cleanFiles,
    updatedAt: serverTimestamp(),
  };

  if (mode === "edit" && recordingId) {
    const docRef = doc(db, "recordings", recordingId);
    await updateDoc(docRef, payload);
    return recordingId;
  } else {
    const docRef = await addDoc(collection(db, "recordings"), {
      ...payload,
      createdBy: uid,
      createdByName: displayName,
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  }
}

export async function deleteRecording(recordingId: string): Promise<void> {
  await deleteDoc(doc(db, "recordings", recordingId));
}

/**
 * 既存の録音・録画データをイベントへ紐づける
 */
export async function linkRecordingToEvent(
  recordingId: string,
  eventId: string,
  eventTitle: string
): Promise<void> {
  await updateDoc(doc(db, "recordings", recordingId), {
    eventId,
    eventTitle,
    updatedAt: serverTimestamp(),
  });
}

/**
 * 録音・録画データのイベント紐づけを解除する（録音・録画データ自体は残る）
 */
export async function unlinkRecordingFromEvent(recordingId: string): Promise<void> {
  await updateDoc(doc(db, "recordings", recordingId), {
    eventId: "",
    eventTitle: "",
    updatedAt: serverTimestamp(),
  });
}
