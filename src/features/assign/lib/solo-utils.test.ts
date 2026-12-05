import { describe, it, expect } from "vitest";
import {
  resolvePartSectionId,
  extractSoloSectionsFromScores,
  getEffectiveSoloSections,
  buildSoloAssignmentsMap,
  buildSoloPartsSet,
  findUnassignedSoloSongs,
  buildUnassignedSoloConfirmMessage,
} from "./solo-utils";
import { Event, Instrument, Score, Section, SoloAssignment } from "@/src/lib/firestore/types";

const sampleInstrumentConfig = {
  "1": [
    { partName: "As1", instrumentId: "as" },
    { partName: "Ts1", instrumentId: "ts" },
  ],
  "3": [
    { partName: "Tp1", instrumentId: "tp" },
    { partName: "Tp2", instrumentId: "tp" },
  ],
  "4": [
    { partName: "Pf", instrumentId: "pf" },
    { partName: "Ba", instrumentId: "ba" },
    { partName: "Gt", instrumentId: "gt" },
  ],
};

const sampleInstrumentsMap: Record<string, Instrument> = {
  as: { id: "as", name: "Alto Sax", sectionId: "1" },
  ts: { id: "ts", name: "Tenor Sax", sectionId: "1" },
  tp: { id: "tp", name: "Trumpet", sectionId: "3" },
  pf: { id: "pf", name: "Piano", sectionId: "4" },
  ba: { id: "ba", name: "Bass", sectionId: "4" },
  gt: { id: "gt", name: "Guitar", sectionId: "4" },
};

const sampleSectionsMap: Record<string, Section> = {
  "1": { id: "1", name: "🎷サックス" },
  "3": { id: "3", name: "🎺トランペット" },
  "4": { id: "4", name: "🎹リズム" },
};

const sampleScoresMap: Record<string, Score> = {
  song1: { id: "song1", title: "Take The A Train", abbreviation: "A Train" },
  song2: { id: "song2", title: "Sing Sing Sing", abbreviation: "Sing" },
  song3: { id: "song3", title: "In The Mood" },
};

