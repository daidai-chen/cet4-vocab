import { Volume2 } from 'lucide-react';
import type { WordItem } from '../types/vocab';

interface FlashCardProps {
  word: WordItem;
  flipped: boolean;
  onFlip: () => void;
  onSpeakWord: () => void;
  onSpeakExample: (sentence: string) => void;
}

export function FlashCard({
  word,
  flipped,
  onFlip,
  onSpeakWord,
  onSpeakExample,
}: FlashCardProps) {
  const examplesToShow = word.examples.slice(0, 2);
  const hasContext = Boolean(word.source.trim() || word.note.trim());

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
          onClick={(e) => {
            e.stopPropagation();
            onSpeakWord();
          }}
          className="mt-4 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-5 py-2.5 text-sm font-medium text-indigo-600 transition-colors active:bg-indigo-100 dark:bg-indigo-950/70 dark:text-indigo-300 dark:active:bg-indigo-900/80 select-none touch-manipulation"
        >
          <Volume2 className="h-5 w-5" />
          <span>重读一遍</span>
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
          onClick={onSpeakWord}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 transition-colors active:bg-indigo-100 dark:bg-indigo-950/70 dark:text-indigo-300 dark:active:bg-indigo-900/80 select-none touch-manipulation"
        >
          <Volume2 className="h-5 w-5" />
        </button>
      </div>

      {/* 核心释义区 */}
      <div className="mt-4 space-y-2.5">
        {word.meanings.length > 0 ? (
          word.meanings.map((meaning, idx) => (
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
          {examplesToShow.map((example, idx) => (
            <div
              key={idx}
              className="rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800/60"
            >
              <button
                type="button"
                onClick={() => onSpeakExample(example.en)}
                className="flex w-full items-start gap-2 text-left text-[15px] leading-relaxed text-slate-800 active:text-indigo-600 dark:text-slate-100 dark:active:text-indigo-300 select-none touch-manipulation"
              >
                <Volume2 className="mt-1 h-4 w-4 shrink-0 text-indigo-500/80 dark:text-indigo-400/80" />
                <span>{example.en}</span>
              </button>
              {example.cn ? (
                <p className="mt-1.5 pl-6 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  {example.cn}
                </p>
              ) : null}
            </div>
          ))}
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
    </div>
  );
}
