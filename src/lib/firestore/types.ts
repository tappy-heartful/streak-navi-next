export interface Announcement {
  type: "pending" | "item" | "empty";
  message?: string;
  link?: string;
  label?: string;
}

export interface ScoreFile {
  name: string;
  url: string;
  path: string;
}

export interface Score {
  id: string;
  title: string;
  abbreviation?: string;
  note?: string;
  scoreUrl?: string; // 移行用の旧Google Drive URL（非推奨）
  files?: ScoreFile[];
  genres?: string[];
  referenceTrack?: string;
  youtubeId?: string;
  instrumentConfig?: Record<string, InstrumentPart[]>;
  solos?: InstrumentPart[];
  features?: InstrumentPart[];
  isDispTop?: boolean;
  createdAt?: number;
  updatedAt?: number;
}

export interface ScoreDownloadLog {
  id?: string;
  uid: string;
  userName: string;
  scoreId: string;
  scoreTitle: string;
  fileName: string;
  fileUrl: string;
  date: string; // yyyy.MM.dd
  createdAt?: any;
}

export interface BlueNote {
  id: string;
  title: string;
  youtubeId: string;
  createdBy?: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface Media {
  id: string;
  title: string;
  date: string;
  instagramUrl?: string;
  youtubeUrl?: string;
  driveUrl?: string;
  isDispTop?: boolean;
  createdAt?: number;
  updatedAt?: number;
}

export type Genre = {
  id: string;
  name: string;
};

export interface User {
  id: string;
  displayName?: string;
  pictureUrl?: string;
  sectionId?: string;
  roleId?: string;
  instrumentIds?: string[];
  abbreviation?: string;
  paypayId?: string;
  agreedAt?: number;
  lastLoginAt?: number;
  createdAt?: number;
  updatedAt?: number;
  isSystemAdmin?: boolean;
  isMasterAdmin?: boolean;
  isIssueAdmin?: boolean;
  isLineLogAdmin?: boolean;
  isRecordingAdmin?: boolean;
  realName?: string;
  kurashikiJazzMusicianId?: string;
  kurashikiJazzGuestCount?: number;
  [key: string]: any; // 動的フラグ (e.g. isScoreAdmin)
}

/** users/{uid}/private/location に保存する居住地情報 */
export interface UserLocation {
  prefectureId?: string;
  municipalityId?: string;
}

export interface Section {
  id: string;
  name: string;
  order?: number;
  color?: string;
}

export interface Role {
  id: string;
  name: string;
  order?: number;
}

export interface Instrument {
  id: string;
  name: string;
  sectionId: string;
  order?: number;
}

/** デフォルト楽器構成マスタドキュメント (masters/defaultInstrumentConfig) */
export interface DefaultInstrumentConfigDoc {
  config: Record<string, InstrumentPart[]>;
  updatedAt?: number;
  updatedBy?: string;
}

export interface SecretWord {
  id: string;
  label: string;
  roleField: string;
  word?: string;
}

export interface EventWithSetlist {
  id: string;
  title: string;
  date: string;
  scoreIdsInSetlist: string[];
}

export interface Prefecture {
  id: string;
  name: string;
  order?: number;
}

export interface Municipality {
  id: string;
  name: string;
  prefectureCode: string;
}

export interface Studio {
  id: string;
  prefecture?: string;
  municipality?: string;
  name: string;
  hp?: string;
  map?: string;
  availabilityInfo?: string;
  fee?: string;
  rooms?: string[];
  roomsUrl?: string;
  tel?: string;
  reserve?: string;
  access?: string;
  note?: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface Call {
  id: string;
  title: string;
  description?: string;
  acceptStartDate: string;  // "yyyy.MM.dd"
  acceptEndDate: string;    // "yyyy.MM.dd"
  items: string[];          // 募集ジャンル一覧
  maxSongsPerGenre?: number;
  isAnonymous?: boolean;
  createdBy?: string;
  createdAt?: number;
  updatedAt?: number;
}

export type CallAnswerSong = {
  title: string;
  url?: string;
  scorestatus?: string;
  purchase?: string;
  note?: string;
};

export interface CallAnswer {
  id: string;
  uid: string;
  answers: { [genre: string]: CallAnswerSong[] };
}

export interface ScoreStatus {
  id: string;
  name: string;
}

export interface Board {
  id: string;
  title: string;
  content: string;
  sectionId: string | null;
  files?: { name: string; url: string; path: string }[];
  createdBy?: string;
  createdByName?: string;
  createdAt?: number;
  updatedAt?: number;
}

export type RecordingCategory = "audio" | "video" | "other";

export interface RecordingFile {
  name: string;
  url: string;
  path: string;
  contentType?: string;
  size?: number;
}

export interface RecordingLink {
  title: string;
  url: string;
}

export type RecordingTimestampKind = "song" | "comment" | "other";

export interface RecordingTimestamp {
  time: string;                    // "mm:ss" または "h:mm:ss"
  title: string;                   // 曲名・セクション見出し
  comment?: string;                // 指導コメント・メモ要約（任意）
  kind?: RecordingTimestampKind;   // "song" | "comment" | "other"
  videoIndex?: number;             // 複数YouTube URL登録時の対象インデックス（デフォルト 0）
}

export interface Recording {
  id: string;
  title: string;
  date: string; // "yyyy.MM.dd"
  category: RecordingCategory;
  eventId?: string;
  eventTitle?: string;
  description?: string;
  youtubeUrls?: string[];
  youtubeTimestamps?: RecordingTimestamp[];
  links?: RecordingLink[];
  files?: RecordingFile[];
  createdBy?: string;
  createdByName?: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface VoteChoice {
  name: string;
  link?: string;
  difficulty?: number; // 1-10評価
}

export interface VoteItem {
  name: string;
  link?: string;
  choices: VoteChoice[];
}

export interface Vote {
  id: string;
  name: string;
  description: string;
  descriptionLink?: string;
  acceptStartDate: string;
  acceptEndDate: string;
  isAnonymous?: boolean;
  hideVotes?: boolean;
  createdBy?: string;
  createdAt?: number;
  updatedAt?: number;
  items: VoteItem[];
  type?: "single" | "borda"; // 投票形式 (デフォルトは single)
  bordaConfig?: {
    maxRanks: number;         // 何位まで選べるか
    scoring: "linear" | "weighted"; // linear: 3,2,1 / weighted: 5,3,1
  };
}

export interface VoteAnswer {
  id: string;
  voteId: string;
  uid: string;
  displayName?: string;
  answers: Record<string, string | string[] | null>; // borda の場合は string[]
  updatedAt?: number;
}

// ===== イベント =====

export interface SetlistGroup {
  title: string;
  songIds: string[];
}

export interface InstrumentPart {
  partName: string;
  instrumentId?: string;
}

export interface EventYouTubeTimestamp {
  time: string; // "mm:ss"
  comment: string;
}

export interface EventRentTimeRange {
  startTime: string; // "HH:mm"
  endTime: string;   // "HH:mm"
}

export interface EventSolo {
  songId: string;
  partName: string;
}

/** イベント画面で設定する「どの曲のどのパート(sectionId)にソロがいくつあるか」 */
export interface EventSoloSection {
  songId: string;
  sectionId: string;
  count?: number; // 1曲の中でこのセクションに割り当てられたソロ数（未指定時は1）
}

/** 専用コレクション `eventSolos` に保存する「どの曲のどのパートの何番(partName)がソロを担当するか」 */
export interface SoloAssignment {
  id: string; // `${eventId}_${songId}_${sectionId}`
  eventId: string;
  songId: string;
  sectionId: string;
  partNames: string[];
  updatedAt?: number;
}

export type EventFeature = EventSolo;

export interface Event {
  id: string;
  title: string;
  attendanceType: "schedule" | "attendance";
  date?: string;              // "yyyy.MM.dd" (出欠タイプ)
  candidateDates?: string[];  // "yyyy.MM.dd"[] (日程調整タイプ)
  acceptStartDate?: string;   // "yyyy.MM.dd" (日程調整タイプのみ使用)
  acceptEndDate?: string;     // "yyyy.MM.dd" (日程調整タイプのみ使用)
  placeName?: string;
  prefectureId?: string;
  municipalityId?: string;
  website?: string;
  access?: string;
  googleMap?: string;
  youtubeUrl?: string;
  youtubeTimestamps?: EventYouTubeTimestamp[];
  rentTimeRanges?: EventRentTimeRange[];
  schedule?: string;
  dress?: string;
  bring?: string;
  rent?: string;
  other?: string;
  allowAssign?: boolean;
  /** 譜割り登録を受け付けないイベント（練習など）に紐づける本番イベントID一覧（任意・複数選択可） */
  targetPerformanceEventIds?: string[];
  setlist?: SetlistGroup[];
  instrumentConfig?: Record<string, InstrumentPart[]>;
  soloSections?: EventSoloSection[];
  solos?: EventSolo[];
  features?: EventFeature[];
  isVenueReserved?: boolean;
  createdBy?: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface EventAttendanceAnswer {
  id: string;
  eventId: string;
  uid: string;
  status: string;
  comment?: string;
  updatedAt?: number;
}

export interface EventAdjustAnswer {
  id: string;
  eventId: string;
  uid: string;
  answers: Record<string, string>; // { "yyyy.MM.dd": statusId }
  comment?: string;
  updatedAt?: number;
}

export interface AttendanceStatus {
  id: string;
  name: string;
}

export interface EventAdjustStatus {
  id: string;
  name: string;
}

export interface EventRecording {
  id: string;
  eventId: string;
  uid: string;
  title: string;
  url: string;
  createdAt?: number;
}

// ===== ライブ =====

export interface Live {
  id: string;
  title: string;
  date: string;              // "yyyy.MM.dd"
  open?: string;             // "HH:mm" 開場時間
  start?: string;            // "HH:mm" 開演時間
  venue?: string;
  venueUrl?: string;
  venueGoogleMap?: string;
  advance?: number | string;  // 前売料金
  door?: number | string;     // 当日料金（HP表示用）
  feeAdvance?: number;        // 前売料金（集計用数値）
  feeDoor?: number;           // 当日料金（集計用数値）
  flyerUrl?: string;
  isAcceptReserve?: boolean;
  acceptStartDate?: string;  // "yyyy.MM.dd"
  acceptEndDate?: string;    // "yyyy.MM.dd"
  ticketStock?: number | string;
  totalReserved?: number;    // 予約済み数（集計値）
  maxCompanions?: number | string;
  notes?: string;
  setlist?: SetlistGroup[];
  createdAt?: number;
  updatedAt?: number;
}

export interface LiveCheckIn {
  id: string;
  liveId: string;
  ticketId: string | null;
  reservationNo?: string;
  name?: string;
  type?: string; // "door" = 当日受付, undefined = 予約来場
  createdAt?: number;
}

// ===== チケット・予約 =====

export interface TicketGroup {
  groupName: string;
  companions: string[];
}

export interface Ticket {
  id: string;
  liveId: string;
  uid?: string;
  reservationNo: string;
  resType?: "invite" | string; // "invite" = 招待, その他 = 一般
  representativeName?: string;
  companions?: string[];        // 一般予約の同行者
  groups?: TicketGroup[];       // 招待予約のグループ
  createdAt?: number;
  updatedAt?: number;
}

export interface EnqueteQuestion {
  id: string;
  label: string;
  type: "rating" | "radio" | "textarea" | "text";
  options?: string[];
}

export interface EnqueteAnswer {
  id: string;
  liveId: string;
  common: Record<string, string | number>;
}

// ===== 通知設定 (Notice) =====

export interface NoticeScheduleItem {
  scheduledTime: string; // "HH:mm"
  message: string;
}

export interface NoticeSchedule {
  scheduledDate: string; // "yyyy.MM.dd"
  notifications: NoticeScheduleItem[];
}

export interface Notice {
  id: string;
  relatedType: string;   // "none" | "events" | "votes" | "calls"
  relatedId?: string;
  relatedTitle?: string;
  schedules: NoticeSchedule[];
  activeDate?: string;   // "yyyy.MM.dd" 最初のschedule日付
  createdAt?: number;
  updatedAt?: number;
}

// ===== アプリ設定 (AppSettings) =====

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0:日, 1:月, 2:火, 3:水, 4:木, 5:金, 6:土

export interface AppSettings {
  /** 全体LINE：週1回のお知らせ（ホーム画面共通）を送信するか（デフォルト true） */
  weeklyGroupNoticeEnabled: boolean;
  /** 全体LINE：週1回のお知らせを送信する曜日（0:日〜6:土、デフォルト 6=土曜日） */
  weeklyGroupNoticeDayOfWeek: DayOfWeek;
  /** 全体LINE：週1回のお知らせに含める新規録音・録画および新規掲示板の対象期間（直近M週間、デフォルト 4週間） */
  weeklyGroupNoticeRecentWeeks: number;
  /** イベント出欠確認（カード回答）を個人LINEで未回答者へ送るタイミング（開催日のN日前・複数可、0=当日） */
  attendanceRemindDaysBefore: number[];
  /** 日程調整・曲募集・曲投票の受付開始案内を個人LINEで未回答者へ送るタイミング（開始日のN日前・複数可、0=開始当日） */
  acceptanceStartRemindDaysBefore: number[];
  /** 日程調整・曲募集・曲投票の受付終了リマインドを個人LINEで未回答者へ送るタイミング（終了日のN日前・複数可、0=締切当日） */
  acceptanceEndRemindDaysBefore: number[];
  /** TODO期限前リマインドを個人LINEで担当者へ送るタイミング（期限のN日前・複数可、0=当日） */
  todoRemindDaysBefore: number[];
  /** TODO期限超過後の個人LINEリマインド間隔（期限切れ翌日以降 N日ごと） */
  todoOverdueRemindIntervalDays: number;
  /** 旅費補助未提出リマインドの個人LINE間隔（イベント終了後 N日ごと） */
  travelSubsidyRemindIntervalDays: number;
  /** 会計精算リマインドの個人LINE間隔（シーズン終了後 N日ごと） */
  accountingRemindIntervalDays: number;
  /** 全体LINE：イベント後の経費・旅費補助案内の送信日（イベント開催日のN日後、デフォルト1=翌日） */
  yesterdayEventNoticeDaysAfter: number;
  /** 全体LINE：会計シーズン清算案内の送信日（1/4/7/10月のN日、デフォルト1日） */
  seasonSettlementNoticeDay: number;
  /** 全体LINE：会計シーズン清算案内メッセージ内の清算期限日（同月N日まで、デフォルト7日） */
  seasonSettlementDeadlineDay: number;
  updatedAt?: number;
  updatedBy?: string;
}

// ===== 旅費補助額 (TravelSubsidy) =====

export interface TravelPoint {
  prefectureId: string;
  municipalityId: string;
}

export interface TravelSubsidy {
  id: string;
  departurePrefectureId: string;
  departureMunicipalityId: string;
  arrivalPrefectureId: string;
  arrivalMunicipalityId: string;
  amount: number;
  updatedAt?: number;
}

export interface TravelConfig {
  arrivalPoints: TravelPoint[];
  departurePoints: TravelPoint[];
}

// ===== 譜割り (Assign) =====

export interface Assign {
  id: string;
  eventId: string;
  songId: string;
  partName: string;
  userId?: string;
  assignValue: string;
  isRehearsal?: boolean;
  createdAt?: number;
}

export interface AssignComment {
  id: string;
  eventId: string;
  uid: string;
  type: "all" | "section";
  sectionId?: string;
  comment: string;
  createdAt?: number;
  updatedAt?: number;
}

// ===== 経費マスタ =====

export interface ExpenseType {
  id: string; // 001, 002
  name: string;
  isIncome?: boolean; // 収入か支出か（true = 収入）
}

export interface ExpenseCategory {
  id: string; // 001_001
  typeId: string;
  name: string;
}

export interface ExpenseItem {
  id: string; // 001_001_001
  categoryId: string;
  name: string;
  isTravel?: boolean;
  isEventRequired?: boolean;
}

// ===== 経費申請 (ExpenseApply) =====

export interface ExpenseApply {
  id: string;
  uid: string;
  typeId: string;     // 001
  expenseTypeId?: string; // 経費種別のドキュメントID
  category: string;   // 互換性のため表示名も持つ
  categoryId: string; // 001_001
  itemId: string;     // 001_001_001
  name: string;
  amount: number;
  date: string; // yyyy.MM.dd
  status: 'pending' | 'approved' | 'returned';

