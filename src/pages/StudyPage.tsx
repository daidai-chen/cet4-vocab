import { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, RotateCcw, Scissors } from 'lucide-react';
import { FlashCard } from '../components/FlashCard';
import { RatingBar } from '../components/RatingBar';
import {
  calculateNextProgress,
  getRatingPreviews,
  reinsertAfterAgain,
} from '../core/srs';
import { speakText, stopSpeech } from '../services/speech';
import type {
  DeckType,
  ReviewRating,
  StudyMode,
  UserSettings,
  WordItem,
  WordMeaning,
  WordProgress,
} from '../types/vocab';

interface StudyPageProps {
  deck: DeckType;
  mode: StudyMode;
  initialQueue: WordItem[];
  initialReservePool: WordItem[];
  progressMap: Record<string, WordProgress>;
  customMeanings: Record<string, WordMeaning[]>;
  settings: UserSettings;
  today: string;
  onUpdateProgress: (
    wordId: string,
    nextProgress: WordProgress | undefined,
  ) => void;
  onSaveCustomMeanings: (
    wordId: string,
    meanings: WordMeaning[] | undefined,
  ) => void;
  onExit: () => void;
}

interface UndoSnapshot {
  queue: WordItem[];
  reservePool: WordItem[];
  completedCount: number;
  killedCount: number;
  againCount: number;
  wordId: string;
  prevProgress: WordProgress | undefined;
  hadProgressUpdate: boolean;
}

const MODE_LABELS: Record<StudyMode, string> = {
  review: '旧词复习',
  new: '新词学习',
  bedtime: '睡前扫词',
};

