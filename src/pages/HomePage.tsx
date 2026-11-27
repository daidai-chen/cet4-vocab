import { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Moon,
  Plus,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  isWordBedtimeTarget,
  isWordDue,
  isWordLearnedToday,
  isWordReviewedToday,
  isWordUnlearned,
} from '../core/srs';
import type {
  DeckType,
  StudyMode,
  UserSettings,
  WordItem,
  WordProgress,
} from '../types/vocab';

interface HomePageProps {
  activeDeck: DeckType;
  onChangeDeck: (deck: DeckType) => void;
  decks: Record<DeckType, WordItem[]>;
  progressMap: Record<string, WordProgress>;
  settings: UserSettings;
  today: string;
  isFallbackCet4: boolean;
  onStartSession: (
    mode: StudyMode,
    queue: WordItem[],
    reservePool?: WordItem[],
  ) => void;
  onOpenAddInterest: () => void;
}

export function HomePage({
  activeDeck,
  onChangeDeck,
  decks,
  progressMap,
  settings,
  today,
  isFallbackCet4,
  onStartSession,
  onOpenAddInterest,
}: HomePageProps) {
  const deckUnlearnedCounts = useMemo(() => {
    const countUnlearned = (items: WordItem[]) => {
      let count = 0;
      for (const item of items) {
        if (isWordUnlearned(progressMap[item.id])) count += 1;
      }
      return count;
    };
    return {
      cet4: countUnlearned(decks.cet4),
      interest: countUnlearned(decks.interest),
    };
  }, [decks, progressMap]);

  const currentWords = decks[activeDeck];

  const stats = useMemo(() => {
    const dueWords: WordItem[] = [];
    const unlearnedWords: WordItem[] = [];
    const bedtimeWords: WordItem[] = [];
    let todayNewCount = 0;
    let todayReviewedCount = 0;
    let killedCount = 0;

    for (const word of currentWords) {
      const progress = progressMap[word.id];
      if (progress?.status === 'killed') {
        killedCount += 1;
        continue;
      }
      if (isWordUnlearned(progress)) {
        unlearnedWords.push(word);
      } else if (isWordDue(progress, today)) {
        dueWords.push(word);
      }
      if (isWordBedtimeTarget(progress, today)) {
        bedtimeWords.push(word);
      }
      if (isWordLearnedToday(progress, today)) {
        todayNewCount += 1;
      }
      if (isWordReviewedToday(progress, today)) {
        todayReviewedCount += 1;
      }
    }

    // 复习排序：过期越久越靠前，其次遗忘次数越多越靠前
    dueWords.sort((a, b) => {
      const pa = progressMap[a.id];
      const pb = progressMap[b.id];
      const dateCmp = (pa?.nextReviewDate ?? '').localeCompare(
        pb?.nextReviewDate ?? '',
      );
      if (dateCmp !== 0) return dateCmp;
      return (pb?.lapses ?? 0) - (pa?.lapses ?? 0);
    });

    return {
      dueWords,
      unlearnedWords,
      bedtimeWords,
      todayNewCount,
      todayReviewedCount,
      killedCount,
    };
  }, [currentWords, progressMap, today]);

  const dailyGoalReached = stats.todayNewCount >= settings.dailyNewLimit;
  const remainingTodayQuota = Math.max(
    0,
    settings.dailyNewLimit - stats.todayNewCount,
  );
  const nextBatchTarget = dailyGoalReached
    ? Math.min(settings.batchSize, stats.unlearnedWords.length)
    : Math.min(
        settings.batchSize,
        remainingTodayQuota,
        stats.unlearnedWords.length,
      );
  const newProgressPct = Math.min(
    100,
    Math.round((stats.todayNewCount / Math.max(1, settings.dailyNewLimit)) * 100),
  );

  const handleStartNewBatch = () => {
    if (nextBatchTarget <= 0) return;
    const batch = stats.unlearnedWords.slice(0, nextBatchTarget);
    const reserve = stats.unlearnedWords.slice(nextBatchTarget);
    onStartSession('new', batch, reserve);
  };

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col px-4 pb-28 pt-[calc(env(safe-area-inset-top)+28px)]">
      {/* 顶部标题与词库切换胶囊 */}
      <header className="mb-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              今日学习
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              学习日 {today} · 凌晨 04:00 切日
            </p>
          </div>
          {activeDeck === 'interest' ? (
            <button
              type="button"
              onClick={onOpenAddInterest}
              className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm active:bg-indigo-700 dark:bg-indigo-500 select-none touch-manipulation"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>收录兴趣词</span>
            </button>
          ) : null}
        </div>

        {/* 双词库切换胶囊 */}
        <div className="grid grid-cols-2 rounded-2xl bg-slate-200/75 p-1 dark:bg-slate-800/90">
          <button
            type="button"
            onClick={() => onChangeDeck('cet4')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition-all select-none touch-manipulation ${
              activeDeck === 'cet4'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <span>四级主线</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              剩 {deckUnlearnedCounts.cet4}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onChangeDeck('interest')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-semibold transition-all select-none touch-manipulation ${
              activeDeck === 'interest'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <span>兴趣支线</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              剩 {deckUnlearnedCounts.interest}
            </span>
          </button>
        </div>
      </header>

      {/* 兜底词库提示（仅在 cet4_words.json 缺失时显示） */}
      {isFallbackCet4 && activeDeck === 'cet4' ? (
        <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            未检测到静态词库文件 <code>public/data/cet4_words.json</code>
            ，当前已自动启用 10 个内置测试词兜底。
          </span>
        </div>
      ) : null}

      {/* 今日进度概览卡片 */}
      <section className="mb-5 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-3 divide-x divide-slate-100 text-center dark:divide-slate-800">
          <div className="px-2">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              今日新词
            </p>
            <p className="mt-1 text-xl font-bold text-indigo-600 dark:text-indigo-400">
              {stats.todayNewCount}
              <span className="text-xs font-medium text-slate-400">
                /{settings.dailyNewLimit}
              </span>
            </p>
          </div>
          <div className="px-2">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              今日已复习
            </p>
            <p className="mt-1 text-xl font-bold text-emerald-600 dark:text-emerald-400">
              {stats.todayReviewedCount}
            </p>
          </div>
          <div className="px-2">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              已斩熟词
            </p>
            <p className="mt-1 text-xl font-bold text-slate-700 dark:text-slate-200">
              {stats.killedCount}
            </p>
          </div>
        </div>
      </section>

      {/* 每日三段式任务入口 */}
      <section className="space-y-3.5">
        {/* 1. 早间清空复习 */}
        <button
          type="button"
          disabled={stats.dueWords.length === 0}
          onClick={() => onStartSession('review', stats.dueWords)}
          className={`w-full rounded-3xl border p-5 text-left transition-transform select-none touch-manipulation ${
            stats.dueWords.length > 0
              ? 'border-amber-200/90 bg-gradient-to-br from-amber-50 to-orange-50/60 shadow-sm active:scale-[0.98] dark:border-amber-900/60 dark:from-amber-950/40 dark:to-slate-900'
              : 'border-slate-200/80 bg-white/80 opacity-80 dark:border-slate-800 dark:bg-slate-900/70'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-11 w-11 items-center justify-center rounded-2xl ${
                  stats.dueWords.length > 0
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                    : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {stats.dueWords.length > 0 ? (
                  <Sun className="h-5 w-5" />
                ) : (
                  <CheckCircle2 className="h-5 w-5" />
                )}
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  早间 / 通勤 · 第一阶段
                </p>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                  {stats.dueWords.length > 0 ? '早间清空复习' : '今日复习已清空'}
                </h2>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                stats.dueWords.length > 0
                  ? 'bg-amber-500 text-white'
                  : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
              }`}
            >
              {stats.dueWords.length > 0 ? `${stats.dueWords.length} 词到期` : '已清空'}
            </span>
          </div>
          <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400">
            {stats.dueWords.length > 0
              ? '先清空所有到期旧词，利用动态间隔重复巩固长期记忆'
              : '所有到期的旧词都已经复习完毕，继续下一阶段吧'}
          </p>
        </button>

        {/* 2. 午间/下午 学习新词 */}
        <button
          type="button"
          disabled={nextBatchTarget === 0}
          onClick={handleStartNewBatch}
          className={`w-full rounded-3xl border p-5 text-left transition-transform select-none touch-manipulation ${
            nextBatchTarget > 0
              ? 'border-indigo-200/90 bg-gradient-to-br from-indigo-50 to-sky-50/70 shadow-sm active:scale-[0.98] dark:border-indigo-900/60 dark:from-indigo-950/40 dark:to-slate-900'
              : 'border-slate-200/80 bg-white/80 opacity-80 dark:border-slate-800 dark:bg-slate-900/70'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  午间 / 下午 · 第二阶段
                </p>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                  {nextBatchTarget === 0
                    ? '本词库新词已学完'
                    : dailyGoalReached
                      ? `再多学一组（${nextBatchTarget} 词）`
                      : `学习新词（本组 ${nextBatchTarget} 词）`}
                </h2>
              </div>
            </div>
            <span className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-bold text-white dark:bg-indigo-500">
              {stats.todayNewCount} / {settings.dailyNewLimit}
            </span>
          </div>

          {/* 进度条 */}
          <div className="mt-3.5 h-2 w-full overflow-hidden rounded-full bg-indigo-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all duration-300 dark:bg-indigo-400"
              style={{ width: `${newProgressPct}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
            每组 {settings.batchSize} 词，熟词可直接「斩词」自动补位且不占今日额度
          </p>
        </button>

        {/* 3. 睡前极速扫词 */}
        <button
          type="button"
          disabled={stats.bedtimeWords.length === 0}
          onClick={() => onStartSession('bedtime', stats.bedtimeWords)}
          className={`w-full rounded-3xl border p-5 text-left transition-transform select-none touch-manipulation ${
            stats.bedtimeWords.length > 0
              ? 'border-slate-300/80 bg-gradient-to-br from-slate-100 to-indigo-50/40 shadow-sm active:scale-[0.98] dark:border-slate-700 dark:from-slate-900 dark:to-indigo-950/30'
              : 'border-slate-200/80 bg-white/80 opacity-80 dark:border-slate-800 dark:bg-slate-900/70'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-800/10 text-slate-700 dark:bg-indigo-400/15 dark:text-indigo-300">
                <Moon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  睡前 5～10 分钟 · 第三阶段
                </p>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                  睡前极速扫词
                </h2>
              </div>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                stats.bedtimeWords.length > 0
                  ? 'bg-slate-800 text-white dark:bg-indigo-500'
                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
              }`}
            >
              {stats.bedtimeWords.length} 词
            </span>
          </div>
          <p className="mt-2.5 text-xs text-slate-600 dark:text-slate-400">
            {stats.bedtimeWords.length > 0
              ? '汇总今日新学词 + 今日点过「忘了」的顽固词，轻量过一遍不打乱 SRS 间隔'
              : '今天学习新词或复习出现遗忘词后，这里会自动生成睡前极速扫词清单'}
          </p>
        </button>
      </section>
    </div>
  );
}
