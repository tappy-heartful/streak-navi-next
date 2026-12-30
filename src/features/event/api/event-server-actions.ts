import "server-only";
import admin from "firebase-admin";
import { adminDb } from "@/src/lib/firebase-admin";
import { unstable_cache } from "next/cache";
import { toPlainObject } from "@/src/lib/firestore/utils";
import {
  getSectionsServer,
  getInstrumentsServer,
  getPrefecturesServer,
} from "@/src/features/users/api/user-server-actions";
import {
  Assign,
  Event,
  EventAttendanceAnswer,
  EventAdjustAnswer,
  AttendanceStatus,
  EventAdjustStatus,
  Recording,
  Score,
  Section,
  Instrument,
  User,
  Prefecture,
  SoloAssignment,
} from "@/src/lib/firestore/types";
import { getRecordingsServer } from "@/src/features/recording/api/recording-server-actions";
import { getAssignsByEvent, getEventSolos } from "@/src/features/assign/api/assign-server-actions";
import { format } from "@/src/lib/functions";
import {
  PerformanceEventCandidate,
  sortPerformanceEventCandidates,
} from "@/src/features/event/lib/performance-link-utils";

function toEventDoc(doc: FirebaseFirestore.DocumentSnapshot): Event {
  const d = doc.data()!;
  return {
    id: doc.id,
    title: d.title || "",
    attendanceType: d.attendanceType || "attendance",
    date: d.date || "",
    candidateDates: d.candidateDates || [],
    acceptStartDate: d.acceptStartDate || "",
    acceptEndDate: d.acceptEndDate || "",
    placeName: d.placeName || "",
    prefectureId: d.prefectureId || "",
    municipalityId: d.municipalityId || "",
    website: d.website || "",
    access: d.access || "",
    googleMap: d.googleMap || "",
    youtubeUrl: d.youtubeUrl || "",
    youtubeTimestamps: (d.youtubeTimestamps || []).map((t: any) => ({
      time: t.time || "",
      comment: t.comment || "",
    })),
    rentTimeRanges: (d.rentTimeRanges || []).map((t: any) => ({
      startTime: t.startTime || "",
      endTime: t.endTime || "",
    })),
    schedule: d.schedule || "",
    dress: d.dress || "",
    bring: d.bring || "",
    rent: d.rent || "",
    other: d.other || "",
    allowAssign: d.allowAssign ?? false,
    targetPerformanceEventIds: Array.isArray(d.targetPerformanceEventIds)
      ? d.targetPerformanceEventIds.filter((id: unknown): id is string => typeof id === "string" && id.trim().length > 0)
      : [],
    setlist: d.setlist || [],
    instrumentConfig: d.instrumentConfig || {},
    ...(Array.isArray(d.soloSections)
      ? {
          soloSections: d.soloSections.map((s: Record<string, unknown>) => ({
            songId: String(s.songId || ""),
            sectionId: String(s.sectionId || ""),
            count: typeof s.count === "number" && s.count >= 1 ? Math.floor(s.count) : 1,
          })),
        }
      : {}),
    solos: (d.solos || []).map((s: any) => ({
      songId: s.songId || "",
      partName: s.partName || "",
    })),
    features: (d.features || []).map((f: any) => ({
      songId: f.songId || "",
      partName: f.partName || "",
    })),
    isVenueReserved: d.isVenueReserved ?? false,
    createdBy: d.createdBy || "",
    createdAt: d.createdAt?.toMillis?.() ?? 0,
    updatedAt: d.updatedAt?.toMillis?.() ?? 0,
  };
}

export async function fetchEvents(): Promise<Event[]> {
  const snap = await adminDb.collection("events").orderBy("date", "asc").get();
  return snap.docs.map(toEventDoc);
}

export async function fetchEvent(id: string): Promise<Event | null> {
  const doc = await adminDb.collection("events").doc(id).get();
  if (!doc.exists) return null;
  return toEventDoc(doc);
}

export type LinkedPerformanceEventData = {
  event: Event;
  assigns: Assign[];
  eventSolos: SoloAssignment[];
};

export type EventConfirmData = {
  event: Event;
  answers: (EventAttendanceAnswer | EventAdjustAnswer)[];
  attendanceAnswers: EventAttendanceAnswer[];
  adjustAnswers: EventAdjustAnswer[];
  usersMap: Record<string, User>;
  sectionsMap: Record<string, string>; // sectionId → name
  instrumentsMap: Record<string, Instrument>;
  scoresMap: Record<string, Score>;
  attendanceStatuses: AttendanceStatus[];
  adjustStatuses: EventAdjustStatus[];
  recordings: Recording[];
  allRecordings: Recording[];
  eventSolos: SoloAssignment[];
  linkedPerformanceEvents: LinkedPerformanceEventData[];
  allUserUids: string[];
  prefectureName?: string;
  municipalityName?: string;
};

