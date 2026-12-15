"use client";

import React, { useState } from "react";
import { BaseLayout } from "@/src/components/Layout/BaseLayout";
import { EditFormLayout } from "@/src/components/Layout/EditFormLayout";
import { AppInput } from "@/src/components/Form/AppInput";
import { FormField } from "@/src/components/Form/FormField";
import { useAppForm } from "@/src/hooks/useAppForm";
import { useAuth } from "@/src/contexts/AuthContext";
import { rules } from "@/src/lib/validation";
import {
  Recording,
  RecordingCategory,
  RecordingFile,
  RecordingLink,
  RecordingTimestamp,
} from "@/src/lib/firestore/types";
import { saveRecording } from "@/src/features/recording/api/recording-client-service";
import { RecordingFileUpload } from "@/src/features/recording/components/RecordingFileUpload";
import { RecordingTimestampsEditor } from "@/src/features/recording/components/RecordingTimestampsEditor";
import { extractSafeYouTubeId } from "@/src/features/recording/lib/recording-search-engine";
import { parseTimestampToSeconds } from "@/src/features/recording/lib/timestamp-utils";
import { format, showDialog } from "@/src/lib/functions";
import styles from "./RecordingEdit.module.css";

type EventOption = {
  id: string;
  title: string;
  date: string;
  songTitles?: string[];
};

type Props = {
  mode: "new" | "edit" | "copy";
  recordingId?: string;
  initialRecording: Recording | null;
  events: EventOption[];
  defaultEventId?: string;
};

const CATEGORY_OPTIONS: { value: RecordingCategory; label: string; icon: string }[] = [
  { value: "audio", label: "録音", icon: "fa-solid fa-microphone" },
  { value: "video", label: "録画", icon: "fa-solid fa-video" },
  { value: "other", label: "録音・録画", icon: "fa-solid fa-clapperboard" },
];

