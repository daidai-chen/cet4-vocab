import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { WordItem } from '../types/vocab';

const PRESET_SOURCES = ['比赛采访', '说唱歌词', '文章生词'] as const;

interface InterestWordModalProps {
  open: boolean;
  editingWord: WordItem | null;
  onClose: () => void;
  onSave: (word: WordItem) => void;
}

export function InterestWordModal({
  open,
  editingWord,
  onClose,
  onSave,
}: InterestWordModalProps) {
  const [word, setWord] = useState('');
  const [phonetic, setPhonetic] = useState('');
  const [pos, setPos] = useState('');
  const [cn, setCn] = useState('');
  const [exampleEn, setExampleEn] = useState('');
  const [exampleCn, setExampleCn] = useState('');
  const [sourceChoice, setSourceChoice] = useState<string>('比赛采访');
  const [customSource, setCustomSource] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (editingWord) {
      setWord(editingWord.word);
      setPhonetic(editingWord.phonetic);
      setPos(editingWord.meanings[0]?.pos ?? '');
      setCn(editingWord.meanings.map((m) => m.cn).join('；'));
      setExampleEn(editingWord.examples[0]?.en ?? '');
      setExampleCn(editingWord.examples[0]?.cn ?? '');
      if (
        PRESET_SOURCES.includes(
          editingWord.source as (typeof PRESET_SOURCES)[number],
        )
      ) {
        setSourceChoice(editingWord.source);
        setCustomSource('');
      } else if (editingWord.source.trim()) {
        setSourceChoice('自定义');
        setCustomSource(editingWord.source);
      } else {
        setSourceChoice('比赛采访');
        setCustomSource('');
      }
      setNote(editingWord.note);
    } else {
      setWord('');
      setPhonetic('');
      setPos('');
      setCn('');
      setExampleEn('');
      setExampleCn('');
      setSourceChoice('比赛采访');
      setCustomSource('');
      setNote('');
    }
  }, [open, editingWord]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedWord = word.trim();
    const trimmedCn = cn.trim();
    if (!trimmedWord) {
      setError('请填写英文单词或短语');
      return;
    }
    if (!trimmedCn) {
      setError('请填写核心中文释义');
      return;
    }

    const finalSource =
      sourceChoice === '自定义' ? customSource.trim() : sourceChoice;
    const trimmedExampleEn = exampleEn.trim();
    const trimmedExampleCn = exampleCn.trim();

    const item: WordItem = {
      id:
        editingWord?.id ??
        `interest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      deck: 'interest',
      word: trimmedWord,
      phonetic: phonetic.trim(),
      meanings: [{ pos: pos.trim(), cn: trimmedCn }],
      examples: trimmedExampleEn
        ? [{ en: trimmedExampleEn, cn: trimmedExampleCn }]
        : [],
      source: finalSource,
      note: note.trim(),
    };

    onSave(item);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl dark:bg-slate-900 sm:rounded-3xl safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
            {editingWord ? '编辑兴趣词条' : '快速收录兴趣词'}
          </h2>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 active:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              单词 / 短语 <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={word}
              onChange={(e) => setWord(e.target.value)}
              placeholder="如 lock in / take it for granted"
              autoFocus
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                中文释义 <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={cn}
                onChange={(e) => setCn(e.target.value)}
                placeholder="核心意思，2 秒能反应过来"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-base text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                词性（选填）
              </label>
              <input
                type="text"
                value={pos}
                onChange={(e) => setPos(e.target.value)}
                placeholder="短语 / v"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-base text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              来源标签
            </label>
            <div className="flex flex-wrap gap-2">
              {[...PRESET_SOURCES, '自定义'].map((tag) => {
                const selected = sourceChoice === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSourceChoice(tag)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors select-none touch-manipulation ${
                      selected
                        ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                        : 'bg-slate-100 text-slate-600 active:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
            {sourceChoice === '自定义' ? (
              <input
                type="text"
                value={customSource}
                onChange={(e) => setCustomSource(e.target.value)}
                placeholder="输入自定义来源，如 播客 / 美剧"
                className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            ) : null}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              英文例句（选填，支持直接粘贴）
            </label>
            <textarea
              rows={2}
              value={exampleEn}
              onChange={(e) => setExampleEn(e.target.value)}
              placeholder="粘贴遇到的原句..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                例句翻译（选填）
              </label>
              <input
                type="text"
                value={exampleCn}
                onChange={(e) => setExampleCn(e.target.value)}
                placeholder="例句中文翻译"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                音标（选填）
              </label>
              <input
                type="text"
                value={phonetic}
                onChange={(e) => setPhonetic(e.target.value)}
                placeholder="为空时卡片自动隐藏"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              语境笔记（选填）
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="记录说话语气、使用场景或搭配..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {error ? (
            <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          ) : null}

          <div className="flex gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 bg-white py-3 text-sm font-medium text-slate-700 active:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              取消
            </button>
            <button
              type="submit"
              className="flex-[2] rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white active:bg-indigo-700 dark:bg-indigo-500"
            >
              {editingWord ? '保存修改' : '保存并加入待学'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