export async function fetchEventConfirmData(eventId: string): Promise<EventConfirmData | null> {
  const eventDoc = await adminDb.collection("events").doc(eventId).get();
  if (!eventDoc.exists) return null;
  const event = toEventDoc(eventDoc);

  const isSchedule = event.attendanceType === "schedule";

  // 譜割りを受け付けないイベントに紐づいた本番イベント一覧（設定順を維持）を取得
  const linkedTargetIds = !event.allowAssign
    ? Array.from(new Set((event.targetPerformanceEventIds || []).filter(id => id && id !== eventId)))
    : [];

  const linkedPerformanceEvents: LinkedPerformanceEventData[] =
    linkedTargetIds.length > 0
      ? (
          await Promise.all(
            linkedTargetIds.map(async perfId => {
              const perfDoc = await adminDb.collection("events").doc(perfId).get();
              if (!perfDoc.exists) return null;
              const perfEvent = toEventDoc(perfDoc);
              const [perfAssigns, perfSolos] = await Promise.all([
                getAssignsByEvent(perfId),
                getEventSolos(perfId),
              ]);
              return {
                event: perfEvent,
                assigns: perfAssigns,
                eventSolos: perfSolos,
              };
            })
          )
        ).filter((item): item is LinkedPerformanceEventData => item !== null)
      : [];

  // セットリスト、ソロ、フィーチャー（本番紐づけイベント分も含む）に含まれる曲IDのみを抽出（全譜面取得を防止）
  const allRelatedEvents = [event, ...linkedPerformanceEvents.map(item => item.event)];
  const targetScoreIds = Array.from(
    new Set(
      allRelatedEvents.flatMap(ev => [
        ...(ev.setlist || []).flatMap((item: { songIds?: string[] }) => item.songIds || []),
        ...(ev.soloSections || []).map(s => s.songId),
        ...(ev.solos || []).map(s => s.songId),
        ...(ev.features || []).map(f => f.songId),
      ])
    )
  ).filter(Boolean) as string[];

  const fetchScoresPromise = async (): Promise<FirebaseFirestore.DocumentSnapshot[]> => {
    if (targetScoreIds.length === 0) return [];
    if (targetScoreIds.length <= 30) {
      const snap = await adminDb
        .collection("scores")
        .where(admin.firestore.FieldPath.documentId(), "in", targetScoreIds)
        .get();
      return snap.docs;
    }
    const docs: FirebaseFirestore.DocumentSnapshot[] = [];
    for (let i = 0; i < targetScoreIds.length; i += 30) {
      const chunk = targetScoreIds.slice(i, i + 30);
      const snap = await adminDb
        .collection("scores")
        .where(admin.firestore.FieldPath.documentId(), "in", chunk)
        .get();
      docs.push(...snap.docs);
    }
    return docs;
  };

  const [
    attendanceAnswersSnap,
    adjustAnswersSnap,
    usersSnap,
    sectionsList,
    instrumentsList,
    scoresDocs,
    attendanceStatuses,
    adjustStatuses,
    allRecordings,
    eventSolos,
  ] = await Promise.all([
    adminDb.collection("eventAttendanceAnswers").where("eventId", "==", eventId).get(),
    adminDb.collection("eventAdjustAnswers").where("eventId", "==", eventId).get(),
    adminDb.collection("users").get(),
    getSectionsServer(),
    getInstrumentsServer(),
    fetchScoresPromise(),
    getAttendanceStatusesServer(),
    getEventAdjustStatusesServer(),
    getRecordingsServer(),
    getEventSolos(eventId),
  ]);

  const attendanceAnswers = attendanceAnswersSnap.docs
    .filter(d => d.id.startsWith(eventId + "_"))
    .map(d => {
      const data = d.data();
      return {
        id: d.id,
        eventId: data.eventId || eventId,
        uid: data.uid || d.id.replace(eventId + "_", ""),
        status: data.status || "",
        comment: data.comment || "",
        updatedAt: data.updatedAt?.toMillis?.() ?? 0,
      } as EventAttendanceAnswer;
    });

  const adjustAnswers = adjustAnswersSnap.docs
    .filter(d => d.id.startsWith(eventId + "_"))
    .map(d => {
      const data = d.data();
      return {
        id: d.id,
        eventId: data.eventId || eventId,
        uid: data.uid || d.id.replace(eventId + "_", ""),
        answers: data.answers || {},
        comment: data.comment || "",
        updatedAt: data.updatedAt?.toMillis?.() ?? 0,
      } as EventAdjustAnswer;
    });

  const answers = isSchedule ? adjustAnswers : attendanceAnswers;

  const usersMap: Record<string, User> = {};
  const allUserUids: string[] = [];
  usersSnap.docs.forEach(d => {
    const data = d.data();
    usersMap[d.id] = {
      id: d.id,
      displayName: data.displayName || "",
      abbreviation: data.abbreviation || "",
      pictureUrl: data.pictureUrl || "",
      sectionId: data.sectionId || "",
    };
    allUserUids.push(d.id);
  });

  const sectionsMap: Record<string, string> = {};
  sectionsList
    .slice()
    .sort((a, b) => Number(a.id) - Number(b.id))
    .forEach(s => {
      sectionsMap[s.id] = s.name || "";
    });

  const instrumentsMap: Record<string, Instrument> = {};
  instrumentsList.forEach(inst => {
    instrumentsMap[inst.id] = inst;
  });

  const scoresMap: Record<string, Score> = {};
  scoresDocs.forEach(d => {
    const sd = d.data();
    if (!sd) return;
    scoresMap[d.id] = {
      id: d.id,
      title: sd.title || "",
      abbreviation: sd.abbreviation || "",
      scoreUrl: sd.scoreUrl || "",
      files: sd.files || [],
      referenceTrack: sd.referenceTrack || "",
      youtubeId: sd.youtubeId || "",
    } as Score;
  });

  const recordings: Recording[] = allRecordings.filter(r => r.eventId === eventId);

  let prefectureName = "";
  let municipalityName = "";

  if (event.prefectureId) {
    const prefDoc = await adminDb.collection("prefectures").doc(event.prefectureId).get();
    if (prefDoc.exists) {
      prefectureName = prefDoc.data()?.name || "";
    }
  }

  if (event.municipalityId) {
    const munDoc = await adminDb.collection("municipalities").doc(event.municipalityId).get();
    if (munDoc.exists) {
      municipalityName = munDoc.data()?.name || "";
    }
  }

  return {
    event,
    answers,
    attendanceAnswers,
    adjustAnswers,
    usersMap,
    sectionsMap,
    instrumentsMap,
    scoresMap,
    attendanceStatuses,
    adjustStatuses,
    recordings,
    allRecordings,
    eventSolos,
    linkedPerformanceEvents,
    allUserUids,
    prefectureName,
    municipalityName,
  };
}

