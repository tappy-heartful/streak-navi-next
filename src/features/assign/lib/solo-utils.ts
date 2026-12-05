import {
  Event,
  EventSoloSection,
  Instrument,
  InstrumentPart,
  Score,
  Section,
  SoloAssignment,
} from "@/src/lib/firestore/types";

export interface UnassignedSoloItem {
  songId: string;
  songName: string;
  sectionId: string;
  sectionName: string;
  requiredCount: number;
  assignedCount: number;
}

/**
 * EventSoloSection のソロ枠数を正規化（未指定・不正値は 1）
 */
export function normalizeSoloCount(count?: number): number {
  if (typeof count === "number" && Number.isFinite(count) && count >= 1) {
    return Math.floor(count);
  }
  return 1;
}

/**
 * 楽器構成または楽器マスタから、partName が属する sectionId を特定する
 */
export function resolvePartSectionId(
  partName: string,
  instrumentConfig?: Record<string, InstrumentPart[]>,
  instrumentsMap?: Record<string, Instrument>
): string {
  const normalized = partName.trim().toLowerCase();
  if (!normalized) return "";

  if (instrumentConfig) {
    for (const [sectionId, parts] of Object.entries(instrumentConfig)) {
      const matched = (parts || []).find(
        (p) => (p.partName || "").trim().toLowerCase() === normalized
      );
      if (matched) {
        return sectionId;
      }
    }
  }

  // フォールバック: instrumentsMap の名前から推測
  if (instrumentsMap) {
    for (const inst of Object.values(instrumentsMap)) {
      if (
        inst.sectionId &&
        (inst.name.toLowerCase() === normalized || inst.id.toLowerCase() === normalized)
      ) {
        return inst.sectionId;
      }
    }
  }

  return "";
}

/**
 * 譜面マスタの solos（パート名ベース）から、イベント用のセクション単位ソロ（count付き）を抽出する
 */
export function extractSoloSectionsFromScores(
  scores: Score[],
  fallbackInstrumentConfig?: Record<string, InstrumentPart[]>,
  instrumentsMap?: Record<string, Instrument>
): EventSoloSection[] {
  const result: EventSoloSection[] = [];
  const indexMap = new Map<string, number>();

  scores.forEach((score) => {
    // 同一譜面内で同じ partName の重複を除いたうえでセクションごとにカウント
    const seenParts = new Set<string>();
    (score.solos || []).forEach((s) => {
      const partName = (s.partName || "").trim();
      const partKey = partName.toLowerCase();
      if (partKey) {
        if (seenParts.has(partKey)) return;
        seenParts.add(partKey);
      }

      let sectionId = "";
      if (s.instrumentId && instrumentsMap?.[s.instrumentId]?.sectionId) {
        sectionId = instrumentsMap[s.instrumentId].sectionId!;
      }
      if (!sectionId && partName) {
        sectionId =
          resolvePartSectionId(partName, score.instrumentConfig, instrumentsMap) ||
          resolvePartSectionId(partName, fallbackInstrumentConfig, instrumentsMap);
      }

      if (sectionId) {
        const key = `${score.id}__${sectionId}`;
        const existingIdx = indexMap.get(key);
        if (existingIdx !== undefined) {
          result[existingIdx] = {
            ...result[existingIdx],
            count: normalizeSoloCount(result[existingIdx].count) + 1,
          };
        } else {
          indexMap.set(key, result.length);
          result.push({ songId: score.id, sectionId, count: 1 });
        }
      }
    });
  });

  return result;
}

/**
 * イベントにおける有効なソロセクション一覧（count付き）を取得する
 * - soloSections が存在する場合（空配列含む）はそれを正とし、同一(songId, sectionId)があれば合算する
 * - 未移行の過去イベント（soloSections 未定義かつ旧 solos あり）は instrumentConfig から件数付きで自動導出する
 */
