"use client";

import { useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { auth } from "@/src/lib/firebase";
import { useAuth } from "@/src/contexts/AuthContext";
import { useBreadcrumb } from "@/src/contexts/BreadcrumbContext";
import {
  clearAllAppSession,
  globalLineDefaultImage,
  isTest,
  showSpinner,
  hideSpinner,
  showDialog,
  writeLog,
} from "@/src/lib/functions";
import React from "react";

export default function Header() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, userData, loading } = useAuth();

  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { items } = useBreadcrumb();
  const noLayoutPaths = ["/home", "/login", "/callback", "/agreement"];
  const isNoHome = noLayoutPaths.includes(pathname);

  // メニューを表示しないページ
  if (["/login", "/callback", "/agreement", "/about"].includes(pathname)) return null;

  const displayName = userData?.displayName || "ゲスト";
  const pictureUrl = userData?.pictureUrl || globalLineDefaultImage;
  const uid = user?.uid || "";

  // メニュー操作用
  const toggleMenu = () => setIsMenuOpen(!isMenuOpen);
  const closeMenu = () => setIsMenuOpen(false);

  const handleLogout = async () => {
    try {
      showSpinner();
      await auth.signOut();
      clearAllAppSession();
      router.push("/login");
    } catch (error) {
      console.error("Logout Error:", error);
      await writeLog({ dataId: uid, action: "ログアウト", status: "error", errorDetail: { message: (error as Error).message } });
      await showDialog("ログアウトに失敗しました", true);
    } finally {
      hideSpinner();
      closeMenu();
    }
  };

  const handleShare = () => {
    const url = window.location.href;
    if (navigator.share) {
      navigator.share({ title: document.title, url }).catch(async (error) => {
        console.error(error);
        await writeLog({ dataId: uid, action: "シェア", status: "error", errorDetail: { message: (error as Error).message } });
      });
    } else {
      navigator.clipboard.writeText(url)
        .then(() => showDialog("URLをコピーしました", true))
        .catch(async (error) => {
          console.error(error);
          await writeLog({ dataId: uid, action: "URLコピー", status: "error", errorDetail: { message: (error as Error).message } });
        });
    }
  };

  const handleRefresh = () => {
    showSpinner();
    router.refresh();
    // 少し待ってからスピナーを消す
    setTimeout(() => {
      hideSpinner();
    }, 800);
  };

  // メニュー用リンクコンポーネント
  const menuLink = (href: string, label: string, icon?: string) => (
    <Link prefetch={false} href={href} onClick={closeMenu}>
      {icon && <i className={icon}></i>} {label}
    </Link>
  );

  return (
    <>
      <header className="site-header">
        <div className="header-left">
          <div className="logo-text" onClick={() => {
            if (pathname !== "/home") showSpinner();
            router.push("/home");
          }}>
            Streak <span className="logo-n">{isTest ? "T" : "N"}</span>avi
          </div>
        </div>

        <div className="header-right" onClick={toggleMenu}>
          {!loading && (
            <img
              src={pictureUrl}
              alt="User Icon"
              className="line-icon"
              onError={(e) => { (e.target as HTMLImageElement).src = globalLineDefaultImage; }}
            />
          )}
          <div className="hamburger-menu">
            <i className="fa-solid fa-bars"></i>
          </div>
        </div>

        {/* ✅ 背景を暗くするオーバーレイ: 表示中のみレンダリング & クリックで閉じる */}
        {isMenuOpen && (
          <div
            className="menu-overlay"
            style={{ display: "block", opacity: 1 }} // jQueryのfadeIn相当
            onClick={closeMenu}
          />
        )}

        {/* ✅ スライドメニュー: isMenuOpen に応じて open クラスを付与 */}
        <div className={`slide-menu ${isMenuOpen ? "open" : ""}`}>
          <div className="menu-header">
            <img
              src={pictureUrl}
              className="menu-user-icon"
              alt="user"
              onError={(e) => { (e.target as HTMLImageElement).src = globalLineDefaultImage; }}
              onClick={() => {
                if (uid) {
                  const targetPath = `/user/confirm?uid=${uid}`;
                  if (pathname !== "/user/confirm" || !window.location.search.includes(uid)) {
                    showSpinner();
                  }
                  router.push(targetPath);
                  closeMenu();
                }
              }}
            />
            <div className="menu-user-info">
              <a
                className="menu-user-name"
                onClick={() => {
                  if (uid) {
                    const targetPath = `/user/confirm?uid=${uid}`;
                    if (pathname !== "/user/confirm" || !window.location.search.includes(uid)) {
                      showSpinner();
                    }
                    router.push(targetPath);
                    closeMenu();
                  }
                }}
              >
                {displayName}
              </a>
              <div className="menu-user-actions">
                <span onClick={handleLogout} className="logout-button-small">
                  <i className="fa-solid fa-right-from-bracket"></i> ログアウト
                </span>
              </div>
            </div>
            <div className="close-menu" onClick={closeMenu}>
              <i className="fa-solid fa-xmark"></i>
            </div>
          </div>

          {/* ホーム（別枠） */}
          <div className="slide-menu-section home-menu">
            {menuLink("/home", "ホーム", "fa-solid fa-house")}
          </div>

          {/* よく使う項目（メイン） */}
          <div className="slide-menu-section main-menu">
            {menuLink("/score", "譜面", "fa-solid fa-music")}
            {menuLink("/event", "イベント", "fa-solid fa-calendar-days")}
            {menuLink("/assign", "譜割り", "fa-solid fa-people-group")}
            {menuLink("/recording", "録音・録画", "fa-solid fa-microphone-lines")}
            {menuLink("/expense-apply", "経費申請", "fa-solid fa-file-invoice-dollar")}
          </div>

          <div className="menu-divider">その他のメニュー</div>

          {/* その他の項目（サブ） */}
          <div className="slide-menu-section sub-menu">
            {menuLink("/call", "曲募集", "fa-solid fa-bullhorn")}
            {menuLink("/vote", "投票", "fa-solid fa-check-to-slot")}
            {menuLink("/board", "掲示板", "fa-solid fa-clipboard-list")}
            {menuLink("/issue", "TODO", "fa-solid fa-list-check")}
            {menuLink("/live", "ライブ", "fa-solid fa-guitar")}
            {menuLink("/ticket", "予約者一覧", "fa-solid fa-ticket")}
            {menuLink("/accounting", "バランス会計", "fa-solid fa-scale-balanced")}
            {menuLink("/travel-subsidy", "旅費補助額", "fa-solid fa-train-subway")}
            {userData?.isSystemAdmin && menuLink("/expense-review", "経費審査", "fa-solid fa-clipboard-check")}
            {menuLink("/line-logs", "LINE送信履歴", "fa-solid fa-paper-plane")}
            {menuLink("/media", "メディア", "fa-solid fa-photo-film")}
            {menuLink("/blue-note", "今日の一曲", "fa-solid fa-record-vinyl")}
            {menuLink("/user", "ユーザ", "fa-solid fa-users")}
            {(userData?.isSystemAdmin || userData?.isMasterAdmin) && menuLink("/master", "マスタ管理", "fa-solid fa-sliders")}
            {userData?.isSystemAdmin && menuLink("/app-settings", "アプリ設定", "fa-solid fa-gear")}
          </div>
        </div>
      </header>

      {/* パンくずリスト */}
      <div className="breadcrumb-bar">
        <div id="breadcrumb-container">
          <nav className="breadcrumb">
            {!isNoHome && (
              <Link prefetch={false} href="/home">
                <i className="fa fa-home"></i> ホーム
              </Link>
            )}
            {items.map((item, index) => (
              <React.Fragment key={index}>
                <span className="separator">›</span>
                {item.href ? (
                  <Link prefetch={false} href={item.href}>{item.title}</Link>
                ) : (
                  <span className="current">{item.title}</span>
                )}
              </React.Fragment>
            ))}
          </nav>
        </div>
        <div className="breadcrumb-actions">
          <button id="refresh-button" className="refresh-button" onClick={handleRefresh} title="画面を更新">
            <i className="fas fa-sync-alt"></i>
          </button>
          <button id="share-button" className="share-button" onClick={handleShare} title="共有">
            <i className="fas fa-share-alt"></i>
          </button>
        </div>
      </div>
    </>
  );
}