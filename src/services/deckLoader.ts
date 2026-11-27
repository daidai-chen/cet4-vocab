import type { DeckType, WordItem } from '../types/vocab';

/**
 * 当 public/data/cet4_words.json 缺失或加载失败时的内置 10 个测试兜底词
 */
export const FALLBACK_CET4_WORDS: WordItem[] = [
  {
    id: 'cet4_fallback_0001',
    deck: 'cet4',
    word: 'abandon',
    phonetic: "/ə'bændən/",
    meanings: [{ pos: 'vt', cn: '放弃；抛弃；遗弃' }],
    examples: [
      {
        en: 'They had to abandon the plan because of the heavy storm.',
        cn: '由于暴风雨太大，他们不得不放弃这个计划。',
      },
    ],
    source: '',
    note: '',
  },
  {
    id: 'cet4_fallback_0002',
    deck: 'cet4',
    word: 'adapt',
    phonetic: "/ə'dæpt/",
    meanings: [{ pos: 'v', cn: '适应；改编；调整' }],
    examples: [
      {
        en: 'It took her a few months to adapt to college life.',
        cn: '她花了几个月才适应大学生活。',
      },
    ],
    source: '',
    note: '',
  },
  {
    id: 'cet4_fallback_0003',
    deck: 'cet4',
    word: 'capacity',
    phonetic: "/kə'pæsəti/",
    meanings: [{ pos: 'n', cn: '容量；能力；生产量' }],
    examples: [
      {
        en: 'The stadium has a seating capacity of fifty thousand.',
        cn: '这座体育场能容纳五万名观众。',
      },
    ],
    source: '',
    note: '',
  },
  {
    id: 'cet4_fallback_0004',
    deck: 'cet4',
    word: 'decline',
    phonetic: "/dɪ'klaɪn/",
    meanings: [
      { pos: 'v', cn: '下降；衰落；婉拒' },
      { pos: 'n', cn: '减少；衰退' },
    ],
    examples: [
      {
        en: 'She politely declined the invitation to speak at the event.',
        cn: '她礼貌地婉拒了在活动上发言的邀请。',
      },
    ],
    source: '',
    note: '',
  },
  {
    id: 'cet4_fallback_0005',
    deck: 'cet4',
    word: 'efficient',
    phonetic: "/ɪ'fɪʃnt/",
    meanings: [{ pos: 'adj', cn: '高效的；有能力的' }],
    examples: [
      {
        en: 'Spaced repetition is an efficient way to review vocabulary.',
        cn: '间隔重复是一种高效的词汇复习方式。',
      },
    ],
    source: '',
    note: '',
  },
  {
    id: 'cet4_fallback_0006',
    deck: 'cet4',
    word: 'feature',
    phonetic: "/'fiːtʃər/",
    meanings: [
      { pos: 'n', cn: '特征；特点；专题报道' },
      { pos: 'vt', cn: '以……为特色' },
    ],
    examples: [
      {
        en: 'Offline support is a key feature of this app.',
        cn: '离线支持是这款应用的一项核心特性。',
      },
    ],
    source: '',
    note: '',
  },
  {
    id: 'cet4_fallback_0007',
    deck: 'cet4',
    word: 'generate',
    phonetic: "/'dʒenəreɪt/",
    meanings: [{ pos: 'vt', cn: '产生；引起；发电' }],
    examples: [
      {
        en: 'Wind turbines generate clean electricity for the whole town.',
        cn: '风力涡轮机为全镇提供清洁电力。',
      },
    ],
    source: '',
    note: '',
  },
  {
    id: 'cet4_fallback_0008',
    deck: 'cet4',
    word: 'highlight',
    phonetic: "/'haɪlaɪt/",
    meanings: [
      { pos: 'vt', cn: '强调；突出显示' },
      { pos: 'n', cn: '最精彩的部分' },
    ],
    examples: [
      {
        en: 'The report highlights the importance of consistent daily reading.',
        cn: '这份报告强调了坚持每日阅读的重要性。',
      },
    ],
    source: '',
    note: '',
  },
  {
    id: 'cet4_fallback_0009',
    deck: 'cet4',
    word: 'maintain',
    phonetic: "/meɪn'teɪn/",
    meanings: [{ pos: 'vt', cn: '维持；保持；维修；主张' }],
    examples: [
      {
        en: 'Short daily sessions help you maintain steady progress.',
        cn: '每天短时多次学习有助于你保持稳定进步。',
      },
    ],
    source: '',
    note: '',
  },
  {
    id: 'cet4_fallback_0010',
    deck: 'cet4',
    word: 'reveal',
    phonetic: "/rɪ'viːl/",
    meanings: [{ pos: 'vt', cn: '揭示；透露；展现' }],
    examples: [
      {
        en: 'Tap the card to reveal the Chinese definition and examples.',
        cn: '点击卡片即可查看中文释义和例句。',
      },
    ],
    source: '',
    note: '',
  },
];

