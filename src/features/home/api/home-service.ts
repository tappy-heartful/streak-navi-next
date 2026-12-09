import { adminDb } from "@/src/lib/firebase-admin";
import * as utils from "@/src/lib/functions";
import { Announcement, BlueNote, Media, Score, Issue, Board, Recording } from "@/src/lib/firestore/types";
import { getRecordingsServer } from "@/src/features/recording/api/recording-server-actions";
import { toPlainObject } from "@/src/lib/firestore/utils";
import { unstable_cache } from "next/cache";
import {
  AnnouncementSourceData,
  buildHomeAnnouncements,
} from "@/src/features/home/lib/announcement-builder";

function buildAnnouncementSourceFromSnaps(
  eventsSnap: FirebaseFirestore.QuerySnapshot,
  votesSnap: FirebaseFirestore.QuerySnapshot,
  callsSnap: FirebaseFirestore.QuerySnapshot
): AnnouncementSourceData {
  return {
    events: eventsSnap.docs.map(eDoc => {
      const d = eDoc.data();
      return {
        id: eDoc.id,
        title: d.title || "",
        date: d.date || "",
        attendanceType: d.attendanceType === "schedule" ? "schedule" : "attendance",
        acceptStartDate: d.acceptStartDate || "",
        acceptEndDate: d.acceptEndDate || "",
        allowAssign: Boolean(d.allowAssign),
      };
    }),
    votes: votesSnap.docs.map(vDoc => {
      const d = vDoc.data();
      return {
        id: vDoc.id,
        name: d.name || "",
        acceptStartDate: d.acceptStartDate || "",
        acceptEndDate: d.acceptEndDate || "",
      };
    }),
    calls: callsSnap.docs.map(cDoc => {
      const d = cDoc.data();
      return {
        id: cDoc.id,
        title: d.title || "",
        acceptStartDate: d.acceptStartDate || "",
        acceptEndDate: d.acceptEndDate || "",
      };
    }),
  };
}

function buildAnnouncementsFromSnaps(
  eventsSnap: FirebaseFirestore.QuerySnapshot,
  votesSnap: FirebaseFirestore.QuerySnapshot,
  callsSnap: FirebaseFirestore.QuerySnapshot
): Announcement[] {
  return buildHomeAnnouncements(buildAnnouncementSourceFromSnaps(eventsSnap, votesSnap, callsSnap));
}

/**
 * ホーム画面用の統合フィードデータ（重複クエリを排除し、一括取得）
 */
export async function getHomeFeedDataServer() {
  const [eventsSnap, votesSnap, callsSnap, issuesSnap] = await Promise.all([
    adminDb.collection("events").get(),
    adminDb.collection("votes").orderBy("createdAt", "desc").get(),
    adminDb.collection("calls").orderBy("createdAt", "desc").get(),
    adminDb.collection("issues").get(),
  ]);

  const announcements = buildAnnouncementsFromSnaps(eventsSnap, votesSnap, callsSnap);

  const events = eventsSnap.docs.map(toPlainObject);
  const votes = votesSnap.docs.map(toPlainObject);
  const calls = callsSnap.docs.map(toPlainObject);
  const issues = issuesSnap.docs.map(toPlainObject);

  const calendarData = { events, votes, calls, issues };

  return { announcements, calendarData };
}

/**
 * ホーム画面用のお知らせ一覧を取得（サーバーサイド専用）
 */
export async function getAnnouncementsServer() {
  const [votes, calls, events] = await Promise.all([
    adminDb.collection("votes").orderBy("createdAt", "desc").get(),
    adminDb.collection("calls").orderBy("createdAt", "desc").get(),
    adminDb.collection("events").get()
  ]);
  return buildAnnouncementsFromSnaps(events, votes, calls);
}

/**
 * ホーム表示用の譜面データを取得（全件取得ではなくisDispTop=trueのみに絞り込み、最新順でソート）
 */
export async function getScoresServer() {
  const snap = await adminDb.collection("scores")
    .where("isDispTop", "==", true)
    .get();

  const getTime = (val: any): number => {
    if (!val) return 0;
    if (typeof val === "number") return val;
    if (typeof val.toMillis === "function") return val.toMillis();
    if (val instanceof Date) return val.getTime();
    if (typeof val === "string") {
      const parsed = Date.parse(val);
      return isNaN(parsed) ? 0 : parsed;
    }
    return 0;
  };

  const scores = snap.docs.map(doc => {
    const data = toPlainObject(doc);
    return {
      ...data,
      youtubeId: utils.extractYouTubeId(data.referenceTrack)
    };
  }) as unknown as Score[];

  return scores.sort((a: any, b: any) => {
    const timeA = getTime(a.createdAt) || getTime(a.updatedAt);
    const timeB = getTime(b.createdAt) || getTime(b.updatedAt);
    return timeB - timeA;
  });
}

/**
 * 名盤紹介データ（更新頻度が低いため24時間キャッシュ）
 */
export const getBlueNotesServer = unstable_cache(
  async () => {
    const snap = await adminDb.collection("blueNotes").orderBy("__name__", "asc").get();
    return snap.docs.map(toPlainObject) as unknown as BlueNote[];
  },
  ["home-blue-notes-cache"],
  { revalidate: 86400 } // 24時間キャッシュ
);

export async function getMediasServer(count = 10) {
  const snap = await adminDb.collection("medias").orderBy("date", "desc").limit(count).get();
  return snap.docs.map(toPlainObject) as unknown as Media[];
}

export async function getCalendarDataServer() {
  const [eventsSnap, votesSnap, callsSnap, issuesSnap] = await Promise.all([
    adminDb.collection("events").get(),
    adminDb.collection("votes").get(),
    adminDb.collection("calls").get(),
    adminDb.collection("issues").get(),
  ]);

  const events = eventsSnap.docs.map(toPlainObject);
  const votes = votesSnap.docs.map(toPlainObject);
  const calls = callsSnap.docs.map(toPlainObject);
  const issues = issuesSnap.docs.map(toPlainObject);

  return { events, votes, calls, issues };
}

/**
 * ホーム表示用の最新掲示板投稿を取得
 */
export async function getHomeBoardsServer(limit = 10): Promise<Board[]> {
  const snap = await adminDb.collection("boards").orderBy("createdAt", "desc").limit(limit).get();
  return snap.docs.map(doc => {
    const data = doc.data();
    return {
      id: doc.id,
      ...data,
      createdAt: data.createdAt?.toMillis?.() || data.createdAt || 0,
      updatedAt: data.updatedAt?.toMillis?.() || data.updatedAt || 0,
    } as Board;
  });
}

/**
 * ホーム表示用の最新録音・録画を取得
 */
export async function getHomeRecordingsServer(limit = 5): Promise<Recording[]> {
  return getRecordingsServer(limit);
}