export function RecordingEditClient({ mode, recordingId, initialRecording, events, defaultEventId }: Props) {
  const { user, userData, isAdmin } = useAuth();

  const [files, setFiles] = useState<RecordingFile[]>(
    mode === "copy" ? [] : (initialRecording?.files || [])
  );
  const [youtubeUrls, setYoutubeUrls] = useState<string[]>(
    initialRecording?.youtubeUrls && initialRecording.youtubeUrls.length > 0
      ? initialRecording.youtubeUrls
      : [""]
  );
  const [youtubeTimestamps, setYoutubeTimestamps] = useState<RecordingTimestamp[]>(
    initialRecording?.youtubeTimestamps || []
  );
  const [links, setLinks] = useState<RecordingLink[]>(
    initialRecording?.links && initialRecording.links.length > 0
      ? initialRecording.links
      : [{ title: "", url: "" }]
  );
  const [isUploading, setIsUploading] = useState(false);
  const [sourceError, setSourceError] = useState("");

  const todayHyphen = format(new Date(), "yyyy-MM-dd");
  const defaultEvent =
    mode === "new" && defaultEventId
      ? events.find((e) => e.id === defaultEventId)
      : undefined;

  const form = useAppForm(
    {
      title:
        mode === "copy" && initialRecording?.title
          ? `${initialRecording.title}（コピー）`
          : initialRecording?.title ?? "",
      date: initialRecording?.date
        ? initialRecording.date.replace(/\./g, "-")
        : defaultEvent?.date
        ? defaultEvent.date.replace(/\./g, "-")
        : todayHyphen,
      category: (initialRecording?.category ?? "audio") as RecordingCategory,
      eventId: initialRecording?.eventId ?? (defaultEvent ? defaultEvent.id : ""),
      description: initialRecording?.description ?? "",
    },
    {
      title: [rules.required],
      date: [rules.required],
    }
  );

  const isCreator = Boolean(
    user?.uid && initialRecording?.createdBy && initialRecording.createdBy === user.uid
  );
  const canAccess = mode === "new" || mode === "copy" || isCreator || isAdmin;

  const inputProps = (field: keyof typeof form.formData) => ({
    field,
    value: form.formData[field],
    error: form.errors[field],
    updateField: form.updateField,
  });

  // YouTube URL 操作
  const addYoutubeRow = () => setYoutubeUrls((prev) => [...prev, ""]);
  const updateYoutubeRow = (idx: number, value: string) => {
    setSourceError("");
    setYoutubeUrls((prev) => prev.map((v, i) => (i === idx ? value : v)));
  };
  const removeYoutubeRow = (idx: number) => {
    setYoutubeUrls((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      return next.length > 0 ? next : [""];
    });
  };

  // 外部リンク操作
  const addLinkRow = () => setLinks((prev) => [...prev, { title: "", url: "" }]);
  const updateLinkRow = (idx: number, field: "title" | "url", value: string) => {
    setSourceError("");
    setLinks((prev) => prev.map((l, i) => (i === idx ? { ...l, [field]: value } : l)));
  };
  const removeLinkRow = (idx: number) => {
    setLinks((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      return next.length > 0 ? next : [{ title: "", url: "" }];
    });
  };

  const customValidate = () => {
    const baseErrors = form.validate();

    if (isUploading) {
      setSourceError("ファイルのアップロード完了をお待ちください。");
      return { ...baseErrors, title: baseErrors.title || "" };
    }

    const validYoutubes = youtubeUrls.map((u) => u.trim()).filter(Boolean);
    for (const yUrl of validYoutubes) {
      if (!extractSafeYouTubeId(yUrl)) {
        setSourceError(`YouTube URLの形式が正しくありません: ${yUrl}`);
        return { ...baseErrors, description: "YouTube URLを確認してください" };
      }
    }

    const filledTimestamps = youtubeTimestamps.filter(
      (t) => t.time.trim().length > 0 || t.title.trim().length > 0 || (t.comment || "").trim().length > 0
    );
    for (const ts of filledTimestamps) {
      if (parseTimestampToSeconds(ts.time) === null) {
        setSourceError(`タイムスタンプの時刻形式が正しくありません: "${ts.time || "(未入力)"}"（例: 05:12 または 1:05:20）`);
        return { ...baseErrors, description: "タイムスタンプの時刻を確認してください" };
      }
      if (!ts.title.trim()) {
        setSourceError(`タイムスタンプ（${ts.time}）の曲名・見出しを入力してください。`);
        return { ...baseErrors, description: "タイムスタンプの見出しを確認してください" };
      }
    }

    const filledLinks = links
      .map((l) => ({ title: l.title.trim(), url: l.url.trim() }))
      .filter((l) => l.url.length > 0 || l.title.length > 0);
    for (const link of filledLinks) {
      if (!link.url) {
        setSourceError("外部リンクのURLを入力してください。");
        return { ...baseErrors, description: "外部リンクURLを確認してください" };
      }
      if (!/^https?:\/\/.+/.test(link.url)) {
        setSourceError(`外部リンクは http:// または https:// から始まるURLを入力してください: ${link.url}`);
        return { ...baseErrors, description: "外部リンクURLの形式を確認してください" };
      }
    }

    const validLinks = filledLinks.filter((l) => l.url.length > 0);
    if (files.length === 0 && validYoutubes.length === 0 && validLinks.length === 0) {
      setSourceError("ファイル、YouTube URL、外部リンクのいずれか1つ以上を登録してください。");
      return { ...baseErrors, description: "録音・録画データを1つ以上登録してください" };
    }

    setSourceError("");
    return baseErrors;
  };

  const handleSaveApi = async (data: typeof form.formData) => {
    if (isUploading) {
      await showDialog("アップロードが完了するまでお待ちください。", true);
      throw new Error("validation:ファイルのアップロード中です。完了後に保存してください。");
    }

    const selectedEvent = events.find((e) => e.id === data.eventId);

    return saveRecording(
      mode,
      {
        title: data.title,
        date: data.date,
        category: data.category,
        eventId: data.eventId || "",
        eventTitle: selectedEvent ? `${selectedEvent.date ? selectedEvent.date + " " : ""}${selectedEvent.title}` : "",
        description: data.description,
        youtubeUrls: youtubeUrls.map((u) => u.trim()).filter(Boolean),
        youtubeTimestamps,
        links: links
          .map((l) => ({ title: l.title.trim(), url: l.url.trim() }))
          .filter((l) => l.url.length > 0),
        files,
      },
      {
        uid: user?.uid || userData?.id,
        displayName: userData?.displayName || "メンバー",
      },
      recordingId
    );
  };

  return (
    <BaseLayout>
      <EditFormLayout
        featureName="録音・録画"
        icon="fa-solid fa-microphone-lines"
        featureIdKey="recordingId"
        basePath="/recording"
        dataId={recordingId}
        mode={mode}
        overrideAdmin={canAccess}
        form={{ ...form, validate: customValidate }}
        onSaveApi={handleSaveApi}
      >
        <AppInput
          label="タイトル"
          required
          placeholder="例: 2026 第4回リハ 録音 / Sing Sing Sing 通し"
          {...inputProps("title")}
        />

        <AppInput
          label="収録日"
          required
          type="date"
          {...inputProps("date")}
        />

        <FormField label="種別" required>
          <div className={styles.categoryGroup}>
            {CATEGORY_OPTIONS.map((opt) => {
              const active = form.formData.category === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={`${styles.categoryBtn} ${active ? styles.categoryBtnActive : ""}`}
                  onClick={() => form.updateField("category", opt.value)}
                >
                  <i className={opt.icon} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </FormField>

        <FormField label="関連イベント（任意）">
          <select
            className="form-control"
            value={form.formData.eventId}
            onChange={(e) => form.updateField("eventId", e.target.value)}
          >
            <option value="">指定なし</option>
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.date ? `${ev.date} ` : ""}{ev.title}
              </option>
            ))}
          </select>
        </FormField>

        <FormField label="メモ・説明（任意）">
          <textarea
            className="form-control"
            rows={4}
            value={form.formData.description}
            onChange={(e) => form.updateField("description", e.target.value)}
            placeholder="曲目リスト、タイムスタンプ、コメント等を入力してください"
          />
        </FormField>

        <div className={styles.sourcesSection}>
          <div className={styles.sourcesHeader}>
            <h3 className={styles.sourcesTitle}>
              <i className="fa-solid fa-photo-film" /> 録音・録画データ
            </h3>
            <span className={styles.requiredNote}>※ いずれか1つ以上必須</span>
          </div>

          {sourceError && (
            <div className={styles.sourceErrorBox} role="alert">
              <i className="fa-solid fa-circle-exclamation" /> {sourceError}
            </div>
          )}

          {/* 1. ファイルアップロード */}
          <div className={styles.sourceCard}>
            <div className={styles.sourceCardTitle}>
              <i className={`fa-solid fa-file-audio ${styles.iconFile}`} />
              <span>ファイルアップロード</span>
            </div>
            <RecordingFileUpload
              files={files}
              onChange={(nextFiles) => {
                setSourceError("");
                setFiles(nextFiles);
              }}
              onUploadingChange={setIsUploading}
            />
          </div>

          {/* 2. YouTube URL */}
          <div className={styles.sourceCard}>
            <div className={styles.sourceCardHeader}>
              <div className={styles.sourceCardTitle}>
                <i className={`fa-brands fa-youtube ${styles.iconYoutube}`} />
                <span>YouTube URL</span>
              </div>
              <button type="button" className={styles.addRowBtn} onClick={addYoutubeRow}>
                <i className="fa-solid fa-plus" /> 追加
              </button>
            </div>
            <div className={styles.dynamicRows}>
              {youtubeUrls.map((url, idx) => {
                const ytId = extractSafeYouTubeId(url);
                const hasValue = url.trim().length > 0;
                return (
                  <div key={idx} className={styles.youtubeRow}>
                    <div className={styles.inputWithStatus}>
                      <input
                        type="url"
                        className="form-control"
                        value={url}
                        onChange={(e) => updateYoutubeRow(idx, e.target.value)}
                        placeholder="https://www.youtube.com/watch?v=... または https://youtu.be/..."
                      />
                      {hasValue && (
                        <span className={ytId ? styles.statusValid : styles.statusInvalid}>
                          {ytId ? (
                            <>
                              <i className="fa-solid fa-circle-check" /> 動画ID認識OK
                            </>
                          ) : (
                            <>
                              <i className="fa-solid fa-triangle-exclamation" /> URL形式を確認してください
                            </>
                          )}
                        </span>
                      )}
                    </div>
                    {(youtubeUrls.length > 1 || hasValue) && (
                      <button
                        type="button"
                        className={styles.removeRowBtn}
                        onClick={() => removeYoutubeRow(idx)}
                        aria-label="YouTube URLを削除"
                      >
                        <i className="fa-solid fa-xmark" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <RecordingTimestampsEditor
              timestamps={youtubeTimestamps}
              onChange={(next) => {
                setSourceError("");
                setYoutubeTimestamps(next);
              }}
              youtubeUrls={youtubeUrls}
              recordingTitle={form.formData.title}
              setlistSongs={
                events.find((e) => e.id === form.formData.eventId)?.songTitles || []
              }
            />
          </div>

          {/* 3. 外部リンク */}
          <div className={styles.sourceCard}>
            <div className={styles.sourceCardHeader}>
              <div className={styles.sourceCardTitle}>
                <i className={`fa-solid fa-link ${styles.iconLink}`} />
                <span>外部リンク（Google Drive・Dropbox 等）</span>
              </div>
              <button type="button" className={styles.addRowBtn} onClick={addLinkRow}>
                <i className="fa-solid fa-plus" /> 追加
              </button>
            </div>
            <div className={styles.dynamicRows}>
              {links.map((link, idx) => (
                <div key={idx} className={styles.linkRow}>
                  <div className={styles.linkInputs}>
                    <input
                      type="text"
                      className="form-control"
                      value={link.title}
                      onChange={(e) => updateLinkRow(idx, "title", e.target.value)}
                      placeholder="リンク名（例: Google Drive 練習録音フォルダ）"
                    />
                    <input
                      type="url"
                      className="form-control"
                      value={link.url}
                      onChange={(e) => updateLinkRow(idx, "url", e.target.value)}
                      placeholder="https://drive.google.com/..."
                    />
                  </div>
                  {(links.length > 1 || link.title || link.url) && (
                    <button
                      type="button"
                      className={styles.removeRowBtn}
                      onClick={() => removeLinkRow(idx)}
                      aria-label="外部リンクを削除"
                    >
                      <i className="fa-solid fa-xmark" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </EditFormLayout>
    </BaseLayout>
  );
}