export interface DeckLoadResult {
  words: WordItem[];
  isFallback: boolean;
}

function buildStaticAssetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const normalizedPath = relativePath.replace(/^\/+/, '');
  return `${normalizedBase}${normalizedPath}`;
}

function normalizeWordItem(raw: unknown, index: number): WordItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  if (typeof item.word !== 'string' || !item.word.trim()) return null;

  const meanings = Array.isArray(item.meanings)
    ? item.meanings
        .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
        .map((m) => ({
          pos: typeof m.pos === 'string' ? m.pos : '',
          cn: typeof m.cn === 'string' ? m.cn : '',
        }))
        .filter((m) => m.cn.trim().length > 0)
    : [];

  const examples = Array.isArray(item.examples)
    ? item.examples
        .filter((e): e is Record<string, unknown> => !!e && typeof e === 'object')
        .map((e) => ({
          en: typeof e.en === 'string' ? e.en : '',
          cn: typeof e.cn === 'string' ? e.cn : '',
        }))
        .filter((e) => e.en.trim().length > 0)
    : [];

  return {
    id:
      typeof item.id === 'string' && item.id.trim()
        ? item.id
        : `cet4_auto_${index + 1}`,
    deck: 'cet4',
    word: item.word.trim(),
    phonetic: typeof item.phonetic === 'string' ? item.phonetic.trim() : '',
    meanings,
    examples,
    source: typeof item.source === 'string' ? item.source : '',
    note: typeof item.note === 'string' ? item.note : '',
  };
}

/**
 * 加载静态四级词库（兼容 GitHub Pages 子路径），缺失或异常时自动兜底返回 10 个内置测试词。
 */
export async function loadCet4Deck(): Promise<DeckLoadResult> {
  const url = buildStaticAssetUrl('data/cet4_words.json');
  try {
    const response = await fetch(url, { cache: 'default' });
    if (!response.ok) {
      return { words: FALLBACK_CET4_WORDS, isFallback: true };
    }
    const rawData: unknown = await response.json();
    if (!Array.isArray(rawData) || rawData.length === 0) {
      return { words: FALLBACK_CET4_WORDS, isFallback: true };
    }

    const words: WordItem[] = [];
    for (let i = 0; i < rawData.length; i += 1) {
      const normalized = normalizeWordItem(rawData[i], i);
      if (normalized) {
        words.push(normalized);
      }
    }

    if (words.length === 0) {
      return { words: FALLBACK_CET4_WORDS, isFallback: true };
    }
    return { words, isFallback: false };
  } catch {
    return { words: FALLBACK_CET4_WORDS, isFallback: true };
  }
}

export function mergeDecks(
  cet4Words: WordItem[],
  interestWords: WordItem[],
): Record<DeckType, WordItem[]> {
  return {
    cet4: cet4Words,
    interest: interestWords,
  };
}
