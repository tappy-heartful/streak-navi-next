import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/src/lib/firebase-admin";
import { replyLineMessage, verifyLineSignature } from "@/src/lib/line";
import { format } from "@/src/lib/functions";
import {
  buildAttendanceReplyText,
  parseAttendancePostbackData,
} from "@/src/features/cron/lib/line-attendance-card";

export const dynamic = "force-dynamic";

const BASE_URL = (process.env.NEXT_PUBLIC_BASE_URL || "https://streak-navi.vercel.app").replace(/\/+$/, "");

interface LineWebhookEvent {
  type?: string;
  replyToken?: string;
  source?: {
    type?: string;
    userId?: string;
  };
  postback?: {
    data?: string;
  };
}

/**
 * POST /api/line/webhook
 * LINE Messaging API（個別通知BOT）からの Webhook を受信し、
 * イベント出欠カード（Flex Message Postback）のタップ回答を Firestore へ即時反映する
 */
export async function POST(req: NextRequest) {
  try {
    const channelSecret = process.env.LINE_INDIV_CHANNEL_SECRET;
    if (!channelSecret) {
      console.error("[LINE Webhook] LINE_INDIV_CHANNEL_SECRET is not configured.");
      return NextResponse.json(
        { error: "LINE_INDIV_CHANNEL_SECRET is not configured" },
        { status: 500 }
      );
    }

    const rawBody = await req.text();
    const signature = req.headers.get("x-line-signature");

    if (!verifyLineSignature(rawBody, signature, channelSecret)) {
      console.warn("[LINE Webhook] Invalid signature.");
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    let payload: { events?: LineWebhookEvent[] };
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const events = Array.isArray(payload.events) ? payload.events : [];
    // LINE Developers Console の「検証」ボタンは空配列を送るため即 200 を返す
    if (events.length === 0) {
      return NextResponse.json({ ok: true });
    }

    const todayStr = format(new Date(), "yyyy.MM.dd");

    for (const event of events) {
      if (event.type !== "postback" || !event.postback?.data) continue;

      const parsed = parseAttendancePostbackData(event.postback.data);
      if (!parsed) continue;

      const lineUserId = event.source?.userId;
      const replyToken = event.replyToken;

      if (!lineUserId) continue;

      // 1. lineMessagingIds から Firebase UID を逆引き
      const msgSnap = await adminDb
        .collection("lineMessagingIds")
        .where("lineUid", "==", lineUserId)
        .limit(1)
        .get();

      if (msgSnap.empty) {
        if (replyToken) {
          await replyLineMessage(replyToken, [
            {
              type: "text",
              text:
                `アカウント連携が見つかりませんでした。\n` +
                `お手数ですが Streak Navi へ一度ログインのうえ回答してください。\n${BASE_URL}`,
            },
          ]);
        }
        continue;
      }

      const uid = msgSnap.docs[0].id;
      const { eventId, statusId } = parsed;
      const eventUrl = `${BASE_URL}/event/confirm?eventId=${encodeURIComponent(eventId)}`;

      // 2. イベント・出欠ステータス・既存回答を並列取得
      const answerDocRef = adminDb.collection("eventAttendanceAnswers").doc(`${eventId}_${uid}`);
      const [eventDoc, statusDoc, existingAnswerDoc, userDoc] = await Promise.all([
        adminDb.collection("events").doc(eventId).get(),
        adminDb.collection("attendanceStatuses").doc(statusId).get(),
        answerDocRef.get(),
        adminDb.collection("users").doc(uid).get(),
      ]);

      if (!eventDoc.exists) {
        if (replyToken) {
          await replyLineMessage(replyToken, [
            { type: "text", text: "対象のイベントが見つかりませんでした（削除された可能性があります）。" },
          ]);
        }
        continue;
      }

      const eventData = eventDoc.data() || {};
      const eventTitle = (eventData.title as string) || "イベント";
      const eventDate = (eventData.date as string) || "";

      // 終了済みイベントは回答変更をガード
      if (eventDate && eventDate < todayStr) {
        if (replyToken) {
          await replyLineMessage(replyToken, [
            {
              type: "text",
              text: `「${eventTitle}」（${eventDate}）はすでに終了しているため、出欠を変更できません。`,
            },
          ]);
        }
        continue;
      }

      if (!statusDoc.exists) {
        if (replyToken) {
          await replyLineMessage(replyToken, [
            { type: "text", text: "出欠ステータスの取得に失敗しました。Web画面から回答してください。\n" + eventUrl },
          ]);
        }
        continue;
      }

      const statusName = (statusDoc.data()?.name as string) || statusId;
      const isUpdate = existingAnswerDoc.exists;
      const existingComment = existingAnswerDoc.exists
        ? ((existingAnswerDoc.data()?.comment as string) ?? "")
        : "";

      // 3. Firestore へ出欠回答を保存（既存コメントがある場合は保持）
      await answerDocRef.set(
        {
          eventId,
          uid,
          status: statusId,
          comment: existingComment,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      // 監査ログ記録
      try {
        const userName = (userDoc.data()?.displayName as string) || "";
        await adminDb.collection("logs").add({
          uid,
          userName,
          dataId: eventId,
          action: `LINEカード出欠回答（${statusName}）`,
          status: "success",
          createdAt: FieldValue.serverTimestamp(),
        });
      } catch (logErr) {
        console.warn("[LINE Webhook] Failed to write audit log:", logErr);
      }

      // 4. Reply API（0通消費）で回答完了を即時通知
      if (replyToken) {
        const replyText = buildAttendanceReplyText({
          title: eventTitle,
          date: eventDate,
          statusName,
          isUpdate,
          eventUrl,
        });
        await replyLineMessage(replyToken, [{ type: "text", text: replyText }]);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[LINE Webhook] Unexpected error:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
