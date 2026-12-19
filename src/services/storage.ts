import {
  DEFAULT_SETTINGS,
  type AppBackupData,
  type AppMeta,
  type UserSettings,
  type WordItem,
  type WordMeaning,
  type WordProgress,
} from '../types/vocab';

const STORAGE_PREFIX = 'cet4_app_v1_';
const KEYS = {
  settings: `${STORAGE_PREFIX}settings`,
  interestWords: `${STORAGE_PREFIX}interest_words`,
  progressMap: `${STORAGE_PREFIX}progress_map`,
  customMeanings: `${STORAGE_PREFIX}custom_meanings`,
  meta: `${STORAGE_PREFIX}meta`,
} as const;

export const SEED_INTEREST_WORDS: WordItem[] = [
  {
    id: 'interest_seed_lock_in',
    deck: 'interest',
    word: 'lock in',
    phonetic: '/lɒk ɪn/',
    meanings: [
      { pos: '短语', cn: '全神贯注；进入高度专注状态；锁定' },
    ],
    examples: [
      {
        en: 'We just have to lock in for the fourth quarter and execute every possession.',
        cn: '第四节我们只需要全神贯注，打好每一个回合。',
      },
    ],
    source: '比赛采访',
    note: '赛后采访高频表达，表示排除干扰、专注投入当下任务。',
  },
  {
    id: 'interest_seed_from_scratch',
    deck: 'interest',
    word: 'from scratch',
    phonetic: '/frəm skrætʃ/',
    meanings: [
      { pos: '短语', cn: '从零开始；白手起家；从头做起' },
    ],
    examples: [
      {
        en: 'She built the entire study app from scratch over a single weekend.',
        cn: '她在一个周末内从零搭建了整个背词应用。',
      },
    ],
    source: '文章生词',
    note: '技术博客和播客里常用来形容不依赖现成模板从头构建。',
  },
  {
    id: 'interest_seed_keep_it_real',
    deck: 'interest',
    word: 'keep it real',
    phonetic: '/kiːp ɪt rɪəl/',
    meanings: [
      { pos: '短语', cn: '保持真实；不装腔作势；实话实说' },
    ],
    examples: [
      {
        en: 'No matter how big the stage gets, I always try to keep it real.',
        cn: '无论舞台变得多大，我都始终努力保持真实。',
      },
    ],
    source: '说唱歌词',
    note: '口语与说唱常见表达，强调做自己、坦诚直接。',
  },
];

export interface StorageAdapter {
  loadBackupData(): Promise<AppBackupData>;
  saveProgress(progressMap: Record<string, WordProgress>): Promise<void>;
  saveInterestWords(words: WordItem[]): Promise<void>;
  saveSettings(settings: UserSettings): Promise<void>;
  saveCustomMeanings(
    customMeanings: Record<string, WordMeaning[]>,
  ): Promise<void>;
  importBackupData(data: AppBackupData): Promise<void>;
  loadMeta(): Promise<AppMeta>;
  saveMeta(meta: AppMeta): Promise<void>;
}

const memoryFallback = new Map<string, string>();

function safeGetItem(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memoryFallback.get(key) ?? null;
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    memoryFallback.set(key, value);
  }
}

function safeParseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeSettings(raw: Partial<UserSettings> | undefined): UserSettings {
  const dailyNewLimit =
    typeof raw?.dailyNewLimit === 'number' && Number.isFinite(raw.dailyNewLimit)
      ? Math.max(5, Math.min(200, Math.round(raw.dailyNewLimit)))
      : DEFAULT_SETTINGS.dailyNewLimit;
  const batchSize =
    typeof raw?.batchSize === 'number' && Number.isFinite(raw.batchSize)
      ? Math.max(5, Math.min(50, Math.round(raw.batchSize)))
      : DEFAULT_SETTINGS.batchSize;
  const autoSpeak =
    typeof raw?.autoSpeak === 'boolean'
      ? raw.autoSpeak
      : DEFAULT_SETTINGS.autoSpeak;
  const speechRate =
    typeof raw?.speechRate === 'number' && Number.isFinite(raw.speechRate)
      ? Math.max(0.7, Math.min(1.3, Math.round(raw.speechRate * 100) / 100))
      : DEFAULT_SETTINGS.speechRate;
  const preferredAccent =
    raw?.preferredAccent === 'en-GB' || raw?.preferredAccent === 'en-US'
      ? raw.preferredAccent
      : DEFAULT_SETTINGS.preferredAccent;
  const mixWithBackgroundAudio =
    typeof raw?.mixWithBackgroundAudio === 'boolean'
      ? raw.mixWithBackgroundAudio
      : DEFAULT_SETTINGS.mixWithBackgroundAudio ?? true;

  return {
    dailyNewLimit,
    batchSize,
    autoSpeak,
    speechRate,
    preferredAccent,
    mixWithBackgroundAudio,
  };
}

