import { useEffect, useState } from 'react';
import { ExternalLink, Pencil, Plus, Trash2, Volume2, X } from 'lucide-react';
import type { WordItem, WordMeaning } from '../types/vocab';

interface FlashCardProps {
  word: WordItem;
  customMeanings?: WordMeaning[];
  flipped: boolean;
  onFlip: () => void;
  onSaveCustomMeanings?: (meanings: WordMeaning[] | undefined) => void;
  onSpeakWord: (onEnd?: () => void) => void;
  onSpeakExample: (sentence: string, onEnd?: () => void) => void;
}

export function FlashCard({
  word,
  customMeanings,
  flipped,
  onFlip,
  onSaveCustomMeanings,
  onSpeakWord,
  onSpeakExample,
}: FlashCardProps) {
  const [playingWord, setPlayingWord] = useState(false);
  const [playingExampleIdx, setPlayingExampleIdx] = useState<number | null>(
    null,
  );
  const [editingOpen, setEditingOpen] = useState(false);
  const [draftMeanings, setDraftMeanings] = useState<WordMeaning[]>([]);
  const [editError, setEditError] = useState<string | null>(null);

  const isCustom = Boolean(customMeanings && customMeanings.length > 0);
  const displayMeanings = isCustom ? customMeanings! : word.meanings;
  const cambridgeUrl = `https://dictionary.cambridge.org/dictionary/english-chinese-simplified/${encodeURIComponent(word.word.trim())}`;

  // 切换卡片或翻面时清理局部播放高亮态与编辑弹窗
  useEffect(() => {
    setPlayingWord(false);
    setPlayingExampleIdx(null);
    setEditingOpen(false);
    setEditError(null);
  }, [word.id, flipped]);

  const openMeaningEditor = (e: React.MouseEvent) => {
    e.stopPropagation();
    const source =
      displayMeanings.length > 0
        ? displayMeanings.map((m) => ({ pos: m.pos, cn: m.cn }))
        : [{ pos: '', cn: '' }];
    setDraftMeanings(source);
    setEditError(null);
    setEditingOpen(true);
  };

  const handleDraftChange = (
    index: number,
    field: 'pos' | 'cn',
    value: string,
  ) => {
    setDraftMeanings((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item,
      ),
    );
    if (editError) setEditError(null);
  };

  const handleAddDraftRow = () => {
    setDraftMeanings((prev) => [...prev, { pos: '', cn: '' }]);
  };

  const handleRemoveDraftRow = (index: number) => {
    setDraftMeanings((prev) => {
      if (prev.length <= 1) return [{ pos: '', cn: '' }];
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const handleSaveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftMeanings
      .map((m) => ({ pos: m.pos.trim(), cn: m.cn.trim() }))
      .filter((m) => m.cn.length > 0);
    if (cleaned.length === 0) {
      setEditError('请至少填写一条中文释义');
      return;
    }
    onSaveCustomMeanings?.(cleaned);
    setEditingOpen(false);
    setEditError(null);
  };

  const handleResetDefault = () => {
    onSaveCustomMeanings?.(undefined);
    setEditingOpen(false);
    setEditError(null);
  };

  const examplesToShow = word.examples.slice(0, 2);
  const hasContext = Boolean(word.source.trim() || word.note.trim());

  const handleWordSpeakClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPlayingExampleIdx(null);
    setPlayingWord(true);
    onSpeakWord(() => setPlayingWord(false));
  };

  const handleExampleSpeakClick = (
    e: React.MouseEvent,
    sentence: string,
    idx: number,
  ) => {
    e.stopPropagation();
    setPlayingWord(false);
    setPlayingExampleIdx(idx);
    onSpeakExample(sentence, () => {
      setPlayingExampleIdx((current) => (current === idx ? null : current));
    });
  };

  if (!flipped) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={onFlip}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onFlip();
          }
        }}
        className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-slate-200/80 bg-white px-6 py-10 text-center shadow-sm transition-transform active:scale-[0.99] dark:border-slate-800 dark:bg-slate-900 select-none touch-manipulation cursor-pointer"
      >
        <div className="mb-3 flex flex-col items-center gap-2">
          <h1
            className={`font-bold tracking-tight text-slate-900 dark:text-slate-50 break-words max-w-full ${
              word.word.length > 18
                ? 'text-3xl leading-tight'
                : word.word.length > 12
                  ? 'text-4xl leading-tight'
                  : 'text-[42px] leading-tight'
            }`}
          >
            {word.word}
          </h1>

          {word.phonetic ? (
            <p className="text-base font-normal text-slate-500 dark:text-slate-400">
              {word.phonetic}
            </p>
          ) : null}
        </div>

        <button
          type="button"
          aria-label="朗读单词"
          onClick={handleWordSpeakClick}
          className={`mt-4 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-medium transition-colors select-none touch-manipulation ${
            playingWord
              ? 'bg-indigo-600 text-white dark:bg-indigo-500'
              : 'bg-indigo-50 text-indigo-600 active:bg-indigo-100 dark:bg-indigo-950/70 dark:text-indigo-300 dark:active:bg-indigo-900/80'
          }`}
        >
          <Volume2
            className={`h-5 w-5 ${playingWord ? 'animate-pulse' : ''}`}
          />
          <span>{playingWord ? '朗读中...' : '重读一遍'}</span>
        </button>

        <p className="mt-10 text-xs text-slate-400 dark:text-slate-500">
          2 秒内回想核心意思 · 点击卡片查看释义
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-y-auto rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 select-none touch-manipulation">
      {/* 顶部单词 + 音标 + 朗读 */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
        <div className="min-w-0 flex-1">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 break-words">
            {word.word}
          </h2>
          {word.phonetic ? (
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              {word.phonetic}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          aria-label="朗读单词"
          onClick={handleWordSpeakClick}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl transition-colors select-none touch-manipulation ${
            playingWord
              ? 'bg-indigo-600 text-white dark:bg-indigo-500'
              : 'bg-indigo-50 text-indigo-600 active:bg-indigo-100 dark:bg-indigo-950/70 dark:text-indigo-300 dark:active:bg-indigo-900/80'
          }`}
        >
          <Volume2
            className={`h-5 w-5 ${playingWord ? 'animate-pulse' : ''}`}
          />
        </button>
      </div>

      {/* 核心释义区 */}
      <div className="mt-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
              核心释义
            </span>
            {isCustom ? (
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-300">
                已自定义
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            <a
              href={cambridgeUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              aria-label={`在剑桥词典中查询 ${word.word}`}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 active:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-300 dark:active:bg-slate-700 select-none touch-manipulation"
            >
              <ExternalLink className="h-3 w-3" />
              <span>查词典</span>
            </a>

            {onSaveCustomMeanings ? (
              <button
                type="button"
                aria-label="编辑中文释义"
                onClick={openMeaningEditor}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 active:bg-indigo-50 active:text-indigo-600 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-300 dark:active:bg-indigo-950/70 dark:active:text-indigo-300 select-none touch-manipulation"
              >
                <Pencil className="h-3 w-3" />
                <span>编辑</span>
              </button>
            ) : null}
          </div>
        </div>

        {displayMeanings.length > 0 ? (
          displayMeanings.map((meaning, idx) => (
            <div key={idx} className="flex items-baseline gap-2.5">
              {meaning.pos ? (
                <span className="inline-block shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {meaning.pos}
                </span>
              ) : null}
              <p className="text-lg font-semibold leading-snug text-slate-900 dark:text-slate-100">
                {meaning.cn}
              </p>
            </div>
          ))
        ) : (
          <p className="text-sm text-slate-400">暂无中文释义</p>
        )}
      </div>

      {/* 双语例句区（最多 2 条，点击英文例句单句朗读） */}
      {examplesToShow.length > 0 ? (
        <div className="mt-5 space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-400 dark:text-slate-500">
              双语例句
            </span>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              点击英文可朗读
            </span>
          </div>
          {examplesToShow.map((example, idx) => {
            const isPlaying = playingExampleIdx === idx;
            return (
              <div
                key={idx}
                className={`rounded-2xl p-3.5 transition-colors ${
                  isPlaying
                    ? 'bg-indigo-50/80 ring-1 ring-indigo-300/80 dark:bg-indigo-950/40 dark:ring-indigo-700/70'
                    : 'bg-slate-50 dark:bg-slate-800/60'
                }`}
              >
                <button
                  type="button"
                  aria-label="朗读例句"
                  onClick={(e) => handleExampleSpeakClick(e, example.en, idx)}
                  className="flex w-full items-start gap-2.5 text-left text-[15px] leading-relaxed text-slate-800 active:text-indigo-600 dark:text-slate-100 dark:active:text-indigo-300 select-none touch-manipulation"
                >
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-all ${
                      isPlaying
                        ? 'scale-105 bg-indigo-600 text-white dark:bg-indigo-500'
                        : 'bg-indigo-100/70 text-indigo-600 dark:bg-indigo-950/70 dark:text-indigo-300'
                    }`}
                  >
                    <Volume2
                      className={`h-3.5 w-3.5 ${isPlaying ? 'animate-pulse' : ''}`}
                    />
                  </span>
                  <span className="flex-1">
                    {example.en}
                    {isPlaying ? (
                      <span className="ml-2 inline-block align-middle text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
                        朗读中...
                      </span>
                    ) : null}
                  </span>
                </button>
                {example.cn ? (
                  <p className="mt-1.5 pl-8 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {example.cn}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {/* 来源与笔记区（仅当 source 或 note 非空时显示） */}
      {hasContext ? (
        <div className="mt-4 rounded-2xl border border-indigo-100/80 bg-indigo-50/50 p-3.5 dark:border-indigo-900/50 dark:bg-indigo-950/30">
          <div className="flex flex-wrap items-center gap-2">
            {word.source.trim() ? (
              <span className="inline-flex items-center rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-900/70 dark:text-indigo-200">
                {word.source.trim()}
              </span>
            ) : null}
          </div>
          {word.note.trim() ? (
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {word.note.trim()}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* 随手改释义轻量弹窗 */}
      {editingOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 px-4 pt-16 backdrop-blur-[2px]"
          onClick={(e) => {
            e.stopPropagation();
            setEditingOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveDraft}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate text-base font-bold text-slate-900 dark:text-slate-50">
                  修改释义 · {word.word}
                </h3>
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  仅保存在本地，支持随 JSON 备份一起导出恢复
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭"
                onClick={() => setEditingOpen(false)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400 active:bg-slate-100 dark:active:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-[45dvh] space-y-2.5 overflow-y-auto pr-0.5">
              {draftMeanings.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={item.pos}
                    onChange={(e) =>
                      handleDraftChange(idx, 'pos', e.target.value)
                    }
                    placeholder="词性"
                    className="w-16 shrink-0 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={item.cn}
                    onChange={(e) =>
                      handleDraftChange(idx, 'cn', e.target.value)
                    }
                    placeholder="输入中文释义（如：放弃；抛弃）"
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    aria-label="删除该条释义"
                    onClick={() => handleRemoveDraftRow(idx)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-slate-400 active:bg-rose-50 active:text-rose-600 dark:active:bg-rose-950/60"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={handleAddDraftRow}
              className="mt-2.5 inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-xs font-medium text-indigo-600 active:bg-indigo-50 dark:text-indigo-400 dark:active:bg-indigo-950/50"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>补充一条释义</span>
            </button>

            {editError ? (
              <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                {editError}
              </p>
            ) : null}

            <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
              {isCustom ? (
                <button
                  type="button"
                  onClick={handleResetDefault}
                  className="rounded-xl px-2.5 py-2 text-xs font-medium text-slate-500 active:bg-slate-100 dark:text-slate-400 dark:active:bg-slate-800"
                >
                  恢复默认
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditingOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 active:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:active:bg-slate-800"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white active:bg-indigo-700 dark:bg-indigo-500"
                >
                  保存释义
                </button>
              </div>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