export function StudyPage({
  deck,
  mode,
  initialQueue,
  initialReservePool,
  progressMap,
  customMeanings,
  settings,
  today,
  onUpdateProgress,
  onSaveCustomMeanings,
  onExit,
}: StudyPageProps) {
  const [queue, setQueue] = useState<WordItem[]>(initialQueue);
  const [reservePool, setReservePool] = useState<WordItem[]>(initialReservePool);
  const [flipped, setFlipped] = useState(false);
  const [completedCount, setCompletedCount] = useState(0);
  const [killedCount, setKilledCount] = useState(0);
  const [againCount, setAgainCount] = useState(0);
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const currentWord = queue[0];
  const currentProgress = currentWord ? progressMap[currentWord.id] : undefined;

  const previews = useMemo(() => {
    if (!currentWord) {
      return { again: '本轮重现', hard: '1天后', good: '1天后', easy: '4天后' };
    }
    return getRatingPreviews(currentProgress, currentWord.id, today);
  }, [currentProgress, currentWord, today]);

  const totalCount = completedCount + queue.length;
  const progressPct =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 100;

  const speakSynchronouslyIfEnabled = (nextWord: WordItem | undefined) => {
    if (nextWord && settings.autoSpeak) {
      speakText(nextWord.word, settings);
    } else if (!nextWord) {
      stopSpeech();
    }
  };

  const handleExit = () => {
    stopSpeech();
    onExit();
  };

  const handleRate = (rating: ReviewRating) => {
    if (!currentWord) return;

    const prevProgress = progressMap[currentWord.id];
    const { progress: nextProgress, requeueMode } = calculateNextProgress(
      prevProgress,
      currentWord.id,
      rating,
      { today },
    );

    const restQueue = queue.slice(1);
    let nextQueue: WordItem[];
    let nextCompleted = completedCount;
    let nextAgain = againCount;

    if (requeueMode === 'again') {
      nextQueue = reinsertAfterAgain(restQueue, currentWord);
      nextAgain += 1;
    } else if (requeueMode === 'hard') {
      // 新词选「模糊」放回本轮末尾再确认一次
      nextQueue = [...restQueue, currentWord];
    } else {
      nextQueue = restQueue;
      nextCompleted += 1;
    }

    // 关键：在点击回调内同步朗读下一张卡（遵守 iOS Safari 音频解锁规范）
    speakSynchronouslyIfEnabled(nextQueue[0]);

    setUndoStack((prev) => [
      ...prev,
      {
        queue: [...queue],
        reservePool: [...reservePool],
        completedCount,
        killedCount,
        againCount,
        wordId: currentWord.id,
        prevProgress: prevProgress ? { ...prevProgress } : undefined,
        hadProgressUpdate: true,
      },
    ]);

    onUpdateProgress(currentWord.id, nextProgress);
    setQueue(nextQueue);
    setCompletedCount(nextCompleted);
    setAgainCount(nextAgain);
    setFlipped(false);
    setToast(
      requeueMode === 'again'
        ? '已加入本轮重现队列与今晚睡前扫词'
        : requeueMode === 'hard'
          ? '新词将在本轮末尾再次巩固'
          : null,
    );
  };

  const handleBedtimeAnswer = (remembered: boolean) => {
    if (!currentWord) return;

    const restQueue = queue.slice(1);
    const nextQueue = remembered ? restQueue : [...restQueue, currentWord];
    const nextCompleted = remembered ? completedCount + 1 : completedCount;
    const nextAgain = remembered ? againCount : againCount + 1;

    // 同步朗读下一张卡
    speakSynchronouslyIfEnabled(nextQueue[0]);

    setUndoStack((prev) => [
      ...prev,
      {
        queue: [...queue],
        reservePool: [...reservePool],
        completedCount,
        killedCount,
        againCount,
        wordId: currentWord.id,
        prevProgress: progressMap[currentWord.id]
          ? { ...progressMap[currentWord.id] }
          : undefined,
        hadProgressUpdate: false,
      },
    ]);

    setQueue(nextQueue);
    setCompletedCount(nextCompleted);
    setAgainCount(nextAgain);
    setFlipped(false);
    setToast(remembered ? null : '已放回本轮末尾，稍后再过一遍');
  };

  const handleKill = () => {
    if (!currentWord) return;

    const prevProgress = progressMap[currentWord.id];
    const { progress: nextProgress } = calculateNextProgress(
      prevProgress,
      currentWord.id,
      'kill',
      { today },
    );

    const restQueue = queue.slice(1);
    let nextQueue = restQueue;
    let nextReservePool = reservePool;
    let replacementMessage = `已斩词「${currentWord.word}」`;

    // 新词模式下点击「斩词」：立即从词库补抽 1 个未学新词填补空位
    if (mode === 'new' && reservePool.length > 0) {
      const [replacement, ...remainingPool] = reservePool;
      nextQueue = [...restQueue, replacement];
      nextReservePool = remainingPool;
      replacementMessage = `已斩词「${currentWord.word}」，已自动补入 1 个新词`;
    }

    // 同步朗读下一张卡
    speakSynchronouslyIfEnabled(nextQueue[0]);

    setUndoStack((prev) => [
      ...prev,
      {
        queue: [...queue],
        reservePool: [...reservePool],
        completedCount,
        killedCount,
        againCount,
        wordId: currentWord.id,
        prevProgress: prevProgress ? { ...prevProgress } : undefined,
        hadProgressUpdate: true,
      },
    ]);

    onUpdateProgress(currentWord.id, nextProgress);
    setQueue(nextQueue);
    setReservePool(nextReservePool);
    setKilledCount((c) => c + 1);
    setFlipped(false);
    setToast(replacementMessage);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];

    // 同步朗读恢复后的卡片
    speakSynchronouslyIfEnabled(last.queue[0]);

    if (last.hadProgressUpdate) {
      onUpdateProgress(last.wordId, last.prevProgress);
    }
    setQueue(last.queue);
    setReservePool(last.reservePool);
    setCompletedCount(last.completedCount);
    setKilledCount(last.killedCount);
    setAgainCount(last.againCount);
    setUndoStack((prev) => prev.slice(0, -1));
    setFlipped(false);
    setToast('已撤销上一步操作');
  };

  return (
    <div className="mx-auto flex h-[100dvh] max-w-lg flex-col bg-slate-50 px-4 pb-3 pt-[calc(env(safe-area-inset-top)+24px)] dark:bg-slate-950">
      {/* 顶部状态栏：返回 + 进度 + 撤销 + 斩词 */}
      <header className="mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleExit}
          aria-label="返回今日学习"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-slate-700 shadow-sm active:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 select-none touch-manipulation"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <div className="min-w-0 flex-1 px-1">
          <div className="mb-1 flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>
              {deck === 'cet4' ? '四级主线' : '兴趣支线'} · {MODE_LABELS[mode]}
            </span>
            <span className="tabular-nums font-semibold text-slate-700 dark:text-slate-200">
              {completedCount} / {totalCount}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all duration-300 dark:bg-indigo-400"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            aria-label="撤销上一步"
            title="撤销上一步"
            className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors select-none touch-manipulation ${
              undoStack.length > 0
                ? 'bg-white text-slate-700 shadow-sm active:bg-slate-100 dark:bg-slate-900 dark:text-slate-200'
                : 'bg-slate-100 text-slate-300 dark:bg-slate-900/50 dark:text-slate-700'
            }`}
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          {currentWord ? (
            <button
              type="button"
              onClick={handleKill}
              className="inline-flex h-10 items-center gap-1 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 shadow-sm active:bg-rose-50 active:text-rose-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 select-none touch-manipulation"
            >
              <Scissors className="h-3.5 w-3.5" />
              <span>斩词</span>
            </button>
          ) : null}
        </div>
      </header>

      {/* 轻量提示条（支持快捷撤销） */}
      {toast ? (
        <div className="mb-2.5 flex items-center justify-between rounded-2xl bg-slate-800/90 px-3.5 py-2 text-xs text-white dark:bg-slate-800">
          <span className="truncate">{toast}</span>
          {undoStack.length > 0 ? (
            <button
              type="button"
              onClick={handleUndo}
              className="ml-3 shrink-0 font-semibold text-indigo-300 active:text-indigo-200"
            >
              撤销
            </button>
          ) : null}
        </div>
      ) : null}

      {/* 主体闪卡或完成态 */}
      {currentWord ? (
        <>
          <FlashCard
            word={currentWord}
            customMeanings={customMeanings[currentWord.id]}
            flipped={flipped}
            onFlip={() => setFlipped(true)}
            onSaveCustomMeanings={(nextMeanings) => {
              onSaveCustomMeanings(currentWord.id, nextMeanings);
              setToast(
                nextMeanings ? '已保存自定义释义' : '已恢复默认词典释义',
              );
            }}
            onSpeakWord={(onEnd) =>
              speakText(currentWord.word, { ...settings, onEnd })
            }
            onSpeakExample={(sentence, onEnd) =>
              speakText(sentence, {
                ...settings,
                isExample: true,
                onEnd,
              })
            }
          />

          {/* 单手拇指区撤回条（翻面前后均可见，与底部评分按钮保持清晰间距防误触） */}
          <div className="mt-2.5 mb-1 flex items-center justify-between px-1">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors select-none touch-manipulation ${
                undoStack.length > 0
                  ? 'border-indigo-200/90 bg-white text-indigo-600 shadow-sm active:bg-indigo-50 dark:border-indigo-900/70 dark:bg-slate-900 dark:text-indigo-300 dark:active:bg-indigo-950/60'
                  : 'border-transparent bg-transparent text-slate-300 dark:text-slate-700'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>
                撤回上一张
                {undoStack.length > 1 ? ` (${undoStack.length})` : ''}
              </span>
            </button>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">
              {flipped ? '按真实记忆程度作答' : '想不起可直接查看释义'}
            </span>
          </div>

          <RatingBar
            mode={mode}
            flipped={flipped}
            previews={previews}
            onReveal={() => setFlipped(true)}
            onRate={handleRate}
            onBedtimeAnswer={handleBedtimeAnswer}
          />
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-slate-200/80 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <h2 className="mt-4 text-2xl font-bold text-slate-900 dark:text-slate-50">
            本轮完成！
          </h2>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            {mode === 'bedtime'
              ? '睡前极速扫词已完成，安心休息吧'
              : '保持每天短时高频的节奏，记忆会越来越稳'}
          </p>

          <div className="mt-6 grid w-full grid-cols-3 gap-2 rounded-2xl bg-slate-50 p-3.5 dark:bg-slate-800/70">
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                本轮完成
              </p>
              <p className="mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-50">
                {completedCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                已斩熟词
              </p>
              <p className="mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-50">
                {killedCount}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                遗忘重练
              </p>
              <p className="mt-0.5 text-lg font-bold text-slate-900 dark:text-slate-50">
                {againCount}
              </p>
            </div>
          </div>

          {undoStack.length > 0 ? (
            <button
              type="button"
              onClick={handleUndo}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/80 py-3 text-sm font-semibold text-indigo-700 active:bg-indigo-100 dark:border-indigo-900/70 dark:bg-indigo-950/50 dark:text-indigo-300 select-none touch-manipulation"
            >
              <RotateCcw className="h-4 w-4" />
              <span>手滑点错？撤回上一张</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={handleExit}
            className={`${undoStack.length > 0 ? 'mt-3' : 'mt-7'} w-full rounded-2xl bg-indigo-600 py-3.5 text-base font-semibold text-white active:bg-indigo-700 dark:bg-indigo-500 select-none touch-manipulation`}
          >
            返回今日学习
          </button>
        </div>
      )}
    </div>
  );
}