export function getEffectiveSoloSections(
  event: Pick<Event, "soloSections" | "solos" | "instrumentConfig">,
  instrumentsMap?: Record<string, Instrument>
): EventSoloSection[] {
  if (Array.isArray(event.soloSections)) {
    const merged: EventSoloSection[] = [];
    const indexMap = new Map<string, number>();

    event.soloSections.forEach((s) => {
      if (!s.songId || !s.sectionId) return;
      const key = `${s.songId}__${s.sectionId}`;
      const count = normalizeSoloCount(s.count);
      const existingIdx = indexMap.get(key);
      if (existingIdx !== undefined) {
        merged[existingIdx] = {
          ...merged[existingIdx],
          count: normalizeSoloCount(merged[existingIdx].count) + count,
        };
      } else {
        indexMap.set(key, merged.length);
        merged.push({ songId: s.songId, sectionId: s.sectionId, count });
      }
    });
    return merged;
  }

  // 旧 solos からのフォールバック（同一セクションに複数ソロがあれば count に反映）
  const result: EventSoloSection[] = [];
  const indexMap = new Map<string, number>();
  const seenParts = new Set<string>();

  (event.solos || []).forEach((s) => {
    if (!s.songId || !s.partName) return;
    const partKey = `${s.songId}__${s.partName.trim().toLowerCase()}`;
    if (seenParts.has(partKey)) return;
    seenParts.add(partKey);

    const sectionId = resolvePartSectionId(s.partName, event.instrumentConfig, instrumentsMap);
    if (!sectionId) return;

    const key = `${s.songId}__${sectionId}`;
    const existingIdx = indexMap.get(key);
    if (existingIdx !== undefined) {
      result[existingIdx] = {
        ...result[existingIdx],
        count: normalizeSoloCount(result[existingIdx].count) + 1,
      };
    } else {
      indexMap.set(key, result.length);
      result.push({ songId: s.songId, sectionId, count: 1 });
    }
  });
  return result;
}

/**
 * SoloAssignment 配列を `${songId}__${sectionId}` -> partNames[] のマップに変換する
 */
export function buildSoloAssignmentsMap(
  soloAssignments: SoloAssignment[],
  legacyEvent?: Pick<Event, "soloSections" | "solos" | "instrumentConfig">,
  instrumentsMap?: Record<string, Instrument>
): Record<string, string[]> {
  const map: Record<string, string[]> = {};

  soloAssignments.forEach((sa) => {
    if (!sa.songId || !sa.sectionId) return;
    const key = `${sa.songId}__${sa.sectionId}`;
    const cleaned = Array.from(
      new Set((sa.partNames || []).map((p) => p.trim()).filter(Boolean))
    );
    if (cleaned.length > 0) {
      map[key] = cleaned;
    }
  });

  // eventSolos が空で、かつ旧イベントデータ（soloSections未設定 & 旧solosあり）の場合のみフォールバック
  if (
    soloAssignments.length === 0 &&
    legacyEvent &&
    legacyEvent.soloSections === undefined &&
    legacyEvent.solos &&
    legacyEvent.solos.length > 0
  ) {
    legacyEvent.solos.forEach((s) => {
      if (!s.songId || !s.partName) return;
      const sectionId = resolvePartSectionId(
        s.partName,
        legacyEvent.instrumentConfig,
        instrumentsMap
      );
      if (!sectionId) return;
      const key = `${s.songId}__${sectionId}`;
      if (!map[key]) map[key] = [];
      if (!map[key].includes(s.partName.trim())) {
        map[key].push(s.partName.trim());
      }
    });
  }

  return map;
}

/**
 * 譜割り表示・集計用の Set(`${songId}__${partName}`) を構築する
 * イベント側でソロ対象とされている (songId, sectionId) に対してのみ有効にする
 */