/**
 * 全出欠ステータス情報を取得（24時間キャッシュ）
 */
export const getAttendanceStatusesServer = unstable_cache(
  async (): Promise<AttendanceStatus[]> => {
    const snap = await adminDb.collection("attendanceStatuses").get();
    return snap.docs.map(d => ({
      id: d.id,
      name: d.data().name || "",
    }));
  },
  ["master-attendance-statuses"],
  { revalidate: 86400, tags: ["master-attendance-statuses"] }
);

/**
 * 全日程調整ステータス情報を取得（24時間キャッシュ）
 */
export const getEventAdjustStatusesServer = unstable_cache(
  async (): Promise<EventAdjustStatus[]> => {
    const snap = await adminDb.collection("eventAdjustStatus").get();
    return snap.docs
      .map(d => ({ id: d.id, name: d.data().name || "" }))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
  },
  ["master-event-adjust-statuses"],
  { revalidate: 86400, tags: ["master-event-adjust-statuses"] }
);

export type EventEditData = {
  scores: Score[];
  sections: Section[];
  instruments: Instrument[];
  prefectures: Prefecture[];
  performanceEvents: PerformanceEventCandidate[];
};

export async function fetchEventEditData(): Promise<EventEditData> {
  const [scoresSnap, sections, instruments, prefectures, perfEventsSnap] = await Promise.all([
    adminDb.collection("scores").orderBy("title", "asc").get(),
    getSectionsServer(),
    getInstrumentsServer(),
    getPrefecturesServer(),
    adminDb.collection("events").where("allowAssign", "==", true).get(),
  ]);

  const scores: Score[] = scoresSnap.docs.map(d => {
    const data = toPlainObject(d);
    return {
      ...data,
      id: d.id,
      title: data.title || "",
      referenceTrack: data.referenceTrack || "",
      scoreUrl: data.scoreUrl || "",
      files: data.files || [],
      instrumentConfig: data.instrumentConfig || {},
      solos: data.solos || [],
      features: data.features || [],
    };
  }) as Score[];

  const todayStr = format(new Date(), "yyyy.MM.dd");
  const performanceEvents = sortPerformanceEventCandidates(
    perfEventsSnap.docs.map(toEventDoc),
    todayStr
  );

  return { scores, sections, instruments, prefectures, performanceEvents };
}

export async function fetchAttendanceAnswerPageData(eventId: string): Promise<{
  event: Event;
  attendanceStatuses: AttendanceStatus[];
} | null> {
  const [eventDoc, attendanceStatuses] = await Promise.all([
    adminDb.collection("events").doc(eventId).get(),
    getAttendanceStatusesServer(),
  ]);
  if (!eventDoc.exists) return null;
  const event = toEventDoc(eventDoc);
  return { event, attendanceStatuses };
}

export async function fetchAdjustAnswerPageData(eventId: string): Promise<{
  event: Event;
  adjustStatuses: EventAdjustStatus[];
} | null> {
  const [eventDoc, adjustStatuses] = await Promise.all([
    adminDb.collection("events").doc(eventId).get(),
    getEventAdjustStatusesServer(),
  ]);
  if (!eventDoc.exists) return null;
  const event = toEventDoc(eventDoc);
  return { event, adjustStatuses };
}
