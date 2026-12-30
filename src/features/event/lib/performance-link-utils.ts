import {
  Assign,
  Event,
  Instrument,
  Score,
  SoloAssignment,
  User,
} from "@/src/lib/firestore/types";
import {
  buildSoloAssignmentsMap,
  buildSoloPartsSet,
  getEffectiveSoloSections,
  normalizeSoloCount,
} from "@/src/features/assign/lib/solo-utils";

export interface PerformanceEventCandidate {
  id: string;
  title: string;
  date: string;
  allowAssign: boolean;
  songCount: number;
}

export interface PerformanceAssignPartCell {
  partName: string;
  assigneeName: string;
  userId?: string;
  isSolo: boolean;
  isFeature: boolean;
  isMe: boolean;
}

export interface PerformanceAssignSongRow {
  songId: string;
  songTitle: string;
  songAbbreviation: string;
  score?: Score;
  parts: PerformanceAssignPartCell[];
  unassignedNames: string;
  isSoloPending: boolean;
  requiredSoloCount: number;
  assignedSoloCount: number;
}

export interface PerformanceAssignGroupView {
  title: string;
  songs: PerformanceAssignSongRow[];
}

/**
 * 譜割り登録を受け付けないイベントに紐づける本番候補イベントを抽出・ソートする
 * - allowAssign === true のみ対象（自分自身は除外）
 * - 開催予定 (date >= todayStr) を日付昇順 → 過去 (date < todayStr) を日付降順 → 日付未設定 の順
 */
export function sortPerformanceEventCandidates(
  events: Pick<Event, "id" | "title" | "date" | "allowAssign" | "setlist">[],
  todayStr: string,
  excludeEventId?: string
): PerformanceEventCandidate[] {
  const candidates: PerformanceEventCandidate[] = events
    .filter(e => Boolean(e.allowAssign) && e.id !== excludeEventId)
    .map(e => ({
      id: e.id,
      title: e.title || "無題のイベント",
      date: e.date || "",
      allowAssign: Boolean(e.allowAssign),
      songCount: Array.from(
        new Set((e.setlist || []).flatMap(g => g.songIds || []).filter(Boolean))
      ).length,
    }));

  return candidates.sort((a, b) => {
    const aHasDate = Boolean(a.date);
    const bHasDate = Boolean(b.date);
    if (aHasDate !== bHasDate) return aHasDate ? -1 : 1;
    if (!aHasDate && !bHasDate) return a.title.localeCompare(b.title, "ja");

    const aUpcoming = a.date >= todayStr;
    const bUpcoming = b.date >= todayStr;
    if (aUpcoming !== bUpcoming) return aUpcoming ? -1 : 1;

    if (aUpcoming) {
      // 開催予定は近い本番を上に（昇順）
      const dateCmp = a.date.localeCompare(b.date);
      return dateCmp !== 0 ? dateCmp : a.title.localeCompare(b.title, "ja");
    }
    // 過去は新しい本番を上に（降順）
    const dateCmp = b.date.localeCompare(a.date);
    return dateCmp !== 0 ? dateCmp : a.title.localeCompare(b.title, "ja");
  });
}

/**
 * 保存用の targetPerformanceEventIds を正規化する
 * - allowAssign === true のイベントは本番自身のため空配列にする
 * - 重複・空文字・自分自身のIDを除去する
 */