function normalizeCustomMeanings(
  raw: unknown,
): Record<string, WordMeaning[]> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: Record<string, WordMeaning[]> = {};
  for (const [wordId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!wordId || !Array.isArray(value)) continue;
    const meanings = value
      .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
      .map((m) => ({
        pos: typeof m.pos === 'string' ? m.pos.trim() : '',
        cn: typeof m.cn === 'string' ? m.cn.trim() : '',
      }))
      .filter((m) => m.cn.length > 0);
    if (meanings.length > 0) {
      result[wordId] = meanings;
    }
  }
  return result;
}

class LocalStorageAdapter implements StorageAdapter {
  async loadMeta(): Promise<AppMeta> {
    return safeParseJson<AppMeta>(safeGetItem(KEYS.meta), {
      initialized: false,
    });
  }

  async saveMeta(meta: AppMeta): Promise<void> {
    safeSetItem(KEYS.meta, JSON.stringify(meta));
  }

  async loadBackupData(): Promise<AppBackupData> {
    const meta = await this.loadMeta();
    const rawSettings = safeParseJson<Partial<UserSettings> | undefined>(
      safeGetItem(KEYS.settings),
      undefined,
    );
    const settings = normalizeSettings(rawSettings);

    let interestWords = safeParseJson<WordItem[]>(
      safeGetItem(KEYS.interestWords),
      [],
    );
    if (!Array.isArray(interestWords)) {
      interestWords = [];
    }

    // 首次打开且兴趣词库为空时，预置 3 条示例兴趣表达
    if (!meta.initialized && interestWords.length === 0) {
      interestWords = SEED_INTEREST_WORDS.map((item) => ({
        ...item,
        meanings: item.meanings.map((m) => ({ ...m })),
        examples: item.examples.map((e) => ({ ...e })),
      }));
      safeSetItem(KEYS.interestWords, JSON.stringify(interestWords));
      await this.saveMeta({ ...meta, initialized: true });
    } else if (!meta.initialized) {
      await this.saveMeta({ ...meta, initialized: true });
    }

    const rawProgress = safeParseJson<Record<string, WordProgress>>(
      safeGetItem(KEYS.progressMap),
      {},
    );
    const progressMap =
      rawProgress && typeof rawProgress === 'object' && !Array.isArray(rawProgress)
        ? rawProgress
        : {};

    const rawCustomMeanings = safeParseJson<unknown>(
      safeGetItem(KEYS.customMeanings),
      {},
    );
    const customMeanings = normalizeCustomMeanings(rawCustomMeanings);

    return {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      settings,
      interestWords,
      progressMap,
      customMeanings,
    };
  }

  async saveProgress(progressMap: Record<string, WordProgress>): Promise<void> {
    safeSetItem(KEYS.progressMap, JSON.stringify(progressMap));
  }

  async saveInterestWords(words: WordItem[]): Promise<void> {
    safeSetItem(KEYS.interestWords, JSON.stringify(words));
  }

  async saveSettings(settings: UserSettings): Promise<void> {
    safeSetItem(KEYS.settings, JSON.stringify(normalizeSettings(settings)));
  }

  async saveCustomMeanings(
    customMeanings: Record<string, WordMeaning[]>,
  ): Promise<void> {
    safeSetItem(
      KEYS.customMeanings,
      JSON.stringify(normalizeCustomMeanings(customMeanings)),
    );
  }

  async importBackupData(data: AppBackupData): Promise<void> {
    const normalizedSettings = normalizeSettings(data.settings);
    const normalizedCustomMeanings = normalizeCustomMeanings(
      data.customMeanings,
    );
    safeSetItem(KEYS.settings, JSON.stringify(normalizedSettings));
    safeSetItem(KEYS.interestWords, JSON.stringify(data.interestWords));
    safeSetItem(KEYS.progressMap, JSON.stringify(data.progressMap));
    safeSetItem(KEYS.customMeanings, JSON.stringify(normalizedCustomMeanings));
    const meta = await this.loadMeta();
    await this.saveMeta({ ...meta, initialized: true });
  }
}