describe("solo-utils", () => {
  describe("resolvePartSectionId", () => {
    it("instrumentConfigからpartNameに対応するsectionIdを解決できる", () => {
      expect(resolvePartSectionId("Ts1", sampleInstrumentConfig)).toBe("1");
      expect(resolvePartSectionId("tp2", sampleInstrumentConfig)).toBe("3");
      expect(resolvePartSectionId("Gt", sampleInstrumentConfig)).toBe("4");
      expect(resolvePartSectionId("Unknown", sampleInstrumentConfig)).toBe("");
    });
  });

  describe("extractSoloSectionsFromScores", () => {
    it("譜面マスタのsolosから重複なくセクション単位のソロを抽出できる", () => {
      const scores: Score[] = [
        {
          id: "song1",
          title: "Song 1",
          instrumentConfig: sampleInstrumentConfig,
          solos: [
            { partName: "Pf", instrumentId: "pf" },
            { partName: "Ba", instrumentId: "ba" },
            { partName: "Ts1", instrumentId: "ts" },
          ],
        },
      ];

      const extracted = extractSoloSectionsFromScores(
        scores,
        sampleInstrumentConfig,
        sampleInstrumentsMap
      );
      expect(extracted).toEqual([
        { songId: "song1", sectionId: "4", count: 2 },
        { songId: "song1", sectionId: "1", count: 1 },
      ]);
    });
  });

  describe("getEffectiveSoloSections", () => {
    it("soloSectionsが定義されている場合はそれを優先して返す", () => {
      const event: Pick<Event, "soloSections" | "solos" | "instrumentConfig"> = {
        instrumentConfig: sampleInstrumentConfig,
        soloSections: [{ songId: "song1", sectionId: "1" }],
        solos: [{ songId: "song2", partName: "Tp2" }],
      };
      expect(getEffectiveSoloSections(event)).toEqual([{ songId: "song1", sectionId: "1", count: 1 }]);
    });

    it("soloSectionsが未定義の過去イベントでは旧solosから同一セクション複数ソロ枠数も含めて自動導出する", () => {
      const event: Pick<Event, "soloSections" | "solos" | "instrumentConfig"> = {
        instrumentConfig: sampleInstrumentConfig,
        solos: [
          { songId: "song1", partName: "Pf" },
          { songId: "song1", partName: "Gt" },
          { songId: "song2", partName: "Tp2" },
        ],
      };
      expect(getEffectiveSoloSections(event)).toEqual([
        { songId: "song1", sectionId: "4", count: 2 },
        { songId: "song2", sectionId: "3", count: 1 },
      ]);
    });
  });

  describe("buildSoloAssignmentsMap & buildSoloPartsSet", () => {
    it("eventSolosの割り当てを正しくMap/Setへ変換し、複数ソロ番手も保持できる", () => {
      const event: Pick<Event, "soloSections" | "solos" | "instrumentConfig"> = {
        instrumentConfig: sampleInstrumentConfig,
        soloSections: [
          { songId: "song1", sectionId: "4" },
          { songId: "song2", sectionId: "1" },
        ],
      };
      const assignments: SoloAssignment[] = [
        { id: "e_song1_4", eventId: "e", songId: "song1", sectionId: "4", partNames: ["Pf", "Gt"] },
        { id: "e_song2_1", eventId: "e", songId: "song2", sectionId: "1", partNames: ["Ts1"] },
        // イベント側で解除されたセクションは Set には含まれない
        { id: "e_song2_3", eventId: "e", songId: "song2", sectionId: "3", partNames: ["Tp2"] },
      ];

      const map = buildSoloAssignmentsMap(assignments, event);
      expect(map["song1__4"]).toEqual(["Pf", "Gt"]);
      expect(map["song2__1"]).toEqual(["Ts1"]);

      const partsSet = buildSoloPartsSet(event, map);
      expect(partsSet.has("song1__Pf")).toBe(true);
      expect(partsSet.has("song1__Gt")).toBe(true);
      expect(partsSet.has("song2__Ts1")).toBe(true);
      expect(partsSet.has("song2__Tp2")).toBe(false);
    });

    it("過去イベントの未移行データでも旧solosからフォールバック復元できる", () => {
      const legacyEvent: Pick<Event, "soloSections" | "solos" | "instrumentConfig"> = {
        instrumentConfig: sampleInstrumentConfig,
        solos: [{ songId: "song1", partName: "Ts1" }],
      };
      const map = buildSoloAssignmentsMap([], legacyEvent);
      expect(map["song1__1"]).toEqual(["Ts1"]);
      const partsSet = buildSoloPartsSet(legacyEvent, map);
      expect(partsSet.has("song1__Ts1")).toBe(true);
    });
  });

  describe("findUnassignedSoloSongs", () => {
    const baseEvent: Pick<Event, "setlist" | "soloSections" | "solos" | "instrumentConfig"> = {
      setlist: [{ title: "1st", songIds: ["song1", "song2", "song3"] }],
      instrumentConfig: sampleInstrumentConfig,
      soloSections: [
        { songId: "song1", sectionId: "1" },
        { songId: "song2", sectionId: "1" },
        { songId: "song2", sectionId: "3" },
      ],
    };

    it("編集対象セクションでソロ未設定の曲だけをセットリスト順に検出する", () => {
      const missing = findUnassignedSoloSongs({
        event: baseEvent,
        soloAssignmentsMap: { song1__1: ["Ts1"] },
        editableSectionIds: ["1"],
        scoresMap: sampleScoresMap,
        sectionsMap: sampleSectionsMap,
      });

      expect(missing).toEqual([
        {
          songId: "song2",
          songName: "Sing",
          sectionId: "1",
          sectionName: "🎷サックス",
          requiredCount: 1,
          assignedCount: 0,
        },
      ]);
    });

    it("1曲1パートに複数ソロ枠(count > 1)がある場合、必要数未満なら未設定として検出し進捗をメッセージに含める", () => {
      const multiSoloEvent: Pick<Event, "setlist" | "soloSections" | "solos" | "instrumentConfig"> = {
        setlist: [{ title: "1st", songIds: ["song1"] }],
        instrumentConfig: sampleInstrumentConfig,
        soloSections: [{ songId: "song1", sectionId: "4", count: 3 }],
      };

      const partialMissing = findUnassignedSoloSongs({
        event: multiSoloEvent,
        soloAssignmentsMap: { song1__4: ["Pf"] },
        editableSectionIds: ["4"],
        scoresMap: sampleScoresMap,
        sectionsMap: sampleSectionsMap,
      });

      expect(partialMissing).toEqual([
        {
          songId: "song1",
          songName: "A Train",
          sectionId: "4",
          sectionName: "🎹リズム",
          requiredCount: 3,
          assignedCount: 1,
        },
      ]);

      const msg = buildUnassignedSoloConfirmMessage(partialMissing);
      expect(msg).toContain("A Train（🎹リズム：1/3枠 設定済）");

      const fullAssigned = findUnassignedSoloSongs({
        event: multiSoloEvent,
        soloAssignmentsMap: { song1__4: ["Pf", "Ba", "Gt"] },
        editableSectionIds: ["4"],
        scoresMap: sampleScoresMap,
        sectionsMap: sampleSectionsMap,
      });
      expect(fullAssigned).toEqual([]);
    });

    it("編集対象セクションの全ソロ曲が設定済みなら空配列を返す", () => {
      const missing = findUnassignedSoloSongs({
        event: baseEvent,
        soloAssignmentsMap: {
          song1__1: ["Ts1"],
          song2__1: ["As1"],
        },
        editableSectionIds: ["1"],
        scoresMap: sampleScoresMap,
        sectionsMap: sampleSectionsMap,
      });

      expect(missing).toEqual([]);
    });

    it("確認ダイアログメッセージに曲名とセクション名が含まれる", () => {
      const msg = buildUnassignedSoloConfirmMessage([
        {
          songId: "song2",
          songName: "Sing",
          sectionId: "1",
          sectionName: "🎷サックス",
          requiredCount: 1,
          assignedCount: 0,
        },
      ]);
      expect(msg).toContain("Sing（🎷サックス）");
      expect(msg).toContain("このまま譜割りを更新しますか？");
    });
  });
});
