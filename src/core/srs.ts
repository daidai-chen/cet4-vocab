import type {
  ReviewRating,
  StudyAction,
  WordProgress,
} from '../types/vocab';

const DAY_CUTOFF_HOUR = 4;
const DEFAULT_EASE = 2.5;
const MIN_EASE = 1.3;
const MAX_EASE = 3.0;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * 获取当前「学习日」日期字符串 (YYYY-MM-DD)。
 * 以本地时间凌晨 04:00 为日切点，避免熬夜刷词被算到第二天。
 */
export function getStudyDate(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() - DAY_CUTOFF_HOUR * 60 * 60 * 1000);
  const year = shifted.getFullYear();
  const month = String(shifted.getMonth() + 1).padStart(2, '0');
  const day = String(shifted.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * 基于本地日期字符串 YYYY-MM-DD 增减天数，避免 UTC 时区偏移。
 */
export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface CalculateNextResult {
  progress: WordProgress;
  /** 本轮队列行为：'again' 插入后 3~5 位，'hard' 放回本轮末尾，false 移出本轮 */
  requeueMode: 'again' | 'hard' | false;
}

export interface CalculateNextOptions {
  today: string;
  now?: number;
}

/**
 * 4 档动态间隔重复算法 + 斩词（纯函数，无副作用）
 */
export function calculateNextProgress(
  current: WordProgress | undefined,
  wordId: string,
  action: StudyAction,
  options: CalculateNextOptions,
): CalculateNextResult {
  const { today, now = Date.now() } = options;

  const prevReps = current?.reps ?? 0;
  const prevInterval = current?.interval ?? 0;
  const prevEase = current?.ease ?? DEFAULT_EASE;
  const prevLapses = current?.lapses ?? 0;
  const isBrandNew = !current || current.status === 'new';

  if (action === 'kill') {
    return {
      progress: {
        wordId,
        status: 'killed',
        reps: prevReps,
        interval: prevInterval,
        ease: prevEase,
        lapses: prevLapses,
        nextReviewDate: current?.nextReviewDate ?? today,
        learnedDate: current?.learnedDate,
        lastForgotDate: current?.lastForgotDate,
        updatedAt: now,
      },
      requeueMode: false,
    };
  }

  const learnedDate = current?.learnedDate ?? today;

  if (action === 'again') {
    const nextEase = round2(Math.max(MIN_EASE, prevEase - 0.2));
    const nextInterval = 1;
    return {
      progress: {
        wordId,
        status: 'learning',
        reps: 0,
        interval: nextInterval,
        ease: nextEase,
        lapses: prevLapses + 1,
        nextReviewDate: addDays(today, nextInterval),
        learnedDate,
        lastForgotDate: today,
        updatedAt: now,
      },
      requeueMode: 'again',
    };
  }

  if (action === 'hard') {
    const nextEase = round2(Math.max(MIN_EASE, prevEase - 0.15));
    const isFirstRound = isBrandNew || prevReps === 0 || prevInterval <= 0;
    // 全新词点 hard 重插回本轮末尾时保持 reps 为 0，避免同轮再次出现点 good 时直接跳到 4 天
    const nextReps = isBrandNew ? 0 : Math.max(1, prevReps);
    const nextInterval = isFirstRound
      ? 1
      : Math.max(1, Math.round(prevInterval * 1.2));

    return {
      progress: {
        wordId,
        status: isBrandNew ? 'learning' : 'review',
        reps: nextReps,
        interval: nextInterval,
        ease: nextEase,
        lapses: prevLapses,
        nextReviewDate: addDays(today, nextInterval),
        learnedDate,
        lastForgotDate: current?.lastForgotDate,
        updatedAt: now,
      },
      requeueMode: isBrandNew ? 'hard' : false,
    };
  }

  if (action === 'good') {
    const nextReps = prevReps + 1;
    const nextEase = prevEase;
    let nextInterval: number;
    if (nextReps === 1) {
      nextInterval = 1;
    } else if (nextReps === 2) {
      nextInterval = 4;
    } else {
      nextInterval = Math.max(1, Math.round(Math.max(1, prevInterval) * nextEase));
    }

    return {
      progress: {
        wordId,
        status: 'review',
        reps: nextReps,
        interval: nextInterval,
        ease: nextEase,
        lapses: prevLapses,
        nextReviewDate: addDays(today, nextInterval),
        learnedDate,
        lastForgotDate: current?.lastForgotDate,
        updatedAt: now,
      },
      requeueMode: false,
    };
  }

  // action === 'easy'
  const nextReps = prevReps + 1;
  const nextEase = round2(Math.min(MAX_EASE, prevEase + 0.15));
  let nextInterval: number;
  if (nextReps === 1) {
    nextInterval = 4;
  } else {
    nextInterval = Math.max(
      prevInterval + 2,
      Math.round(Math.max(1, prevInterval) * nextEase * 1.3),
    );
  }

  return {
    progress: {
      wordId,
      status: 'review',
      reps: nextReps,
      interval: nextInterval,
      ease: nextEase,
      lapses: prevLapses,
      nextReviewDate: addDays(today, nextInterval),
      learnedDate,
      lastForgotDate: current?.lastForgotDate,
      updatedAt: now,
    },
    requeueMode: false,
  };
}

/**
 * 实时计算 4 个评分按钮下方的小字预览提示
 */
export function getRatingPreviews(
  current: WordProgress | undefined,
  wordId: string,
  today: string,
): Record<ReviewRating, string> {
  const hardRes = calculateNextProgress(current, wordId, 'hard', { today });
  const goodRes = calculateNextProgress(current, wordId, 'good', { today });
  const easyRes = calculateNextProgress(current, wordId, 'easy', { today });

  return {
    again: '本轮重现',
    hard: `${hardRes.progress.interval}天后`,
    good: `${goodRes.progress.interval}天后`,
    easy: `${easyRes.progress.interval}天后`,
  };
}

/**
 * 将「忘了」的词重插回剩余队列中当前位置后 3~5 张处（不足则放末尾）。
 * restQueue 为移除了当前卡片后的剩余数组。
 */
export function reinsertAfterAgain<T>(
  restQueue: T[],
  item: T,
  offset: number = 3 + Math.floor(Math.random() * 3),
): T[] {
  const clampedOffset = Math.max(3, Math.min(5, offset));
  const insertIndex = Math.min(restQueue.length, clampedOffset);
  const next = [...restQueue];
  next.splice(insertIndex, 0, item);
  return next;
}

export function isWordUnlearned(progress: WordProgress | undefined): boolean {
  return !progress || progress.status === 'new';
}

export function isWordDue(
  progress: WordProgress | undefined,
  today: string,
): boolean {
  if (!progress) return false;
  if (progress.status === 'killed' || progress.status === 'new') return false;
  return progress.nextReviewDate <= today;
}

export function isWordBedtimeTarget(
  progress: WordProgress | undefined,
  today: string,
): boolean {
  if (!progress || progress.status === 'killed') return false;
  return progress.learnedDate === today || progress.lastForgotDate === today;
}

export function isWordLearnedToday(
  progress: WordProgress | undefined,
  today: string,
): boolean {
  if (!progress || progress.status === 'killed') return false;
  return progress.learnedDate === today;
}

export function isWordReviewedToday(
  progress: WordProgress | undefined,
  today: string,
): boolean {
  if (!progress || progress.status === 'killed' || progress.status === 'new') {
    return false;
  }
  if (!progress.learnedDate || progress.learnedDate >= today) {
    return false;
  }
  return getStudyDate(new Date(progress.updatedAt)) === today;
}

/**
 * 取消斩词后恢复该词到可学习状态
 */
export function restoreKilledProgress(
  current: WordProgress | undefined,
  today: string,
  now: number = Date.now(),
): WordProgress | undefined {
  if (!current || current.status !== 'killed') {
    return current;
  }
  // 如果之前从未学过（无 learnedDate），直接删除记录回到全新未学状态
  if (!current.learnedDate) {
    return undefined;
  }
  return {
    ...current,
    status: current.reps > 0 ? 'review' : 'learning',
    nextReviewDate: today,
    updatedAt: now,
  };
}
