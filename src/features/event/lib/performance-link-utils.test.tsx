import { describe, it, expect } from "vitest";
import {
  buildPerformanceAssignGroups,
  normalizeTargetPerformanceEventIds,
  sortPerformanceEventCandidates,
} from "./performance-link-utils";
import { Assign, Event, Score, SoloAssignment, User } from "@/src/lib/firestore/types";

describe("performance-link-utils（本番イベント紐づけ・モーダル譜割り生成ロジック）", () => {
  describe("sortPerformanceEventCandidates", () => {
    it("allowAssign=true かつ自身以外のイベントのみを抽出し、開催予定(昇順)→過去(降順)→日付未定の順に並べる", () => {
      const events = [
        { id: "ev_past_old", title: "春ライブ", date: "2026.05.01", allowAssign: true, setlist: [{ title: "1st", songIds: ["s1"] }] },
        { id: "ev_practice", title: "通常練習", date: "2026.12.20", allowAssign: false, setlist: [] },
        { id: "ev_self", title: "自分自身", date: "2026.12.25", allowAssign: true, setlist: [] },
        { id: "ev_upcoming_far", title: "春フェス", date: "2027.03.10", allowAssign: true, setlist: [{ title: "1st", songIds: ["s1", "s2", "s1"] }] },
        { id: "ev_upcoming_near", title: "冬ライブ", date: "2027.01.15", allowAssign: true, setlist: [] },
        { id: "ev_past_recent", title: "秋ライブ", date: "2026.10.20", allowAssign: true, setlist: [] },
        { id: "ev_no_date", title: "企画中本番", date: "", allowAssign: true, setlist: [] },
      ];

      const result = sortPerformanceEventCandidates(events, "2026.12.31", "ev_self");

      expect(result.map(r => r.id)).toEqual([
        "ev_upcoming_near",
        "ev_upcoming_far",
        "ev_past_recent",
        "ev_past_old",
        "ev_no_date",
      ]);
      // 重複曲を除いた曲数が集計される
      expect(result.find(r => r.id === "ev_upcoming_far")?.songCount).toBe(2);
    });
  });

  describe("normalizeTargetPerformanceEventIds", () => {
    it("allowAssign=true のときは空配列を返し、allowAssign=false のときは重複・空文字・自身IDを除去する", () => {
      expect(normalizeTargetPerformanceEventIds(["ev1", "ev2"], true, "self")).toEqual([]);
      expect(
        normalizeTargetPerformanceEventIds(["ev1", " ", "self", "ev2", "ev1"], false, "self")
      ).toEqual(["ev1", "ev2"]);
      expect(normalizeTargetPerformanceEventIds(undefined, false, "self")).toEqual([]);
    });
  });

  describe("buildPerformanceAssignGroups", () => {
    it("セットリスト順に各パートの担当者・Solo/Feat・自分担当フラグ・控えメンバーを正確に構築する", () => {
      const perfEvent: Event = {
        id: "perf1",
        title: "冬ライブ本番",
        attendanceType: "attendance",
        date: "2027.01.20",
        allowAssign: true,
        setlist: [
          { title: "1st Set", songIds: ["song1", "song2"] },
        ],
        instrumentConfig: {
          "1": [
            { partName: "A1", instrumentId: "inst_as" },
            { partName: "T1", instrumentId: "inst_ts" },
          ],
        },
        soloSections: [{ songId: "song1", sectionId: "1", count: 1 }],
        features: [{ songId: "song2", partName: "T1" }],
      };

      const assigns: Assign[] = [
        { id: "a1", eventId: "perf1", songId: "song1", partName: "A1", userId: "u1", assignValue: "たぴ" },
        { id: "a2", eventId: "perf1", songId: "song1", partName: "T1", userId: "u2", assignValue: "山田" },
        { id: "a3", eventId: "perf1", songId: "song2", partName: "T1", userId: "u1", assignValue: "たぴ" },
      ];

      const eventSolos: SoloAssignment[] = [
        { id: "perf1_song1_1", eventId: "perf1", songId: "song1", sectionId: "1", partNames: ["A1"] },
      ];

      const scoresMap: Record<string, Score> = {
        song1: { id: "song1", title: "In The Mood", abbreviation: "ITM" },
        song2: { id: "song2", title: "Sing Sing Sing", abbreviation: "SSS" },
      };

      const usersMap: Record<string, User> = {
        u1: { id: "u1", displayName: "たぴ太郎", abbreviation: "たぴ", sectionId: "1" },
        u2: { id: "u2", displayName: "山田花子", abbreviation: "山田", sectionId: "1" },
        u3: { id: "u3", displayName: "鈴木次郎", abbreviation: "鈴木", sectionId: "1" },
      };

      const groups = buildPerformanceAssignGroups({
        event: perfEvent,
        assigns,
        eventSolos,
        scoresMap,
        usersMap,
        activeSectionId: "1",
        currentUserId: "u1",
      });

      expect(groups).toHaveLength(1);
      expect(groups[0].title).toBe("1st Set");
      expect(groups[0].songs).toHaveLength(2);

      // song1: A1=たぴ(Solo・自分), T1=山田, 控え=鈴木
      const s1 = groups[0].songs[0];
      expect(s1.songAbbreviation).toBe("ITM");
      expect(s1.parts[0]).toMatchObject({
        partName: "A1",
        assigneeName: "たぴ",
        isSolo: true,
        isFeature: false,
        isMe: true,
      });
      expect(s1.parts[1]).toMatchObject({
        partName: "T1",
        assigneeName: "山田",
        isSolo: false,
        isMe: false,
      });
      expect(s1.unassignedNames).toBe("鈴木");
      expect(s1.isSoloPending).toBe(false);

      // song2: A1=未割当("ー"), T1=たぴ(Feat・自分), 控え=山田、鈴木
      const s2 = groups[0].songs[1];
      expect(s2.parts[0].assigneeName).toBe("ー");
      expect(s2.parts[1]).toMatchObject({
        partName: "T1",
        assigneeName: "たぴ",
        isFeature: true,
        isMe: true,
      });
      expect(s2.unassignedNames).toBe("山田、鈴木");
    });
  });
});