export const storage: StorageAdapter = new LocalStorageAdapter();

export type BackupValidationResult =
  | { valid: true; data: AppBackupData }
  | { valid: false; error: string };

export function validateBackupData(raw: unknown): BackupValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: '备份文件格式无效：根节点必须是 JSON 对象。' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    return {
      valid: false,
      error: `不支持的备份版本（schemaVersion: ${String(obj.schemaVersion)}），当前仅支持版本 1。`,
    };
  }
  if (!obj.settings || typeof obj.settings !== 'object' || Array.isArray(obj.settings)) {
    return { valid: false, error: '备份文件缺少有效的 settings 字段。' };
  }
  if (!Array.isArray(obj.interestWords)) {
    return { valid: false, error: '备份文件缺少有效的 interestWords 数组。' };
  }
  if (
    !obj.progressMap ||
    typeof obj.progressMap !== 'object' ||
    Array.isArray(obj.progressMap)
  ) {
    return { valid: false, error: '备份文件缺少有效的 progressMap 对象。' };
  }

  // 校验兴趣词条基本字段
  const interestWords: WordItem[] = [];
  for (const item of obj.interestWords) {
    if (!item || typeof item !== 'object') {
      return { valid: false, error: '兴趣词条中存在无效数据项。' };
    }
    const w = item as Record<string, unknown>;
    if (typeof w.id !== 'string' || typeof w.word !== 'string' || !w.word.trim()) {
      return { valid: false, error: '兴趣词条缺少必需的 id 或 word 字段。' };
    }
    interestWords.push({
      id: w.id,
      deck: 'interest',
      word: w.word,
      phonetic: typeof w.phonetic === 'string' ? w.phonetic : '',
      meanings: Array.isArray(w.meanings)
        ? w.meanings
            .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
            .map((m) => ({
              pos: typeof m.pos === 'string' ? m.pos : '',
              cn: typeof m.cn === 'string' ? m.cn : '',
            }))
        : [],
      examples: Array.isArray(w.examples)
        ? w.examples
            .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object')
            .map((e) => ({
              en: typeof e.en === 'string' ? e.en : '',
              cn: typeof e.cn === 'string' ? e.cn : '',
            }))
        : [],
      source: typeof w.source === 'string' ? w.source : '',
      note: typeof w.note === 'string' ? w.note : '',
    });
  }

  // 校验进度记录基本字段
  const progressMap: Record<string, WordProgress> = {};
  const validStatuses = new Set(['new', 'learning', 'review', 'killed']);
  for (const [key, value] of Object.entries(obj.progressMap as Record<string, unknown>)) {
    if (!value || typeof value !== 'object') continue;
    const p = value as Record<string, unknown>;
    if (
      typeof p.wordId !== 'string' ||
      typeof p.status !== 'string' ||
      !validStatuses.has(p.status) ||
      typeof p.nextReviewDate !== 'string'
    ) {
      return {
        valid: false,
        error: `学习进度记录 "${key}" 缺少必需字段或状态无效。`,
      };
    }
    progressMap[key] = {
      wordId: p.wordId,
      status: p.status as WordProgress['status'],
      reps: typeof p.reps === 'number' ? p.reps : 0,
      interval: typeof p.interval === 'number' ? p.interval : 0,
      ease: typeof p.ease === 'number' ? p.ease : 2.5,
      lapses: typeof p.lapses === 'number' ? p.lapses : 0,
      nextReviewDate: p.nextReviewDate,
      learnedDate: typeof p.learnedDate === 'string' ? p.learnedDate : undefined,
      lastForgotDate:
        typeof p.lastForgotDate === 'string' ? p.lastForgotDate : undefined,
      updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : Date.now(),
    };
  }

  if (
    obj.customMeanings !== undefined &&
    (obj.customMeanings === null ||
      typeof obj.customMeanings !== 'object' ||
      Array.isArray(obj.customMeanings))
  ) {
    return {
      valid: false,
      error: '备份文件的 customMeanings 字段格式无效。',
    };
  }

  const customMeanings = normalizeCustomMeanings(obj.customMeanings);

  return {
    valid: true,
    data: {
      schemaVersion: 1,
      exportedAt:
        typeof obj.exportedAt === 'string'
          ? obj.exportedAt
          : new Date().toISOString(),
      settings: normalizeSettings(obj.settings as Partial<UserSettings>),
      interestWords,
      progressMap,
      customMeanings,
    },
  };
}
