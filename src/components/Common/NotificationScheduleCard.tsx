"use client";

import React from "react";
import Link from "next/link";
import { ScheduledNotificationItem } from "@/src/features/app-settings/lib/notification-schedule";
import styles from "./NotificationScheduleCard.module.css";

interface NotificationScheduleCardProps {
  items: ScheduledNotificationItem[];
  showSettingsLink?: boolean;
}

export function NotificationScheduleCard({
  items,
  showSettingsLink = false,
}: NotificationScheduleCardProps) {
  return (
    <section className={styles.wrapper} aria-label="LINE通知予定日（管理者専用）">
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <i className={`fa-solid fa-bell ${styles.icon}`} aria-hidden="true" />
          <h3 className={styles.title}>LINE通知予定日</h3>
          <span className={styles.adminOnlyBadge}>管理者のみ表示</span>
        </div>
        {showSettingsLink && (
          <Link prefetch={false} href="/app-settings" className={styles.settingsLink}>
            <i className="fa-solid fa-gear" aria-hidden="true" /> 設定を変更
          </Link>
        )}
      </div>

      {items.length === 0 ? (
        <p className={styles.emptyText}>
          通知予定日はありません（対象の日付・受付期間が未設定です）。
        </p>
      ) : (
        <ul className={styles.list}>
          {items.map(item => (
            <li
              key={item.id}
              className={`${styles.item} ${item.status === "past" ? styles.itemPast : ""}`}
            >
              <div className={styles.topRow}>
                <span className={styles.dateText}>
                  {item.date}
                  {item.weekday && <span className={styles.weekday}>({item.weekday})</span>}
                </span>
                <div className={styles.badges}>
                  <span
                    className={
                      item.channel === "group" ? styles.groupBadge : styles.personalBadge
                    }
                  >
                    {item.channel === "group" ? "全体LINE" : "個人LINE"}
                  </span>
                  <span
                    className={
                      item.status === "today"
                        ? styles.statusToday
                        : item.status === "upcoming"
                        ? styles.statusUpcoming
                        : styles.statusPast
                    }
                  >
                    {item.status === "today"
                      ? "本日予定"
                      : item.status === "upcoming"
                      ? "予定"
                      : "経過"}
                  </span>
                </div>
              </div>
              <div className={styles.detailRow}>
                <span className={styles.label}>{item.label}</span>
                <span className={styles.meta}>
                  {item.timingNote}・{item.targetAudience}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
