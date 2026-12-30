"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BaseLayout } from "@/src/components/Layout/BaseLayout";
import { AnswerConfirmLayout } from "@/src/components/Layout/AnswerConfirmLayout";
import { DisplayField } from "@/src/components/Form/DisplayField";
import { Modal } from "@/src/components/Modal";
import {
  Event,
  EventAttendanceAnswer,
  EventAdjustAnswer,
  Recording,
  User,
} from "@/src/lib/firestore/types";
import { EventConfirmData } from "@/src/features/event/api/event-server-actions";
import { useAuth } from "@/src/contexts/AuthContext";
import {
  isInTerm,
  getDayOfWeek,
  showDialog,
  showSpinner,
  hideSpinner,
  globalLineDefaultImage,
  extractYouTubeId,
  buildYouTubeHtml,
  timestampToSeconds,
  writeLog,
  format,
} from "@/src/lib/functions";
import {
  deleteEventWithAnswers,
  deleteMyAttendanceAnswer,
  deleteMyAdjustAnswer,
} from "@/src/features/event/api/event-client-service";
import {
  linkRecordingToEvent,
  unlinkRecordingFromEvent,
} from "@/src/features/recording/api/recording-client-service";
import { getRecordingCategoryLabel } from "@/src/features/recording/lib/recording-search-engine";
import { getEffectiveSoloSections, buildSoloAssignmentsMap, normalizeSoloCount } from "@/src/features/assign/lib/solo-utils";
import { SetlistConfirm } from "@/src/components/Setlist/SetlistConfirm";
import { NotificationScheduleCard } from "@/src/components/Common/NotificationScheduleCard";
import { ScheduledNotificationItem } from "@/src/features/app-settings/lib/notification-schedule";
import { PerformanceAssignModal } from "@/src/features/event/components/PerformanceAssignModal";
import styles from "./EventConfirm.module.css";

type Props = {
  eventId: string;
  data: EventConfirmData;
  notificationSchedule?: ScheduledNotificationItem[];
};

function isEventPast(event: Event): boolean {
  if (!event.date) return false;
  const todayStr = format(new Date(), "yyyy.MM.dd");
  return event.date < todayStr;
}

