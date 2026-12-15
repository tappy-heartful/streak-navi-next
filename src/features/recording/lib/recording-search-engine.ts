import { Recording } from "@/src/lib/firestore/types";

export interface RecordingFilters {
  search: string;
  category: string;
  sourceType: string;
  sort: string;
}

export const recordingFilterFn = (item: Recording, filters: RecordingFilters): boolean => {
  if (filters.category && item.category !== filters.category) {
    return false;
  }

  if (filters.sourceType) {
    if (filters.sourceType === "file" && (!item.files || item.files.length === 0)) {
      return false;
    }
    if (filters.sourceType === "youtube" && (!item.youtubeUrls || item.youtubeUrls.length === 0)) {
      return false;
    }
    if (filters.sourceType === "link" && (!item.links || item.links.length === 0)) {
      return false;
    }
  }

  if (filters.search) {
    const q = filters.search.trim().toLowerCase();
    if (q) {
      const target = [
        item.title,
        item.description,
        item.eventTitle,
        item.createdByName,
        item.date,
        ...(item.files || []).map((f) => f.name),
        ...(item.links || []).map((l) => l.title),
        ...(item.youtubeTimestamps || []).flatMap((t) => [t.title, t.comment || ""]),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!target.includes(q)) return false;
    }
  }

  return true;
};

export const recordingSortFn = (a: Recording, b: Recording, filters: RecordingFilters): number => {
  const sort = filters.sort;
  if (sort === "date-asc") {
    const cmp = (a.date || "").localeCompare(b.date || "");
    return cmp !== 0 ? cmp : (a.createdAt || 0) - (b.createdAt || 0);
  }
  if (sort === "created-desc") {
    return (b.createdAt || 0) - (a.createdAt || 0);
  }
  // default: date-desc
  const cmp = (b.date || "").localeCompare(a.date || "");
  return cmp !== 0 ? cmp : (b.createdAt || 0) - (a.createdAt || 0);
};

export function getRecordingCategoryLabel(category: Recording["category"]): string {
  switch (category) {
    case "audio":
      return "録音";
    case "video":
      return "録画";
    default:
      return "録音・録画";
  }
}

export function isAudioFile(name: string, contentType?: string): boolean {
  if (contentType && contentType.startsWith("audio/")) return true;
  const lower = name.toLowerCase();
  return [".mp3", ".m4a", ".wav", ".aac", ".ogg", ".flac", ".wma", ".opus"].some((ext) => lower.endsWith(ext));
}

export function isVideoFile(name: string, contentType?: string): boolean {
  if (contentType && contentType.startsWith("video/")) return true;
  const lower = name.toLowerCase();
  return [".mp4", ".mov", ".webm", ".m4v", ".avi", ".mkv"].some((ext) => lower.endsWith(ext));
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function extractSafeYouTubeId(input: string): string {
  const trimmed = (input || "").trim();
  if (!trimmed) return "";
  try {
    if (trimmed.includes("youtube.com") || trimmed.includes("youtu.be")) {
      const url = new URL(trimmed);
      const vParam = url.searchParams.get("v");
      if (vParam && vParam.length === 11) return vParam;
      const segments = url.pathname.split("/").filter(Boolean);
      const last = segments[segments.length - 1] || "";
      if (last.length === 11) return last;
    }
  } catch {
    // ignore
  }
  return trimmed.length === 11 && /^[a-zA-Z0-9_-]{11}$/.test(trimmed) ? trimmed : "";
}
