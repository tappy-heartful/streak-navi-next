import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SoloFeatureModal } from "./SoloFeatureModal";
import { Instrument, Score, Section } from "@/src/lib/firestore/types";

const sections: Section[] = [
  { id: "1", name: "🎷サックス" },
  { id: "3", name: "🎺トランペット" },
  { id: "4", name: "🎹リズム" },
];

const instruments: Instrument[] = [
  { id: "ts", name: "Tenor Sax", sectionId: "1" },
  { id: "tp", name: "Trumpet", sectionId: "3" },
  { id: "pf", name: "Piano", sectionId: "4" },
];

const scores: Score[] = [
  {
    id: "song1",
    title: "Take The A Train",
    abbreviation: "A Train",
    instrumentConfig: {
      "1": [{ partName: "Ts1", instrumentId: "ts" }],
      "3": [{ partName: "Tp2", instrumentId: "tp" }],
      "4": [{ partName: "Pf", instrumentId: "pf" }],
    },
    solos: [{ partName: "Ts1", instrumentId: "ts" }],
    features: [{ partName: "Tp2", instrumentId: "tp" }],
  },
];

describe("SoloFeatureModal", () => {
  it("ソロをセクション（パート）単位で追加・削除して保存できる", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();

    render(
      <SoloFeatureModal
        isOpen={true}
        onClose={onClose}
        setlistGroups={[{ title: "1st Set", songIds: ["song1"] }]}
        scores={scores}
        sections={sections}
        availableParts={["Ts1", "Tp2", "Pf"]}
        instruments={instruments}
        soloSections={[]}
        features={[]}
        onSave={onSave}
      />
    );

    // ソロパート（セクション）を追加
    const soloSelect = screen.getByLabelText("A Trainのソロパートを追加");
    fireEvent.change(soloSelect, { target: { value: "1" } });
    fireEvent.change(soloSelect, { target: { value: "4" } });

    expect(screen.getByLabelText("A Trainのソロ🎷サックスを削除")).toBeInTheDocument();
    expect(screen.getByLabelText("A Trainのソロ🎹リズムを削除")).toBeInTheDocument();

    // 1つ削除
    fireEvent.click(screen.getByLabelText("A Trainのソロ🎹リズムを削除"));
    expect(screen.queryByLabelText("A Trainのソロ🎹リズムを削除")).not.toBeInTheDocument();

    // Feat は引き続き番手単位で選択できる
    const featSelect = screen.getByLabelText("A TrainのFeatパートを追加");
    fireEvent.change(featSelect, { target: { value: "Tp2" } });

    // 保存
    fireEvent.click(screen.getByRole("button", { name: "設定を反映する" }));

    expect(onSave).toHaveBeenCalledWith(
      [{ songId: "song1", sectionId: "1", count: 1 }],
      [{ songId: "song1", partName: "Tp2" }]
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("1曲の中で同一パート（セクション）に複数ソロ枠を設定・増減できる", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();

    render(
      <SoloFeatureModal
        isOpen={true}
        onClose={onClose}
        setlistGroups={[{ title: "1st Set", songIds: ["song1"] }]}
        scores={scores}
        sections={sections}
        availableParts={["Ts1", "Tp2", "Pf"]}
        instruments={instruments}
        soloSections={[]}
        features={[]}
        onSave={onSave}
      />
    );

    const soloSelect = screen.getByLabelText("A Trainのソロパートを追加");
    // プルダウンから2回選ぶと count が 2 になる
    fireEvent.change(soloSelect, { target: { value: "4" } });
    fireEvent.change(soloSelect, { target: { value: "4" } });
    expect(screen.getByText("×2")).toBeInTheDocument();

    // ＋ボタンで3に増やし、−ボタンで2に戻す
    fireEvent.click(screen.getByLabelText("A Trainのソロ🎹リズムを1枠増やす"));
    expect(screen.getByText("×3")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("A Trainのソロ🎹リズムを1枠減らす"));
    expect(screen.getByText("×2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "設定を反映する" }));

    expect(onSave).toHaveBeenCalledWith(
      [{ songId: "song1", sectionId: "4", count: 2 }],
      []
    );
  });

  it("「譜面マスタからソロ・Featを読み込む」で譜面ソロがセクション単位へ変換される", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();

    render(
      <SoloFeatureModal
        isOpen={true}
        onClose={onClose}
        setlistGroups={[{ title: "1st Set", songIds: ["song1"] }]}
        scores={scores}
        sections={sections}
        availableParts={["Ts1", "Tp2", "Pf"]}
        instruments={instruments}
        soloSections={[]}
        features={[]}
        onSave={onSave}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /譜面マスタからソロ・Featを読み込む/ }));
    fireEvent.click(screen.getByRole("button", { name: "設定を反映する" }));

    expect(onSave).toHaveBeenCalledWith(
      [{ songId: "song1", sectionId: "1", count: 1 }],
      [{ songId: "song1", partName: "Tp2" }]
    );
  });
});
