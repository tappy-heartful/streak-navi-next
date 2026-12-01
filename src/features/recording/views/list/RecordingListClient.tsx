"use client";

import React from "react";
import Link from "next/link";
import { useSearchableList } from "@/src/hooks/useSearchableList";
import { SearchableListLayout } from "@/src/components/Layout/SearchableListLayout";
import { Recording } from "@/src/lib/firestore/types";
import {
  recordingFilterFn,
  recordingSortFn,
  RecordingFilters,
  getRecordingCategoryLabel,
} from "@/src/features/recording/lib/recording-search-engine";
import {
  ListFilterGrid,
  FilterInput,
  FilterSelect,
  ListRow,
  ListCellHeader,
  ListCellSmall,
} from "@/src/components/List/ListParts";
import styles from "./RecordingList.module.css";

type Props = {
  initialData: {
    recordings: Recording[];
  };
};

export function RecordingListClient({ initialData }: Props) {
  const list = useSearchableList<Recording, RecordingFilters>(
    initialData.recordings,
    { search: "", category: "", sourceType: "", sort: "date-desc" },
    recordingFilterFn,
    recordingSortFn
  );

  const getCategoryBadgeClass = (category: Recording["category"]) => {
    switch (category) {
      case "audio":
        return styles.badgeAudio;
      case "video":
        return styles.badgeVideo;
      default:
        return styles.badgeOther;
    }
  };

  const extraHeader = (
    <Link prefetch={false} href="/recording/edit?mode=new" className={styles.headerAddButton}>
      <i className="fa-solid fa-plus" /> 新規登録
    </Link>
  );

  return (
    <SearchableListLayout
      title="録音・録画"
      icon="fa-solid fa-microphone-lines"
      basePath="/recording"
      list={list}
      hideAddButton={true}
      extraHeaderContent={extraHeader}
      tableHeaders={["タイトル", "収録日", "種別", "コンテンツ", "イベント", "登録者"]}
      searchFields={
        <ListFilterGrid>
          <FilterInput
            placeholder="タイトル・イベント・メモで検索..."
            value={list.filters.search}
            onChange={(v) => list.updateFilter("search", v)}
          />
          <FilterSelect
            label="種別"
            options={[
              { id: "audio", name: "録音" },
              { id: "video", name: "録画" },
              { id: "other", name: "録音・録画" },
            ]}
            value={list.filters.category}
            onChange={(v) => list.updateFilter("category", v)}
          />
          <FilterSelect
            label="登録形式"
            options={[
              { id: "file", name: "ファイルあり" },
              { id: "youtube", name: "YouTubeあり" },
              { id: "link", name: "外部リンクあり" },
            ]}
            value={list.filters.sourceType}
            onChange={(v) => list.updateFilter("sourceType", v)}
          />
          <FilterSelect
            label="並び替え"
            options={[
              { id: "date-desc", name: "収録日が新しい順" },
              { id: "date-asc", name: "収録日が古い順" },
              { id: "created-desc", name: "登録が新しい順" },
            ]}
            value={list.filters.sort}
            onChange={(v) => list.updateFilter("sort", v)}
          />
        </ListFilterGrid>
      }
    >
      {list.filteredData.map((r) => {
        const fileCount = r.files?.length || 0;
        const ytCount = r.youtubeUrls?.length || 0;
        const linkCount = r.links?.length || 0;

        return (
          <ListRow key={r.id}>
            <ListCellHeader href={`/recording/confirm?recordingId=${r.id}`}>
              {r.title || "無題"}
            </ListCellHeader>

            <ListCellSmall>{r.date || "-"}</ListCellSmall>

            <td>
              <span className={`${styles.categoryBadge} ${getCategoryBadgeClass(r.category)}`}>
                {getRecordingCategoryLabel(r.category)}
              </span>
            </td>

            <td>
              <div className={styles.sourceBadges}>
                {fileCount > 0 && (
                  <span className={styles.sourceChipFile} title={`ファイル ${fileCount}件`}>
                    <i className="fa-solid fa-file-audio" /> {fileCount}
                  </span>
                )}
                {ytCount > 0 && (
                  <span className={styles.sourceChipYoutube} title={`YouTube ${ytCount}件`}>
                    <i className="fa-brands fa-youtube" /> {ytCount}
                  </span>
                )}
                {linkCount > 0 && (
                  <span className={styles.sourceChipLink} title={`リンク ${linkCount}件`}>
                    <i className="fa-solid fa-link" /> {linkCount}
                  </span>
                )}
              </div>
            </td>

            <ListCellSmall>
              {r.eventTitle ? (
                <span className={styles.eventLabel}>{r.eventTitle}</span>
              ) : (
                "-"
              )}
            </ListCellSmall>

            <ListCellSmall>{r.createdByName || "-"}</ListCellSmall>
          </ListRow>
        );
      })}
    </SearchableListLayout>
  );
}
