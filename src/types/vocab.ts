export type DeckType = 'cet4' | 'interest';

export interface WordMeaning {
  pos: string; // 词性，如 "vt"、"n"、"短语"，可为空
  cn: string;  // 核心中文释义
}

export interface WordExample {
  en: string;  // 英文例句
  cn: string;  // 中文翻译，可为空
}

export interface WordItem {
  id: string;             // 全局唯一 ID，如 "cet4_0001" 或 "interest_1732700000"
  deck: DeckType;         // "cet4" | "interest"
  word: string;           // 单词或短语（朗读目标）
  phonetic: string;       // 音标，为空时前端自动隐藏
  meanings: WordMeaning[];
  examples: WordExample[];
  source: string;         // 兴趣支线来源标签，如 "比赛采访"、"说唱歌词"、"文章生词"
  note: string;           // 语境笔记（可选）
}

export type CardStatus = 'new' | 'learning' | 'review' | 'killed';

export interface WordProgress {
  wordId: string;
  status: CardStatus;
  reps: number;             // 连续记住次数
  interval: number;         // 当前间隔天数（整数，单位：天）
  ease: number;             // 简易度因子，默认 2.5，范围 [1.3, 3.0]
  lapses: number;           // 遗忘总次数
  nextReviewDate: string;   // 下次复习本地日期 "YYYY-MM-DD"
  learnedDate?: string;     // 首次学习日期 "YYYY-MM-DD"
  lastForgotDate?: string;  // 最近一次点「忘了」的日期 "YYYY-MM-DD"
  updatedAt: number;        // 时间戳（ms）
}

export interface UserSettings {
  dailyNewLimit: number;              // 每日新词目标，默认 40
  batchSize: number;                  // 每组新词数量，默认 10
  autoSpeak: boolean;                 // 正面自动朗读开关，默认 true
  speechRate: number;                 // 语速 0.7 ~ 1.3，默认 1.0
  preferredAccent: 'en-US' | 'en-GB'; // 默认 'en-US'
  mixWithBackgroundAudio?: boolean;   // 与背景音乐共存（听歌不打断），默认 true
}

export interface AppBackupData {
  schemaVersion: 1;
  exportedAt: string;                      // ISO 时间戳
  settings: UserSettings;
  interestWords: WordItem[];               // 用户自定义的兴趣支线词条
  progressMap: Record<string, WordProgress>;
  customMeanings?: Record<string, WordMeaning[]>; // 本地自定义释义覆盖
}

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';
export type StudyAction = ReviewRating | 'kill';
export type StudyMode = 'review' | 'new' | 'bedtime';
export type TabKey = 'home' | 'decks' | 'settings';

export interface AppMeta {
  initialized: boolean;
  lastExportedAt?: string;
}

export const DEFAULT_SETTINGS: UserSettings = {
  dailyNewLimit: 40,
  batchSize: 10,
  autoSpeak: true,
  speechRate: 1.0,
  preferredAccent: 'en-US',
  mixWithBackgroundAudio: true,
};
