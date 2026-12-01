"use client";

import React, { useRef, useState } from "react";
import { RecordingFile } from "@/src/lib/firestore/types";
import { storage } from "@/src/lib/firebase";
import { ref, uploadBytesResumable, getDownloadURL, deleteObject } from "firebase/storage";
import { showDialog } from "@/src/lib/functions";
import { isAudioFile, isVideoFile, formatFileSize } from "../lib/recording-search-engine";
import styles from "./RecordingFileUpload.module.css";

interface RecordingFileUploadProps {
  files: RecordingFile[];
  onChange: (files: RecordingFile[]) => void;
  onUploadingChange?: (uploading: boolean) => void;
}

interface UploadingItem {
  id: string;
  name: string;
  progress: number;
  size: number;
}

const MAX_FILE_SIZE_BYTES = 200 * 1024 * 1024; // 200MB

export function RecordingFileUpload({
  files,
  onChange,
  onUploadingChange,
}: RecordingFileUploadProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingItems, setUploadingItems] = useState<UploadingItem[]>([]);

  const uploadSingleFile = (file: File, tempId: string): Promise<RecordingFile> => {
    return new Promise((resolve, reject) => {
      const fileName = file.name;
      const timestamp = Date.now();
      const lastDot = fileName.lastIndexOf(".");
      const ext = lastDot !== -1 ? fileName.slice(lastDot) : "";
      const base = lastDot !== -1 ? fileName.slice(0, lastDot) : fileName;
      const safeBase = base.replace(/[^a-zA-Z0-9._-]/g, "_") || "media";
      const safeExt = ext.replace(/[^a-zA-Z0-9.]/g, "_");
      const path = `recordings/files/${safeBase}_${timestamp}${safeExt}`;
      const storageRef = ref(storage, path);

      const uploadTask = uploadBytesResumable(storageRef, file, {
        contentType: file.type || undefined,
      });

      uploadTask.on(
        "state_changed",
        (snapshot) => {
          const pct = snapshot.totalBytes > 0
            ? Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
            : 0;
          setUploadingItems((prev) =>
            prev.map((item) => (item.id === tempId ? { ...item, progress: pct } : item))
          );
        },
        (error) => {
          reject(error);
        },
        async () => {
          try {
            const url = await getDownloadURL(uploadTask.snapshot.ref);
            resolve({
              name: fileName,
              url,
              path,
              contentType: file.type || undefined,
              size: file.size,
            });
          } catch (err) {
            reject(err);
          }
        }
      );
    });
  };

  const processUpload = async (fileList: FileList | File[]) => {
    const selected = Array.from(fileList);
    if (selected.length === 0) return;

    const validFiles: File[] = [];
    for (const file of selected) {
      if (file.size >= MAX_FILE_SIZE_BYTES) {
        await showDialog(`「${file.name}」は200MB以上のためアップロードできません。\n大容量ファイルはYouTubeまたはGoogle Drive等の外部リンクで登録してください。`, true);
      } else {
        validFiles.push(file);
      }
    }

    if (validFiles.length === 0) {
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    onUploadingChange?.(true);
    const updatedFiles = [...files];

    try {
      for (let i = 0; i < validFiles.length; i++) {
        const file = validFiles[i];
        const tempId = `${Date.now()}_${i}`;
        setUploadingItems((prev) => [
          ...prev,
          { id: tempId, name: file.name, progress: 0, size: file.size },
        ]);

        try {
          const uploaded = await uploadSingleFile(file, tempId);
          updatedFiles.push(uploaded);
          onChange([...updatedFiles]);
        } catch (err) {
          console.error("Recording upload failed:", err);
          await showDialog(`「${file.name}」のアップロードに失敗しました。通信環境を確認のうえ再試行してください。`, true);
        } finally {
          setUploadingItems((prev) => prev.filter((item) => item.id !== tempId));
        }
      }
    } finally {
      onUploadingChange?.(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      void processUpload(e.target.files);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void processUpload(e.dataTransfer.files);
    }
  };

  const handleRemove = async (index: number) => {
    const target = files[index];
    if (!target) return;

    const confirmed = await showDialog(`「${target.name}」を削除しますか？`);
    if (!confirmed) return;

    try {
      if (target.path) {
        const storageRef = ref(storage, target.path);
        await deleteObject(storageRef).catch((err) => {
          console.warn("Storage delete warning:", err);
        });
      }
      const next = files.filter((_, i) => i !== index);
      onChange(next);
    } catch (err) {
      console.error("Recording file delete failed:", err);
      await showDialog("ファイルの削除に失敗しました。", true);
    }
  };

  const getFileVisual = (file: RecordingFile) => {
    if (isAudioFile(file.name, file.contentType)) {
      return { icon: "fa-solid fa-file-audio", badgeClass: styles.iconAudio, label: "音声" };
    }
    if (isVideoFile(file.name, file.contentType)) {
      return { icon: "fa-solid fa-file-video", badgeClass: styles.iconVideo, label: "動画" };
    }
    return { icon: "fa-solid fa-file", badgeClass: styles.iconOther, label: "ファイル" };
  };

  return (
    <div className={styles.wrapper}>
      <div
        className={`${styles.dropZone} ${isDragging ? styles.dropZoneDragging : ""}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="audio/*,video/*,.mp3,.m4a,.wav,.aac,.ogg,.flac,.mp4,.mov,.webm,.m4v"
          onChange={handleFileChange}
          className={styles.hiddenInput}
        />
        <i className={`fa-solid fa-cloud-arrow-up ${styles.uploadIcon}`} />
        <p className={styles.dropText}>タップまたはドラッグ＆ドロップでファイルを追加</p>
        <p className={styles.dropHint}>
          音声（MP3 / M4A / WAV 等）・動画（MP4 / MOV 等）複数選択可・1ファイル200MBまで
        </p>
      </div>

      {uploadingItems.length > 0 && (
        <div className={styles.uploadingList}>
          {uploadingItems.map((item) => (
            <div key={item.id} className={styles.uploadingItem}>
              <div className={styles.uploadingHeader}>
                <span className={styles.uploadingName}>
                  <i className="fa-solid fa-spinner fa-spin" /> {item.name}
                </span>
                <span className={styles.uploadingPct}>{item.progress}%</span>
              </div>
              <div className={styles.progressTrack}>
                <div
                  className={styles.progressBar}
                  style={{ width: `${item.progress}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {files.length > 0 && (
        <ul className={styles.fileList}>
          {files.map((file, idx) => {
            const visual = getFileVisual(file);
            const sizeLabel = formatFileSize(file.size);
            return (
              <li key={`${file.path || file.name}_${idx}`} className={styles.fileCard}>
                <div className={`${styles.fileIcon} ${visual.badgeClass}`}>
                  <i className={visual.icon} />
                </div>
                <div className={styles.fileMeta}>
                  <span className={styles.fileName}>{file.name}</span>
                  <span className={styles.fileSub}>
                    {visual.label}
                    {sizeLabel ? `・${sizeLabel}` : ""}
                  </span>
                </div>
                <div className={styles.fileActions}>
                  {file.url && (
                    <a
                      href={file.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.previewLink}
                      title="別タブで確認"
                    >
                      <i className="fa-solid fa-arrow-up-right-from-square" />
                    </a>
                  )}
                  <button
                    type="button"
                    className={styles.removeBtn}
                    onClick={() => handleRemove(idx)}
                    title="削除"
                    aria-label={`${file.name}を削除`}
                  >
                    <i className="fa-solid fa-trash" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