export function normalizeTargetPerformanceEventIds(
  ids: readonly string[] | undefined,
  allowAssign: boolean,
  selfEventId?: string
): string[] {
  if (allowAssign || !Array.isArray(ids)) return [];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const rawId of ids) {
    const id = typeof rawId === "string" ? rawId.trim() : "";
    if (!id || id === selfEventId || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

/**
 * 本番イベント確認モーダル用のセットリスト×譜割り（誰が何吹くか）行データを構築する
 */
export function buildPerformanceAssignGroups(params: {
  event: Event;
  assigns: Assign[];
  eventSolos: SoloAssignment[];
  scoresMap: Record<string, Score>;
  usersMap: Record<string, User>;
  instrumentsMap?: Record<string, Instrument>;
  activeSectionId: string;
  currentUserId?: string;
}): PerformanceAssignGroupView[] {
  const {
    event,
    assigns,
    eventSolos,
    scoresMap,
    usersMap,
    instrumentsMap,
    activeSectionId,
    currentUserId,
  } = params;

  const setlist = event.setlist || [];
  if (setlist.length === 0) return [];

  const partConfigs = (activeSectionId && event.instrumentConfig?.[activeSectionId]) || [];

  const effectiveSoloSections = getEffectiveSoloSections(event, instrumentsMap);
  const soloRequiredCountMap = new Map<string, number>();
  effectiveSoloSections.forEach(s => {
    const key = `${s.songId}__${s.sectionId}`;
    soloRequiredCountMap.set(key, (soloRequiredCountMap.get(key) || 0) + normalizeSoloCount(s.count));
  });

  const soloAssignmentsMap = buildSoloAssignmentsMap(eventSolos, event, instrumentsMap);
  const solosSet = buildSoloPartsSet(event, soloAssignmentsMap, instrumentsMap);
  const featuresSet = new Set((event.features || []).map(f => `${f.songId}__${f.partName}`));

  const sectionUsers = activeSectionId
    ? Object.values(usersMap).filter(u => u.sectionId === activeSectionId)
    : [];

  const currentUser = currentUserId ? usersMap[currentUserId] : undefined;
  const currentUserNames = new Set(
    [currentUser?.abbreviation, currentUser?.displayName]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map(v => v.trim())
  );

  return setlist
    .map((group, idx) => {
      const songs: PerformanceAssignSongRow[] = (group.songIds || [])
        .filter(Boolean)
        .map(songId => {
          const score = scoresMap[songId];
          const songAssigns = assigns.filter(a => a.songId === songId);
          const assignedUserIds = new Set(
            songAssigns.map(a => a.userId).filter((uid): uid is string => Boolean(uid))
          );

          const unassignedNames = sectionUsers
            .filter(u => !assignedUserIds.has(u.id))
            .map(u => u.abbreviation || u.displayName || "？")
            .sort((a, b) => a.localeCompare(b, "ja"))
            .join("、");

          const requiredSoloCount = activeSectionId
            ? soloRequiredCountMap.get(`${songId}__${activeSectionId}`) || 0
            : 0;
          const assignedSoloCount = activeSectionId
            ? (soloAssignmentsMap[`${songId}__${activeSectionId}`] || []).length
            : 0;
          const isSoloPending = requiredSoloCount > 0 && assignedSoloCount < requiredSoloCount;

          const parts: PerformanceAssignPartCell[] = partConfigs.map(p => {
            const matched = songAssigns.find(a => a.partName === p.partName);
            const assigneeName = matched?.assignValue?.trim() || "ー";
            const isMe = Boolean(
              (currentUserId && matched?.userId && matched.userId === currentUserId) ||
                (assigneeName !== "ー" && currentUserNames.has(assigneeName))
            );
            return {
              partName: p.partName,
              assigneeName,
              userId: matched?.userId,
              isSolo: solosSet.has(`${songId}__${p.partName}`),
              isFeature: featuresSet.has(`${songId}__${p.partName}`),
              isMe,
            };
          });

          return {
            songId,
            songTitle: score?.title || "曲名不明",
            songAbbreviation: score?.abbreviation || score?.title || "曲名不明",
            score,
            parts,
            unassignedNames: unassignedNames || "ー",
            isSoloPending,
            requiredSoloCount,
            assignedSoloCount,
          };
        });

      return {
        title: group.title?.trim() || (setlist.length > 1 ? `Set ${idx + 1}` : ""),
        songs,
      };
    })
    .filter(g => g.songs.length > 0);
}