export function buildSoloPartsSet(
  event: Pick<Event, "soloSections" | "solos" | "instrumentConfig">,
  soloAssignmentsMap: Record<string, string[]>,
  instrumentsMap?: Record<string, Instrument>
): Set<string> {
  const result = new Set<string>();
  const effectiveSections = getEffectiveSoloSections(event, instrumentsMap);

  effectiveSections.forEach(({ songId, sectionId }) => {
    const parts = soloAssignmentsMap[`${songId}__${sectionId}`] || [];
    parts.forEach((partName) => {
      if (partName) {
        result.add(`${songId}__${partName}`);
      }
    });
  });

  // 念のため、instrumentConfig に一致せず sectionId を解決できなかった旧 solos がある場合の保険
  if (event.soloSections === undefined && Object.keys(soloAssignmentsMap).length === 0) {
    (event.solos || []).forEach((s) => {
      if (s.songId && s.partName) {
        result.add(`${s.songId}__${s.partName.trim()}`);
      }
    });
  }

  return result;
}

/**
 * 譜割り保存時に、編集対象セクションのうち割り当てソロ数に対して未設定の曲を検出する
 */
export function findUnassignedSoloSongs(params: {
  event: Pick<Event, "setlist" | "soloSections" | "solos" | "instrumentConfig">;
  soloAssignmentsMap: Record<string, string[]>;
  editableSectionIds: string[];
  scoresMap: Record<string, Pick<Score, "title" | "abbreviation">>;
  sectionsMap: Record<string, Pick<Section, "name">>;
  instrumentsMap?: Record<string, Instrument>;
}): UnassignedSoloItem[] {
  const {
    event,
    soloAssignmentsMap,
    editableSectionIds,
    scoresMap,
    sectionsMap,
    instrumentsMap,
  } = params;

  if (editableSectionIds.length === 0) return [];
  const editableSet = new Set(editableSectionIds);
  const effectiveSections = getEffectiveSoloSections(event, instrumentsMap);
  if (effectiveSections.length === 0) return [];

  // セットリスト順で曲IDを並べる（重複除去）
  const orderedSongIds: string[] = [];
  const seenSongs = new Set<string>();
  (event.setlist || []).forEach((g) => {
    (g.songIds || []).forEach((id) => {
      if (id && !seenSongs.has(id)) {
        seenSongs.add(id);
        orderedSongIds.push(id);
      }
    });
  });

  const missing: UnassignedSoloItem[] = [];

  orderedSongIds.forEach((songId) => {
    const targetSections = effectiveSections.filter(
      (s) => s.songId === songId && editableSet.has(s.sectionId)
    );

    targetSections.forEach(({ sectionId, count }) => {
      const requiredCount = normalizeSoloCount(count);
      const assignedParts = (soloAssignmentsMap[`${songId}__${sectionId}`] || []).filter(Boolean);
      const validSectionPartNames = new Set(
        (event.instrumentConfig?.[sectionId] || []).map((p) => p.partName)
      );
      const validAssigned = assignedParts.filter(
        (p) => validSectionPartNames.size === 0 || validSectionPartNames.has(p)
      );

      if (validAssigned.length < requiredCount) {
        const score = scoresMap[songId];
        missing.push({
          songId,
          songName: score?.abbreviation || score?.title || "曲名不明",
          sectionId,
          sectionName: sectionsMap[sectionId]?.name || sectionId,
          requiredCount,
          assignedCount: validAssigned.length,
        });
      }
    });
  });

  return missing;
}

/**
 * ソロ未設定時の確認ダイアログ用メッセージを生成する
 */
export function buildUnassignedSoloConfirmMessage(missing: UnassignedSoloItem[]): string {
  const lines = missing.map((item) => {
    if (item.requiredCount > 1) {
      return `・${item.songName}（${item.sectionName}：${item.assignedCount}/${item.requiredCount}枠 設定済）`;
    }
    return `・${item.songName}（${item.sectionName}）`;
  });
  return (
    `ソロ（何番が担当するか）が未設定の曲があります。\n\n` +
    `${lines.join("\n")}\n\n` +
    `このまま譜割りを更新しますか？`
  );
}