export function EventConfirmClient({ eventId, data, notificationSchedule }: Props) {
  const router = useRouter();
  const { userData, isAdmin } = useAuth();
  const uid = userData?.id;

  const { event, answers, attendanceAnswers: attendanceAnswersProp, adjustAnswers: adjustAnswersProp, usersMap, sectionsMap, instrumentsMap, scoresMap, attendanceStatuses, adjustStatuses, recordings: initialRecordings, allRecordings: initialAllRecordings, eventSolos, linkedPerformanceEvents, allUserUids, prefectureName, municipalityName } = data;

  const [recordings, setRecordings] = useState<Recording[]>(initialRecordings);
  const [allRecordings, setAllRecordings] = useState<Recording[]>(initialAllRecordings);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalTitle, setModalTitle] = useState("");
  const [modalContent, setModalContent] = useState<React.ReactNode>(null);
  const [recordingModalOpen, setRecordingModalOpen] = useState(false);
  const [recordingSearch, setRecordingSearch] = useState("");
  const [performanceModalEventId, setPerformanceModalEventId] = useState<string | null>(null);

  const isRecordingAdmin = Boolean(userData?.isSystemAdmin || userData?.isRecordingAdmin);
  const canManageAnyRecording = isAdmin || isRecordingAdmin;
  const eventDisplayTitle = event.date ? `${event.date} ${event.title}` : event.title;

  const linkableRecordings = useMemo(() => {
    const q = recordingSearch.trim().toLowerCase();
    return allRecordings.filter((r) => {
      if (r.eventId === eventId) return false;
      const isUnlinked = !r.eventId;
      const isOwner = Boolean(uid && r.createdBy === uid);
      if (!canManageAnyRecording && !isUnlinked && !isOwner) return false;
      if (!q) return true;
      return [r.title, r.date, r.createdByName, r.eventTitle]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [allRecordings, eventId, canManageAnyRecording, uid, recordingSearch]);

  const isSchedule = event.attendanceType === "schedule";
  const isPast = isEventPast(event);
  // 出欠確認は受付期間を廃止し、過去イベントでなければ常に受付中とする（日程調整のみ受付期間を判定）
  const inTerm = isSchedule ? isInTerm(event.acceptStartDate, event.acceptEndDate) : true;
  const isActive = !isPast && inTerm;

  const myAnswerExists = answers.some(a => a.uid === uid);

  let answerStatus: "answered" | "pending" | "closed";
  let answerStatusText: string;
  if (isPast) {
    answerStatus = "closed";
    answerStatusText = "終了";
  } else if (!inTerm) {
    answerStatus = "closed";
    answerStatusText = "回答を受け付けてません";
  } else if (myAnswerExists) {
    answerStatus = "answered";
    answerStatusText = "回答済";
  } else {
    answerStatus = "pending";
    answerStatusText = "未回答";
  }

  const answeredUids = answers.map(a => a.uid);
  const unansweredUids = allUserUids.filter(u => !answeredUids.includes(u));

  // ---- Handlers ----

  const handleDelete = async () => {
    const confirmed = await showDialog("イベントと全員の回答を削除しますか？\nこの操作は元に戻せません");
    if (!confirmed) return;
    const confirmed2 = await showDialog("本当に削除しますか？");
    if (!confirmed2) return;

    showSpinner();
    try {
      await deleteEventWithAnswers(eventId);
      hideSpinner();
      await writeLog({ dataId: eventId, action: "イベント削除" });
      await showDialog("削除しました", true);
      router.refresh();
      showSpinner();
      router.push("/event");
    } catch (e) {
      hideSpinner();
      await writeLog({ dataId: eventId, action: "イベント削除", status: "error", errorDetail: { message: (e as Error).message } });
      await showDialog("削除に失敗しました", true);
    }
  };

  const handleDeleteMyAnswer = async () => {
    if (!uid) return;
    const confirmed = await showDialog("自分の回答を取り消しますか？");
    if (!confirmed) return;

    showSpinner();
    try {
      if (isSchedule) {
        await deleteMyAdjustAnswer(eventId, uid);
      } else {
        await deleteMyAttendanceAnswer(eventId, uid);
      }
      hideSpinner();
      await writeLog({ dataId: eventId, action: `イベント回答${isSchedule ? "（調整）" : "（出欠）"}取消` });
      await showDialog("回答を取り消しました", true);
      router.refresh();
    } catch (e) {
      hideSpinner();
      await writeLog({ dataId: eventId, action: `イベント回答${isSchedule ? "（調整）" : "（出欠）"}取消`, status: "error", errorDetail: { message: (e as Error).message } });
      await showDialog("削除に失敗しました", true);
    }
  };

  const handleOpenLinkRecordingModal = () => {
    setRecordingSearch("");
    setRecordingModalOpen(true);
  };

  const handleLinkRecording = async (rec: Recording) => {
    if (!uid) return;
    if (rec.eventId && rec.eventId !== eventId) {
      const confirmed = await showDialog(
        `「${rec.title}」は現在別のイベント（${rec.eventTitle || "別イベント"}）に紐づいています。\nこのイベントへ紐づけを変更しますか？`
      );
      if (!confirmed) return;
    }

    setRecordingModalOpen(false);
    showSpinner();
    try {
      await linkRecordingToEvent(rec.id, eventId, eventDisplayTitle);
      const updatedRec: Recording = { ...rec, eventId, eventTitle: eventDisplayTitle };
      setRecordings((prev) => [updatedRec, ...prev]);
      setAllRecordings((prev) => prev.map((r) => (r.id === rec.id ? updatedRec : r)));
      hideSpinner();
      await writeLog({ dataId: rec.id, action: "イベント録音・録画紐づけ" });
      await showDialog("録音・録画を紐づけました", true);
    } catch (e) {
      hideSpinner();
      await writeLog({ dataId: rec.id, action: "イベント録音・録画紐づけ", status: "error", errorDetail: { message: (e as Error).message } });
      await showDialog("紐づけに失敗しました", true);
    }
  };

  const handleUnlinkRecording = async (rec: Recording) => {
    if (!uid) return;
    if (!canManageAnyRecording && rec.createdBy !== uid) {
      await showDialog("この紐づけを解除する権限がありません", true);
      return;
    }
    const confirmed = await showDialog(
      `「${rec.title}」のイベント紐づけを解除しますか？\n（※録音・録画データ自体は削除されません）`
    );
    if (!confirmed) return;

    showSpinner();
    try {
      await unlinkRecordingFromEvent(rec.id);
      const updatedRec: Recording = { ...rec, eventId: "", eventTitle: "" };
      setRecordings((prev) => prev.filter((r) => r.id !== rec.id));
      setAllRecordings((prev) => prev.map((r) => (r.id === rec.id ? updatedRec : r)));
      hideSpinner();
      await writeLog({ dataId: rec.id, action: "イベント録音・録画紐づけ解除" });
      await showDialog("紐づけを解除しました", true);
    } catch (e) {
      hideSpinner();
      await writeLog({ dataId: rec.id, action: "イベント録音・録画紐づけ解除", status: "error", errorDetail: { message: (e as Error).message } });
      await showDialog("紐づけ解除に失敗しました", true);
    }
  };

  // ---- Modal helpers ----

  const showUsersModal = (title: string, uids: string[]) => {
    const grouped: Record<string, User[]> = {};
    uids.forEach(u => {
      const user = usersMap[u];
      const sectionId = user?.sectionId || "unknown";
      if (!grouped[sectionId]) grouped[sectionId] = [];
      grouped[sectionId].push(user || { id: u, displayName: "退会済みユーザ", pictureUrl: "" });
    });

    const sortedSectionIds = Object.keys(sectionsMap).sort().filter(sid => grouped[sid]);
    const unknownIds = ["unknown"].filter(id => grouped[id]);

    const content = (
      <div>
        {[...sortedSectionIds, ...unknownIds].map(sectionId => {
          const users = grouped[sectionId];
          if (!users) return null;
          const sectionName = sectionsMap[sectionId] || "❓未設定";
          return (
            <div key={sectionId} className="attendance-section-group">
              <h4>{sectionName}</h4>
              <div className="attendance-users">
                {users.map((u, i) => (
                  <div key={u.id || i} className="attendance-user small-user">
                    <img
                      src={u.pictureUrl || globalLineDefaultImage}
                      alt={u.displayName || ""}
                      onError={(e) => { e.currentTarget.src = globalLineDefaultImage; }}
                    />
                    <span>{u.displayName || "退会済み"}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        {uids.length === 0 && <p className="no-user">該当者はいません</p>}
      </div>
    );
    setModalTitle(title);
    setModalContent(content);
    setModalOpen(true);
  };

  // ---- Adjust table (schedule type) ----

  const renderAdjustTable = (customAnswers?: EventAdjustAnswer[]) => {
    const adjustAnswers = customAnswers || (adjustAnswersProp || []);

    let candidateDates = event.candidateDates || [];
    if (candidateDates.length === 0) {
      const dateSet = new Set<string>();
      adjustAnswers.forEach(ans => {
        Object.keys(ans.answers || {}).forEach(date => {
          dateSet.add(date);
        });
      });
      candidateDates = Array.from(dateSet).sort();
    }

    const answeredAdjustUids = adjustAnswers.map(a => a.uid);
    const localUnansweredUids = allUserUids.filter(u => !answeredAdjustUids.includes(u));

    const dateCounts: Record<string, Record<string, number>> = {};
    adjustAnswers.forEach(ans => {
      Object.entries(ans.answers || {}).forEach(([date, statusId]) => {
        if (!dateCounts[date]) dateCounts[date] = {};
        dateCounts[date][statusId] = (dateCounts[date][statusId] || 0) + 1;
      });
    });

    return (
      <div className="adjust-table">
        <div className="adjust-row header-row">
          <div className="date-cell">日程</div>
          <div className="status-summary-cell">回答</div>
        </div>
        {candidateDates.map(date => {
          const parts = date.split(".");
          const monthDay = parts.length === 3 ? `${parts[1]}/${parts[2]}` : date;
          const dayStr = getDayOfWeek(date, true);
          const counts = dateCounts[date] || {};

          return (
            <div key={date} className="adjust-row">
              <div className="date-cell">
                <span className="date-part">{monthDay}</span>
                <span className="day-part">({dayStr})</span>
              </div>
              <div className="status-summary-cell">
                {adjustStatuses.map(status => {
                  const count = counts[status.id] || 0;
                  return count > 0 ? (
                    <a
                      key={status.id}
                      href="#"
                      className={`status-count status-${status.name}`}
                      onClick={e => {
                        e.preventDefault();
                        const uids = adjustAnswers
                          .filter(a => (a.answers || {})[date] === status.id)
                          .map(a => a.uid);
                        const [, m, d] = date.split(".");
                        showUsersModal(`${m}/${d}(${dayStr}) ${status.name}の人`, uids);
                      }}
                    >
                      {status.name}{count}
                    </a>
                  ) : (
                    <span key={status.id} className={`status-count status-count-zero status-${status.name}`}>
                      {status.name}{count}
                    </span>
                  );
                })}
                {localUnansweredUids.length > 0 ? (
                  <a
                    href="#"
                    className="status-count status-unanswered"
                    onClick={e => {
                      e.preventDefault();
                      const [, m, d] = date.split(".");
                      showUsersModal(`${m}/${d}(${dayStr}) 未回答の人`, localUnansweredUids);
                    }}
                  >
                    未{localUnansweredUids.length}
                  </a>
                ) : (
                  <span className="status-count status-count-zero status-unanswered">
                    未{localUnansweredUids.length}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  // ---- Attendance blocks (attendance type) ----

  const renderAttendanceBlocks = (customAnswers?: EventAttendanceAnswer[]) => {
    const attAnswers = customAnswers || (attendanceAnswersProp || []);
    const answeredAttUids = attAnswers.map(a => a.uid);
    const localUnansweredUids = allUserUids.filter(u => !answeredAttUids.includes(u));

    return (
      <>
        {attendanceStatuses.map(status => {
          const filtered = attAnswers.filter(a => a.status === status.id);
          const grouped: Record<string, User[]> = {};
          filtered.forEach(a => {
            const user = usersMap[a.uid];
            const sectionId = user?.sectionId || "unknown";
            if (!grouped[sectionId]) grouped[sectionId] = [];
            grouped[sectionId].push(user || { id: a.uid, displayName: "退会済みユーザ", pictureUrl: "" });
          });

          const sortedSections = Object.keys(sectionsMap).sort().filter(sid => grouped[sid]);

          return (
            <div key={status.id} className="attendance-status-block">
              <h3><i className="fa-solid fa-users" style={{ marginRight: "0.5rem" }} />{status.name}{filtered.length > 0 ? ` (${filtered.length}人)` : ""}</h3>
              <div className="status-content">
                {filtered.length === 0 ? (
                  <p className="no-user">該当者なし</p>
                ) : (
                  sortedSections.map(sectionId => {
                    const users = grouped[sectionId];
                    if (!users) return null;
                    const sectionName = sectionsMap[sectionId] || "❓未設定";
                    return (
                      <div key={sectionId} className="attendance-section-group">
                        <h4>{sectionName} ({users.length}人)</h4>
                        <div className="attendance-users">
                          {users.map((u, i) => (
                            <div key={u.id || i} className="attendance-user small-user">
                              <img
                                src={u.pictureUrl || globalLineDefaultImage}
                                alt={u.displayName || ""}
                                onError={(e) => { e.currentTarget.src = globalLineDefaultImage; }}
                              />
                              <span>{u.displayName || "退会済み"}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
        {localUnansweredUids.length > 0 && (
          <button
            type="button"
            id="unanswered-button"
            onClick={() => showUsersModal("出欠 未回答者", localUnansweredUids)}
          >
            未回答者を見る
          </button>
        )}
      </>
    );
  };

  // ---- Answer menu slot ----

  const answerMenuSlot = (
    <>
      <button
        type="button"
        className="save-button"
        onClick={() => {
          showSpinner();
          const path = isSchedule
            ? `/event/adjust-answer?eventId=${eventId}`
            : `/event/attendance-answer?eventId=${eventId}`;
          router.push(path);
        }}
      >
        {myAnswerExists ? "回答を修正する" : "回答する"}
      </button>
      {myAnswerExists && (
        <button type="button" className="delete-button" onClick={handleDeleteMyAnswer}>
          回答を取り消す
        </button>
      )}
    </>
  );

  return (
    <BaseLayout>
      <AnswerConfirmLayout
        name="イベント"
        icon="fa-solid fa-calendar-days"
        basePath="/event"
        dataId={eventId}
        featureIdKey="eventId"
        answerStatus={answerStatus}
        answerStatusText={answerStatusText}
        isActive={isActive}
        onDelete={handleDelete}
        answerMenuSlot={answerMenuSlot}
      >
        {/* 日付 */}
        <div className="form-group">
          <label className="label-title">
            {isSchedule ? "候補日" : "日付"}
          </label>
          <div className="label-value">
            {isSchedule ? (
              <div>
                {(event.candidateDates || []).map(d => (
                  <div key={d}>{getDayOfWeek(d)}</div>
                ))}
              </div>
            ) : (
              <span>{event.date ? getDayOfWeek(event.date) : "未設定"}</span>
            )}
          </div>
        </div>

        {/* 受付期間（日程調整のみ） */}
        {isSchedule && (
          <DisplayField label="日程調整受付期間">
            {event.acceptStartDate || event.acceptEndDate
              ? `${getDayOfWeek(event.acceptStartDate || "")} ～ ${getDayOfWeek(event.acceptEndDate || "")}`
              : "未設定"}
          </DisplayField>
        )}

        {/* タイトル */}
        <DisplayField label="タイトル">{event.title}</DisplayField>

        {/* LINE通知予定日（イベント管理者のみ表示） */}
        {isAdmin && notificationSchedule && (
          <NotificationScheduleCard
            items={notificationSchedule}
            showSettingsLink={Boolean(userData?.isSystemAdmin)}
          />
        )}

        {/* 場所・アクセス情報ブロック */}
        <div className={styles.locationBlock}>
          <div className={styles.locationHeader}>
            <span className={styles.locationTitle}>
              <i className="fa-solid fa-map-location-dot" /> 場所・アクセス情報
            </span>
          </div>

          <div className={styles.locationFields}>
            {/* 都道府県 & 市区町村 */}
            <div className={styles.row}>
              <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                <label className="label-title">都道府県</label>
                <div className="label-value">{prefectureName || "未設定"}</div>
              </div>

              <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                <label className="label-title">市区町村</label>
                <div className="label-value">{municipalityName || "未設定"}</div>
              </div>
            </div>

            {/* 場所名 */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="label-title">場所名</label>
              <div className="label-value">
                {event.website ? (
                  <a href={event.website} target="_blank" rel="noopener noreferrer">
                    {event.placeName || event.website}
                  </a>
                ) : (
                  event.placeName || "未設定"
                )}
              </div>
            </div>

            {/* 施設利用時間 */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="label-title">施設利用時間</label>
              <div className="label-value">
                {event.rentTimeRanges && event.rentTimeRanges.length > 0 ? (
                  <div className={styles.rentTimeList}>
                    {event.rentTimeRanges.map((range, idx) => (
                      <span key={idx} className={styles.rentTimeBadge}>
                        <i className="fa-solid fa-clock" />
                        {range.startTime} ～ {range.endTime}
                      </span>
                    ))}
                  </div>
                ) : (
                  "未設定"
                )}
              </div>
            </div>

            {/* Google Map */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="label-title">Google Map</label>
              <div className="label-value">
                {event.googleMap ? (
                  <a href={event.googleMap} target="_blank" rel="noopener noreferrer">
                    Google Mapで見る
                  </a>
                ) : (
                  "未設定"
                )}
              </div>
            </div>

            {/* 交通アクセス */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="label-title">交通アクセス・駐車場情報</label>
              <div className="label-value">
                {event.access ? (
                  /^https?:\/\//.test(event.access) ? (
                    <a href={event.access} target="_blank" rel="noopener noreferrer">{event.access}</a>
                  ) : (
                    <span style={{ whiteSpace: "pre-wrap" }}>{event.access}</span>
                  )
                ) : (
                  "未設定"
                )}
              </div>
            </div>

            {/* 会場押さえ状況 */}
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="label-title">会場押さえ状況</label>
              <div className="label-value">
                {event.isVenueReserved ? (
                  <span className={styles.reservedBadge}>
                    <i className="fa-solid fa-circle-check" /> 押さえ済み
                  </span>
                ) : (
                  <span className={styles.notReservedBadge}>
                    <i className="fa-solid fa-circle-minus" /> 未押さえ
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* YouTube */}
        <DisplayField label="YouTube">
          {event.youtubeUrl ? (
            <>
              <div
                className="youtube-display-area"
                dangerouslySetInnerHTML={{ __html: buildYouTubeHtml(event.youtubeUrl) }}
              />
              {event.youtubeTimestamps && event.youtubeTimestamps.length > 0 && (
                <div className="youtube-timestamps" style={{ marginTop: "12px" }}>
                  <h4 style={{ fontSize: "14px", marginBottom: "8px", color: "#666" }}>タイムスタンプ</h4>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                    {event.youtubeTimestamps.map((t, idx) => {
                      const seconds = timestampToSeconds(t.time);
                      const videoId = extractYouTubeId(event.youtubeUrl!);
                      const timeUrl = `https://www.youtube.com/watch?v=${videoId}&t=${seconds}s`;
                      return (
                        <a
                          key={idx}
                          href={timeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="timestamp-link"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            padding: "6px 12px",
                            background: "#f0f0f0",
                            borderRadius: "16px",
                            fontSize: "13px",
                            color: "#333",
                            textDecoration: "none",
                            border: "1px solid #ddd"
                          }}
                        >
                          <i className="fa-brands fa-youtube" style={{ color: "red" }} />
                          <strong>{t.time}</strong>
                          <span>{t.comment}</span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            "未設定"
          )}
        </DisplayField>

        {/* セットリスト */}
        <div className="form-group">
          <SetlistConfirm
            setlist={event.setlist || []}
            scoresMap={scoresMap}
          />
        </div>

        {/* 譜割 */}
        {event.allowAssign && (
          <div className="form-group">
            <label className="label-title">譜割</label>
            <div className="label-value">
              <a href={`/assign/confirm?eventId=${eventId}`} target="_blank" rel="noopener noreferrer">
                譜割りを見る
              </a>
            </div>
          </div>
        )}

        {/* 対象の本番イベント（譜割り登録を受け付けないイベント用：本番のセトリ・譜割りを別モーダル表示） */}
        {!event.allowAssign && linkedPerformanceEvents && linkedPerformanceEvents.length > 0 && (
          <div className="form-group">
            <label className="label-title">対象の本番イベント（セトリ・譜割り）</label>
            <div className={styles.linkedPerformanceList}>
              {linkedPerformanceEvents.map(perf => {
                const songCount = Array.from(
                  new Set((perf.event.setlist || []).flatMap(g => g.songIds || []).filter(Boolean))
                ).length;
                return (
                  <div key={perf.event.id} className={styles.linkedPerformanceCard}>
                    <div className={styles.linkedPerformanceInfo}>
                      <div className={styles.linkedPerformanceMeta}>
                        <span className={styles.linkedPerformanceDate}>
                          <i className="fa-regular fa-calendar" />{" "}
                          {perf.event.date ? getDayOfWeek(perf.event.date) : "日付未定"}
                        </span>
                        <span className={styles.linkedPerformanceSongBadge}>{songCount}曲</span>
                      </div>
                      <div className={styles.linkedPerformanceTitle}>{perf.event.title}</div>
                    </div>
                    <button
                      type="button"
                      className={styles.linkedPerformanceOpenBtn}
                      onClick={() => setPerformanceModalEventId(perf.event.id)}
                    >
                      <i className="fa-solid fa-music" /> セトリ・譜割りを見る
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* タイムスケジュール */}
        <DisplayField label="タイムスケジュール" preWrap>{event.schedule || ""}</DisplayField>

        {/* 服装 */}
        <DisplayField label="服装" preWrap>{event.dress || ""}</DisplayField>

        {/* 個人で持ってくるもの */}
        <DisplayField label="個人で持ってくるもの" preWrap>{event.bring || ""}</DisplayField>

        {/* 施設に借りるもの */}
        <DisplayField label="施設に借りるもの" preWrap>{event.rent || ""}</DisplayField>

        {/* 楽器構成 */}
        {event.instrumentConfig && Object.keys(event.instrumentConfig).length > 0 && (
          <div className="form-group">
            <label className="label-title">楽器構成</label>
            <div className="label-value">
              {Object.keys(event.instrumentConfig).sort((a, b) => parseInt(a) - parseInt(b)).map(sectionId => {
                const parts = event.instrumentConfig![sectionId];
                const sectionName = sectionsMap[sectionId];
                const partNames = parts.map(p => p.partName).filter(Boolean).join("、");
                if (!sectionName || !partNames) return null;
                return (
                  <div key={sectionId} style={{ marginBottom: "8px" }}>
                    <strong>{sectionName}</strong><br />
                    <span>{partNames}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ソロ・フィーチャー */}
        {(() => {
          const effectiveSoloSections = getEffectiveSoloSections(event);
          const soloAssignmentsMap = buildSoloAssignmentsMap(eventSolos || [], event);
          const hasSolos = effectiveSoloSections.length > 0;
          const hasFeatures = Boolean(event.features && event.features.length > 0);
          if (!hasSolos && !hasFeatures) return null;

          const allSoloFeatureSongIds = new Set([
            ...effectiveSoloSections.map(s => s.songId),
            ...(event.features || []).filter(f => f.songId && f.partName).map(f => f.songId),
          ]);

          if (allSoloFeatureSongIds.size === 0) return null;

          const setlist = event.setlist || [];
          const usedSongIds = new Set<string>();
          const groupedSections: { title: string; songIds: string[] }[] = [];

          if (setlist.length > 0) {
            setlist.forEach((group, idx) => {
              const validSongIdsInGroup: string[] = [];
              (group.songIds || []).forEach(id => {
                if (allSoloFeatureSongIds.has(id)) {
                  validSongIdsInGroup.push(id);
                  usedSongIds.add(id);
                }
              });
              if (validSongIdsInGroup.length > 0) {
                groupedSections.push({
                  title: group.title?.trim() || `Set ${idx + 1}`,
                  songIds: validSongIdsInGroup,
                });
              }
            });
          }

          const remainingSongIds = Array.from(allSoloFeatureSongIds).filter(id => !usedSongIds.has(id));
          if (remainingSongIds.length > 0) {
            groupedSections.push({
              title: setlist.length > 0 ? "その他" : "",
              songIds: remainingSongIds,
            });
          }

          if (groupedSections.length === 0) return null;

          return (
            <div className="form-group">
              <label className="label-title">ソロ・フィーチャー</label>
              <div className="label-value">
                <div className={styles.soloFeatureContainer}>
                  {groupedSections.map((section, sIdx) => (
                    <div key={sIdx} className={styles.groupSection}>
                      {section.title && (
                        <h4 className={styles.groupHeading}>{section.title}</h4>
                      )}
                      <div className={styles.songList}>
                        {section.songIds.map(songId => {
                          const score = scoresMap[songId];
                          const songName = score?.abbreviation || score?.title || "曲名不明";
                          const songSoloSections = effectiveSoloSections.filter(s => s.songId === songId);
                          const songFeatures = (event.features || []).filter(f => f.songId === songId && f.partName);

                          const soloLabels = songSoloSections.map(s => {
                            const secName = sectionsMap[s.sectionId] || s.sectionId;
                            const count = normalizeSoloCount(s.count);
                            const assignedParts = soloAssignmentsMap[`${songId}__${s.sectionId}`] || [];
                            const countSuffix = count > 1 ? ` ×${count}` : "";
                            if (assignedParts.length > 0) {
                              const remaining = Math.max(0, count - assignedParts.length);
                              const detail = remaining > 0
                                ? `${assignedParts.join(", ")} / 未定${remaining}`
                                : assignedParts.join(", ");
                              return `${secName}${countSuffix} (${detail})`;
                            }
                            return `${secName}${countSuffix}`;
                          });
                          const soloParts = soloLabels.join(", ");
                          const featParts = Array.from(new Set(songFeatures.map(f => f.partName.trim()))).join(", ");

                          return (
                            <div key={songId} className={styles.songRow}>
                              <div className={styles.songName}>
                                <i className="fa-solid fa-music" />
                                <span>{songName}</span>
                              </div>
                              <div className={styles.badgesWrapper}>
                                {soloParts && (
                                  <span className={styles.soloBadge}>
                                    <span className={styles.soloBadgeLabel}>Solo:</span>
                                    <span>{soloParts}</span>
                                  </span>
                                )}
                                {featParts && (
                                  <span className={styles.featBadge}>
                                    <span className={styles.featBadgeLabel}>Feat:</span>
                                    <span>{featParts}</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })()}

        {/* 回答状況 */}
        <div className="form-group">
          <label className="label-title">{isSchedule ? "日程調整" : "出欠"}</label>
          <div>
            <span className="answer-count-summary">
              回答{answers.length}人 (未回答{unansweredUids.length}人)
            </span>
            {isSchedule ? renderAdjustTable() : renderAttendanceBlocks()}

            {/* サブ回答状況の表示 */}
            {isSchedule && attendanceAnswersProp && attendanceAnswersProp.length > 0 && (
              <div style={{ marginTop: "1.5rem", paddingTop: "1.5rem", borderTop: "1px dashed #cbd5e1" }}>
                <h4 style={{ fontSize: "0.95rem", color: "#475569", marginBottom: "8px", fontWeight: "bold" }}>
                  <i className="fa-solid fa-users" style={{ marginRight: "0.5rem" }} />出欠回答（登録済みデータ）
                </h4>
                <span className="answer-count-summary">
                  回答{attendanceAnswersProp.length}人 (未回答{allUserUids.length - attendanceAnswersProp.length}人)
                </span>
                {renderAttendanceBlocks(attendanceAnswersProp)}
              </div>
            )}
            {!isSchedule && adjustAnswersProp && adjustAnswersProp.length > 0 && (
              <div style={{ marginTop: "1.5rem", paddingTop: "1.5rem", borderTop: "1px dashed #cbd5e1" }}>
                <h4 style={{ fontSize: "0.95rem", color: "#475569", marginBottom: "8px", fontWeight: "bold" }}>
                  <i className="fa-solid fa-calendar-days" style={{ marginRight: "0.5rem" }} />日程調整回答（登録済みデータ）
                </h4>
                <span className="answer-count-summary">
                  回答{adjustAnswersProp.length}人 (未回答{allUserUids.length - adjustAnswersProp.length}人)
                </span>
                {renderAdjustTable(adjustAnswersProp)}
              </div>
            )}
          </div>
        </div>

        {/* 回答時コメント */}
        {(() => {
          const allComments = [
            ...attendanceAnswersProp.map(a => ({ ...a, type: "attendance" as const })),
            ...adjustAnswersProp.map(a => ({ ...a, type: "adjust" as const }))
          ].filter(a => a.comment && a.comment.trim() !== "");

          if (allComments.length === 0) return null;

          return (
            <div className="form-group" style={{ marginTop: "1.5rem" }}>
              <label className="label-title">回答時コメント</label>
              <div
                className="comments-block"
                style={{
                  backgroundColor: "#f8fafc",
                  padding: "16px",
                  borderRadius: "12px",
                  border: "1px solid #e2e8f0",
                  maxHeight: "300px",
                  overflowY: "auto",
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px"
                }}
              >
                {allComments.map(a => {
                  const user = usersMap[a.uid];
                  const userName = user?.displayName || "不明";
                  const userPic = user?.pictureUrl || globalLineDefaultImage;
                  return (
                    <div key={a.id} style={{ display: "flex", gap: "12px", borderBottom: "1px solid #f1f5f9", paddingBottom: "12px" }}>
                      <img
                        src={userPic}
                        alt={userName}
                        style={{ width: "32px", height: "32px", borderRadius: "50%", objectFit: "cover", flexShrink: 0 }}
                        onError={(e) => { e.currentTarget.src = globalLineDefaultImage; }}
                      />
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: "bold", fontSize: "14px", color: "#334155", display: "flex", gap: "8px", alignItems: "center" }}>
                          <span>{userName}</span>
                          <span style={{ fontSize: "11px", padding: "2px 6px", borderRadius: "4px", backgroundColor: "#f1f5f9", color: "#475569", fontWeight: "normal" }}>
                            {a.type === "attendance" ? "出欠回答" : "日程調整"}
                          </span>
                          {a.type === "attendance" && (() => {
                            const attAns = a as EventAttendanceAnswer;
                            const status = attendanceStatuses.find(s => s.id === attAns.status);
                            return status ? (
                              <span style={{ fontSize: "11px", padding: "2px 6px", borderRadius: "4px", backgroundColor: "#e2e8f0", color: "#1e293b", fontWeight: "normal" }}>
                                {status.name}
                              </span>
                            ) : null;
                          })()}
                        </div>
                        <div style={{ fontSize: "14px", color: "#475569", marginTop: "4px", whiteSpace: "pre-wrap" }}>
                          {a.comment}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* 録音・録画（録音・録画機能との紐づけ） */}
        <div className="form-group">
          <label className="label-title">録音・録画</label>
          <div id="event-recordings-container">
            {recordings.length === 0 ? (
              <p className="no-user">紐づけられた録音・録画はありません。</p>
            ) : (
              <ul className={styles.recordingCardList}>
                {recordings.map((rec) => {
                  const canUnlink = canManageAnyRecording || rec.createdBy === uid;
                  const fileCount = rec.files?.length || 0;
                  const ytCount = rec.youtubeUrls?.length || 0;
                  const linkCount = rec.links?.length || 0;
                  const badgeClass =
                    rec.category === "audio"
                      ? styles.recBadgeAudio
                      : rec.category === "video"
                      ? styles.recBadgeVideo
                      : styles.recBadgeOther;

                  return (
                    <li key={rec.id} className={styles.recordingCardItem}>
                      <Link
                        prefetch={false}
                        href={`/recording/confirm?recordingId=${rec.id}`}
                        className={styles.recordingCardLink}
                      >
                        <div className={styles.recordingCardTop}>
                          <span className={`${styles.recBadge} ${badgeClass}`}>
                            {getRecordingCategoryLabel(rec.category)}
                          </span>
                          <span className={styles.recordingCardTitle}>{rec.title || "無題"}</span>
                        </div>
                        <div className={styles.recordingCardMeta}>
                          {rec.date && (
                            <span className={styles.recMetaItem}>
                              <i className="fa-regular fa-calendar" /> {rec.date}
                            </span>
                          )}
                          <span className={styles.recMetaItem}>
                            <i className="fa-solid fa-user" /> {rec.createdByName || "メンバー"}
                          </span>
                          <span className={styles.recSourceChips}>
                            {fileCount > 0 && (
                              <span className={styles.recChipFile}>
                                <i className="fa-solid fa-file-audio" /> {fileCount}
                              </span>
                            )}
                            {ytCount > 0 && (
                              <span className={styles.recChipYoutube}>
                                <i className="fa-brands fa-youtube" /> {ytCount}
                              </span>
                            )}
                            {linkCount > 0 && (
                              <span className={styles.recChipLink}>
                                <i className="fa-solid fa-link" /> {linkCount}
                              </span>
                            )}
                          </span>
                        </div>
                      </Link>
                      {canUnlink && (
                        <button
                          type="button"
                          className={styles.unlinkRecordingBtn}
                          onClick={() => handleUnlinkRecording(rec)}
                          title="このイベントとの紐づけを解除"
                          aria-label={`${rec.title}の紐づけを解除`}
                        >
                          <i className="fa-solid fa-link-slash" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className={styles.recordingActionsRow}>
              <button
                type="button"
                className={styles.addRecordingBtn}
                onClick={handleOpenLinkRecordingModal}
              >
                <i className="fa-solid fa-link" /> 既存の録音・録画を紐づける
              </button>
              <Link
                prefetch={false}
                href={`/recording/edit?mode=new&eventId=${eventId}`}
                className={styles.newRecordingBtn}
              >
                <i className="fa-solid fa-plus" /> 新規登録して紐づける
              </Link>
            </div>
          </div>
        </div>

        <DisplayField label="その他" preWrap>{event.other || ""}</DisplayField>

        {modalOpen && (
          <Modal
            onClose={() => setModalOpen(false)}
            title={modalTitle}
          >
            {modalContent}
          </Modal>
        )}

        {recordingModalOpen && (
          <Modal
            onClose={() => setRecordingModalOpen(false)}
            title="録音・録画を紐づける"
          >
            <div className={styles.linkModalBody}>
              <input
                type="text"
                className={styles.linkModalSearch}
                value={recordingSearch}
                onChange={(e) => setRecordingSearch(e.target.value)}
                placeholder="タイトル・収録日・登録者で検索..."
              />

              {linkableRecordings.length === 0 ? (
                <div className={styles.linkModalEmpty}>
                  <p>紐づけ可能な録音・録画がありません。</p>
                </div>
              ) : (
                <ul className={styles.linkModalList}>
                  {linkableRecordings.map((rec) => {
                    const badgeClass =
                      rec.category === "audio"
                        ? styles.recBadgeAudio
                        : rec.category === "video"
                        ? styles.recBadgeVideo
                        : styles.recBadgeOther;

                    return (
                      <li key={rec.id} className={styles.linkModalItem}>
                        <div className={styles.linkModalInfo}>
                          <div className={styles.recordingCardTop}>
                            <span className={`${styles.recBadge} ${badgeClass}`}>
                              {getRecordingCategoryLabel(rec.category)}
                            </span>
                            <span className={styles.recordingCardTitle}>{rec.title || "無題"}</span>
                          </div>
                          <div className={styles.recordingCardMeta}>
                            {rec.date && <span>{rec.date}</span>}
                            <span>by {rec.createdByName || "メンバー"}</span>
                            {rec.eventId && (
                              <span className={styles.otherEventTag}>
                                別イベント紐づけ済: {rec.eventTitle || "あり"}
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          className={styles.linkSelectBtn}
                          onClick={() => handleLinkRecording(rec)}
                        >
                          紐づける
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className={styles.linkModalFooter}>
                <Link
                  prefetch={false}
                  href={`/recording/edit?mode=new&eventId=${eventId}`}
                  className={styles.linkModalCreateLink}
                >
                  <i className="fa-solid fa-plus" /> 新しく録音・録画を登録して紐づける
                </Link>
              </div>
            </div>
          </Modal>
        )}
        {performanceModalEventId && linkedPerformanceEvents && linkedPerformanceEvents.length > 0 && (
          <PerformanceAssignModal
            isOpen={Boolean(performanceModalEventId)}
            onClose={() => setPerformanceModalEventId(null)}
            performances={linkedPerformanceEvents}
            initialEventId={performanceModalEventId}
            sectionsMap={sectionsMap}
            instrumentsMap={instrumentsMap || {}}
            scoresMap={scoresMap}
            usersMap={usersMap}
            currentUserId={uid}
            currentUserSectionId={uid ? usersMap[uid]?.sectionId || userData?.sectionId : userData?.sectionId}
          />
        )}
      </AnswerConfirmLayout>
    </BaseLayout>
  );
}
