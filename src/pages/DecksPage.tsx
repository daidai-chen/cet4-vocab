import { useEffect, useMemo, useState } from 'react';
import {
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import { speakText } from '../services/speech';
import type {
  DeckType,
  UserSettings,
  WordItem,
  WordMeaning,
  WordProgress,
} from '../types/vocab';

type StatusFilter = 'all' | 'new' | 'learning' | 'killed';

const PAGE_SIZE = 60;

interface DecksPageProps {
  activeDeck: DeckType;
  onChangeDeck: (deck: DeckType) => void;
  decks: Record<DeckType, WordItem[]>;
  progressMap: Record<string, WordProgress>;
  customMeanings: Record<string, WordMeaning[]>;
  settings: UserSettings;
  onOpenAddInterest: () => void;
  onEditInterest: (word: WordItem) => void;
  onDeleteInterest: (wordId: string) => void;
  onRestoreKilled: (wordId: string) => void;
}

const FILTER_OPTIONS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'new', label: '未学' },
  { key: 'learning', label: '学习中' },
  { key: 'killed', label: '已斩词' },
];

export function DecksPage({
  activeDeck,
  onChangeDeck,
  decks,
  progressMap,
  customMeanings,
  settings,
  onOpenAddInterest,
  onEditInterest,
  onDeleteInterest,
  onRestoreKilled,
}: DecksPageProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [deletingWord, setDeletingWord] = useState<WordItem | null>(null);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [activeDeck, query, statusFilter]);

  const currentWords = decks[activeDeck];

  const filteredWords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return currentWords.filter((item) => {
      const progress = progressMap[item.id];
      const isKilled = progress?.status === 'killed';
      const isUnlearned = !progress || progress.status === 'new';
      const isLearning =
        !!progress &&
        (progress.status === 'learning' || progress.status === 'review');

      if (statusFilter === 'new' && !isUnlearned) return false;
      if (statusFilter === 'learning' && !isLearning) return false;
      if (statusFilter === 'killed' && !isKilled) return false;

      if (!q) return true;
      if (item.word.toLowerCase().includes(q)) return true;
      if (item.source.toLowerCase().includes(q)) return true;
      if (item.note.toLowerCase().includes(q)) return true;
      const meanings = customMeanings[item.id] ?? item.meanings;
      return meanings.some((m) => m.cn.toLowerCase().includes(q));
    });
  }, [currentWords, customMeanings, progressMap, query, statusFilter]);

  const visibleWords = useMemo(
    () => filteredWords.slice(0, visibleCount),
    [filteredWords, visibleCount],
  );

  const renderStatusBadge = (progress: WordProgress | undefined) => {
    if (!progress || progress.status === 'new') {
      return (
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
          未学
        </span>
      );
    }
    if (progress.status === 'killed') {
      return (
        <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
          已斩词
        </span>
      );
    }
    if (progress.status === 'learning') {
      return (
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
          巩固中 · {progress.nextReviewDate}
        </span>
      );
    }
    return (
      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
        复习 · {progress.nextReviewDate}
      </span>
    );
  };

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col px-4 pb-28 pt-[calc(env(safe-area-inset-top)+28px)]">
      <header className="mb-3 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            词库与兴趣收录
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            当前词库共 {currentWords.length} 词，筛选结果 {filteredWords.length} 词
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAddInterest}
          className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm active:bg-indigo-700 dark:bg-indigo-500 select-none touch-manipulation"
        >
          <Plus className="h-4 w-4" />
          <span>添加兴趣词</span>
        </button>
      </header>

      {/* 双词库切换 */}
      <div className="mb-3 grid grid-cols-2 rounded-2xl bg-slate-200/75 p-1 dark:bg-slate-800/90">
        <button
          type="button"
          onClick={() => onChangeDeck('cet4')}
          className={`rounded-xl py-2 text-sm font-semibold transition-all select-none touch-manipulation ${
            activeDeck === 'cet4'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          四级主线 ({decks.cet4.length})
        </button>
        <button
          type="button"
          onClick={() => onChangeDeck('interest')}
          className={`rounded-xl py-2 text-sm font-semibold transition-all select-none touch-manipulation ${
            activeDeck === 'interest'
              ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-50'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          兴趣支线 ({decks.interest.length})
        </button>
      </div>

      {/* 搜索框 */}
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索英文、中文释义或来源标签..."
          className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-9 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
        />
        {query ? (
          <button
            type="button"
            aria-label="清除搜索"
            onClick={() => setQuery('')}
            className="absolute right-2.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 active:bg-slate-100 dark:active:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {/* 状态筛选胶囊 */}
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {FILTER_OPTIONS.map(({ key, label }) => {
          const active = statusFilter === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors select-none touch-manipulation ${
                active
                  ? 'bg-slate-900 text-white dark:bg-indigo-500'
                  : 'bg-white text-slate-600 border border-slate-200/80 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* 词表列表 */}
      {visibleWords.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-dashed border-slate-200 bg-white/60 py-14 text-center dark:border-slate-800 dark:bg-slate-900/40">
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            没有符合条件的词条
          </p>
          {activeDeck === 'interest' ? (
            <button
              type="button"
              onClick={onOpenAddInterest}
              className="mt-3 inline-flex items-center gap-1 rounded-full bg-indigo-600 px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>添加第一条兴趣词</span>
            </button>
          ) : null}
        </div>
      ) : (
        <div className="space-y-2.5">
          {visibleWords.map((item) => {
            const progress = progressMap[item.id];
            const isKilled = progress?.status === 'killed';
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-slate-900 dark:text-slate-50 break-words">
                        {item.word}
                      </span>
                      {item.phonetic ? (
                        <span className="text-xs text-slate-400">
                          {item.phonetic}
                        </span>
                      ) : null}
                      {item.source ? (
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
                          {item.source}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                      {(customMeanings[item.id] ?? item.meanings)
                        .map((m) => (m.pos ? `${m.pos}. ${m.cn}` : m.cn))
                        .join('；')}
                    </p>
                  </div>

                  <button
                    type="button"
                    aria-label={`朗读 ${item.word}`}
                    onClick={() => speakText(item.word, settings)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 active:bg-indigo-100 active:text-indigo-600 dark:bg-slate-800 dark:text-slate-300 select-none touch-manipulation"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800/80">
                  {renderStatusBadge(progress)}

                  <div className="flex items-center gap-2">
                    {isKilled ? (
                      <button
                        type="button"
                        onClick={() => onRestoreKilled(item.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-600 active:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 select-none touch-manipulation"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>恢复学习</span>
                      </button>
                    ) : null}

                    {item.deck === 'interest' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onEditInterest(item)}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 active:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 select-none touch-manipulation"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>编辑</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingWord(item)}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-600 active:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300 select-none touch-manipulation"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>删除</span>
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}

          {visibleCount < filteredWords.length ? (
            <button
              type="button"
              onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
              className="w-full rounded-2xl border border-slate-200 bg-white py-3 text-sm font-semibold text-slate-700 active:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 select-none touch-manipulation"
            >
              加载更多（剩余 {filteredWords.length - visibleCount} 词）
            </button>
          ) : null}
        </div>
      )}

      <ConfirmModal
        open={!!deletingWord}
        title="删除兴趣词条？"
        description={
          deletingWord ? (
            <>
              确认删除「<strong>{deletingWord.word}</strong>
              」吗？该词条及其学习进度将被移除。
            </>
          ) : null
        }
        confirmLabel="确认删除"
        danger
        onCancel={() => setDeletingWord(null)}
        onConfirm={() => {
          if (deletingWord) {
            onDeleteInterest(deletingWord.id);
          }
          setDeletingWord(null);
        }}
      />
    </div>
  );
}