  // 旅費の場合のみ使用
  isTravel?: boolean;
  isEventRequired?: boolean;
  eventId?: string;
  eventTitle?: string;
  departurePrefectureId?: string;
  departureMunicipalityId?: string;
  arrivalPrefectureId?: string;
  arrivalMunicipalityId?: string;

  files?: { name: string; url: string; path: string }[];
  adminComment?: string;
  reviewerId?: string;      // 審査者UID
  reviewerName?: string;    // 審査者名
  reviewedAt?: any;         // 審査日時
  createdAt: any;
  updatedAt: any;
}

// ===== 経費申請履歴 (ExpenseApplyHistory) =====
export interface ExpenseApplyHistory {
  id: string;
  type: 'created' | 'updated' | 'reviewed' | 'commented';
  status: 'pending' | 'approved' | 'returned';
  comment?: string;
  actorId: string;
  actorName: string;
  createdAt: any;
}
// ===== 経費申請フォームデータ (ExpenseApplyFormData) =====
export interface ExpenseApplyFormData {
  typeId: string;
  expenseTypeId?: string;
  category: string;
  categoryId: string;
  itemId: string;
  name: string;
  amount: number;
  date: string;
  isTravel?: boolean;
  isEventRequired?: boolean;
  eventId?: string;
  eventTitle?: string;
  departurePrefectureId?: string;
  departureMunicipalityId?: string;
  arrivalPrefectureId?: string;
  arrivalMunicipalityId?: string;
  files?: { name: string; url: string; path: string }[];
}
// ===== 会計 (Accounting) =====

export type AccountingSeasonKey = "winter" | "spring" | "summer" | "autumn";

export interface AccountingConfig {
  id: string;
  seasons: Record<AccountingSeasonKey, {
    name: string;
    startMonth: number;
    endMonth: number;
  }>;
  travelUnitRate?: number; // 旅費計算用の単価（将来用）
}

export interface AccountingSeason {
  id: string; // e.g. "2026-spring"
  year: number;
  seasonKey: AccountingSeasonKey;
  name?: string;
  memberIds: string[];
  managerId?: string; // シーズン担当者（サックスパートから選出）
  endDate?: string;   // "yyyy.MM.dd"
  evidenceUrls?: Record<string, string>; // uid -> downloadUrl
  settledAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface Income {
  id: string;
  uid: string;       // 代表受取者
  userName?: string; // 表示用名前
  title: string;
  amount: number;
  date: string;      // yyyy.MM.dd
  note?: string;
  status: 'pending' | 'approved';
  createdAt: number;
  updatedAt: number;
}

// ===== チケット (Issue) =====

export interface IssueStep {
  text: string;
  completed: boolean;
}

export interface IssueFile {
  name: string;
  url: string;
  path: string;
}

export interface IssueLink {
  title: string;
  url: string;
}

export interface Issue {
  id: string;
  type: "todo" | "bug" | "question" | "proposal" | "request"; // 区分 (TODO, 課題, 質問, 提案, 要望)
  groupId?: string;                    // グループID
  parentId?: string;                   // 親TODOのID
  eventIds?: string[];                 // 関連するイベントIDリスト
  title: string;                       // タイトル
  description: string;                 // 説明
  assigneeId: string;                  // 担当者ID (UID)
  assigneeName?: string;               // 担当者名 (表示用)
  date: string;                        // 日付 (yyyy.MM.dd)
  dateType: "until" | "on";            // 日付区分 ("まで" | "に")
  status: "not_started" | "in_progress" | "completed"; // ステータス ("未" | "実施中" | "済")
  scope: "all" | "part" | "user";      // 公開範囲 ("全体" | "自分のパート" | "ユーザ指定")
  partId?: string;                     // 自分のパート時のセクションID
  allowedUserIds?: string[];           // ユーザ指定時の許可メンバーIDリスト
  steps?: IssueStep[];                 // チェックリストステップ
  files?: IssueFile[];                 // 添付ファイル
  links?: IssueLink[];                 // 関連リンク
  createdBy: string;                   // 作成者UID
  createdByName?: string;              // 作成者名
  createdAt: number;
  updatedAt: number;
}

export interface IssueGroup {
  id: string;
  name: string;
  createdAt?: number;
  updatedAt?: number;
}

export interface IssueComment {
  id: string;
  issueId: string;
  text: string;
  createdBy: string;
  createdByName: string;
  createdAt: number;
}

// ==========================================
// LINE 送信履歴用データ型定義
// ==========================================

export interface LineNotificationMessage {
  type: "text" | "image" | "flex" | string;
  text?: string;
  originalContentUrl?: string;
  previewImageUrl?: string;
}

export interface LineNotificationLog {
  id: string;
  accountType: "group" | "individual" | "periodic" | "event" | "other"; // "group": グループ全体, "individual": 個人宛て
  accountName: string; // "バンド全体グループ" | "個別通知BOT" 等
  notificationType: "event" | "accounting" | "todo" | "vote" | "call" | "morning" | "other";
  notificationTitle: string; // "出欠リマインド", "会計精算案内" 等
  recipientType?: "group" | "individual";
  recipientUid: string; // 送信先UID (グループ通知の場合は "group" または空)
  recipientName: string; // 送信先表示名 (例: "全体グループ (バンドLINE)", "〇〇さん")
  recipientLineId: string; // LINE Group ID または LINE User ID
  messages: LineNotificationMessage[];
  messageCount: number; // 吹き出し数（月200通上限のカウント単位）
  summary: string; // リスト表示用要約
  details?: Record<string, any>;
  status: "success" | "error";
  statusCode?: number;
  errorMessage?: string | null;
  sentAt: number; // 送信タイムスタンプ（ミリ秒）
  sentAtFormatted: string; // "yyyy/MM/dd HH:mm:ss"
  yearMonth: string; // "yyyy-MM" (月別集計用)
  date: string; // "yyyy-MM-dd"
  sourceCollection?: string;
  sourceDocId?: string;
  groupMemberCount?: number; // 送信時点のグループ参加人数（任意）
}

export interface LineLogConfig {
  groupMemberCount: number; // グループLINEの参加人数（無料枠カウント用: 人数 × メッセージ数）
  updatedAt?: number;
  updatedBy?: string;
}

