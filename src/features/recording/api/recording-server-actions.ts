import "server-only";
import { adminDb } from "@/src/lib/firebase-admin";
import {
  Recording,
  RecordingCategory,
  RecordingFile,
  RecordingLink,
  RecordingTimestamp,
  RecordingTimestampKind,
} from "@/src/lib/firestore/types";

function toRecordingDoc(doc: FirebaseFirestore.DocumentSnapshot): Recording {
  const data = doc.data() || {};
  const category: RecordingCategory =
    data.category === "audio" || data.category === "video" || data.category === "other"
      ? data.category
      : "other";

  const files: RecordingFile[] = Array.isArray(data.files)
    ? data.files.map((f: Record<string, unknown>) => ({
        name: String(f.name || ""),
        url: String(f.url || ""),
        path: String(f.path || ""),
        contentType: typeof f.contentType === "string" ? f.contentType : undefined,
        size: typeof f.size === "number" ? f.size : undefined,
      }))
    : [];

  const links: RecordingLink[] = Array.isArray(data.links)
    ? data.links.map((l: Record<string, unknown>) => ({
        title: String(l.title || ""),
        url: String(l.url || ""),
      }))
    : [];

  const youtubeUrls: string[] = Array.isArray(data.youtubeUrls)
    ? data.youtubeUrls.filter((u: unknown): u is string => typeof u === "string" && u.trim().length > 0)
    : [];

  const youtubeTimestamps: RecordingTimestamp[] = Array.isArray(data.youtubeTimestamps)
    ? data.youtubeTimestamps
        .map((t: Record<string, unknown>) => {
          const kind: RecordingTimestampKind =
            t.kind === "song" || t.kind === "comment" || t.kind === "other"
              ? t.kind
              : "song";
          const videoIndex =
            typeof t.videoIndex === "number" && Number.isInteger(t.videoIndex) && t.videoIndex >= 0
              ? t.videoIndex
              : 0;
          return {
            time: String(t.time || "").trim(),
            title: String(t.title || "").trim(),
            ...(typeof t.comment === "string" && t.comment.trim() ? { comment: t.comment.trim() } : {}),
            kind,
            videoIndex,
          };
        })
        .filter((t) => t.time.length > 0 && t.title.length > 0)
    : [];

  const toMillis = (val: unknown): number => {
    if (!val) return 0;
    if (typeof val === "number") return val;
    if (typeof val === "object" && val !== null && "toMillis" in val && typeof (val as { toMillis: () => number }).toMillis === "function") {
      return (val as { toMillis: () => number }).toMillis();
    }
    return 0;
  };

  return {
    id: doc.id,
    title: String(data.title || ""),
    date: String(data.date || ""),
    category,
    eventId: typeof data.eventId === "string" ? data.eventId : "",
    eventTitle: typeof data.eventTitle === "string" ? data.eventTitle : "",
    description: typeof data.description === "string" ? data.description : "",
    youtubeUrls,
    youtubeTimestamps,
    links,
    files,
    createdBy: typeof data.createdBy === "string" ? data.createdBy : "",
    createdByName: typeof data.createdByName === "string" ? data.createdByName : "",
    createdAt: toMillis(data.createdAt),
    updatedAt: toMillis(data.updatedAt),
  };
}

/**
 * 録音・録画一覧を取得（収録日降順・登録日時降順）
 */
export async function getRecordingsServer(limitCount?: number): Promise<Recording[]> {
  const snap = await adminDb.collection("recordings").get();
  const list = snap.docs.map(toRecordingDoc);

  list.sort((a, b) => {
    const dateCompare = (b.date || "").localeCompare(a.date || "");
    if (dateCompare !== 0) return dateCompare;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  return limitCount ? list.slice(0, limitCount) : list;
}

/**
 * 録音・録画詳細をIDで取得
 */
export async function getRecordingServer(recordingId: string): Promise<Recording | null> {
  const docSnap = await adminDb.collection("recordings").doc(recordingId).get();
  if (!docSnap.exists) return null;
  return toRecordingDoc(docSnap);
}

export interface RecordingEventOption {
  id: string;
  title: string;
  date: string;
  songTitles: string[];
}

/**
 * 紐付け用のイベント一覧を取得（日付降順・セットリスト曲名付き）
 */
export async function getRecordingEventsServer(): Promise<RecordingEventOption[]> {
  const [eventsSnap, scoresSnap] = await Promise.all([
    adminDb.collection("events").get(),
    adminDb.collection("scores").get(),
  ]);

  const scoresMap: Record<string, string> = {};
  scoresSnap.docs.forEach((doc) => {
    const d = doc.data() || {};
    const name = String(d.title || d.abbreviation || "").trim();
    if (name) scoresMap[doc.id] = name;
  });

  const events = eventsSnap.docs.map((doc) => {
    const data = doc.data() || {};
    const songTitles: string[] = [];
    const seen = new Set<string>();
    if (Array.isArray(data.setlist)) {
      for (const group of data.setlist as Array<{ songIds?: unknown[] }>) {
        if (!Array.isArray(group?.songIds)) continue;
        for (const sid of group.songIds) {
          if (typeof sid !== "string") continue;
          const title = scoresMap[sid];
          if (title && !seen.has(title)) {
            seen.add(title);
            songTitles.push(title);
          }
        }
      }
    }

    return {
      id: doc.id,
      title: String(data.title || ""),
      date: String(data.date || ""),
      songTitles,
    };
  });

  return events.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}
