import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Upload,
  Volume2,
} from 'lucide-react';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  applyAudioSession,
  isSpeechSupported,
  speakText,
} from '../services/speech';
import { validateBackupData } from '../services/storage';
import type {
  AppBackupData,
  AppMeta,
  UserSettings,
  WordItem,
  WordMeaning,
  WordProgress,
} from '../types/vocab';

interface SettingsPageProps {
  settings: UserSettings;
  interestWords: WordItem[];
  progressMap: Record<string, WordProgress>;
  customMeanings: Record<string, WordMeaning[]>;
  cet4Count: number;
  isFallbackCet4: boolean;
  meta: AppMeta;
  today: string;
  onUpdateSettings: (next: UserSettings) => void;
  onRecordExport: (isoTimestamp: string) => void;
  onImportBackup: (data: AppBackupData) => Promise<void>;
}

const DAILY_LIMIT_PRESETS = [20, 30, 40, 60];
const BATCH_SIZE_PRESETS = [5, 10, 15, 20];

function formatDateTime(iso: string | undefined): string {
  if (!iso) return '尚未备份过';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function SettingsPage({
  settings,
  interestWords,
  progressMap,
  customMeanings,
  cet4Count,
  isFallbackCet4,
  meta,
  today,
  onUpdateSettings,
  onRecordExport,
  onImportBackup,
}: SettingsPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingImport, setPendingImport] = useState<AppBackupData | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const progressCount = Object.keys(progressMap).length;
  const customMeaningsCount = Object.keys(customMeanings).length;
  const mixWithBackgroundAudio = settings.mixWithBackgroundAudio ?? true;
  const daysSinceLastExport = meta.lastExportedAt
    ? Math.floor(
        (Date.now() - new Date(meta.lastExportedAt).getTime()) /
          (1000 * 60 * 60 * 24),
      )
    : null;
  const shouldRemindBackup =
    (daysSinceLastExport !== null && daysSinceLastExport >= 7) ||
    (!meta.lastExportedAt && progressCount >= 10);

  const handleExport = () => {
    const exportedAt = new Date().toISOString();
    const payload: AppBackupData = {
      schemaVersion: 1,
      exportedAt,
      settings,
      interestWords,
      progressMap,
      customMeanings,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vocab-backup-${today}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    onRecordExport(exportedAt);
    setFeedback({
      type: 'success',
      text: `已导出全量备份 vocab-backup-${today}.json（建议存入 iCloud 云盘）`,
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      const validation = validateBackupData(parsed);
      if (!validation.valid) {
        setFeedback({ type: 'error', text: validation.error });
        return;
      }
      setFeedback(null);
      setPendingImport(validation.data);
    } catch {
      setFeedback({
        type: 'error',
        text: '无法解析所选文件，请确认它是有效的 JSON 备份文件。',
      });
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    await onImportBackup(pendingImport);
    setFeedback({
      type: 'success',
      text: `已成功恢复 ${Object.keys(pendingImport.progressMap).length} 条学习进度与 ${pendingImport.interestWords.length} 条兴趣词！`,
    });
    setPendingImport(null);
  };

  return (
    <div className="mx-auto flex min-h-full max-w-lg flex-col px-4 pb-28 pt-[calc(env(safe-area-inset-top)+28px)]">
      <header className="mb-4">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          设置与数据备份
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          纯本地存储、零登录秒开 · 建议定期导出 JSON 备份防丢
        </p>
      </header>

      {/* 超过 7 天未备份温和提醒 */}
      {shouldRemindBackup ? (
        <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {daysSinceLastExport !== null
              ? `距离上次导出备份已过去 ${daysSinceLastExport} 天，建议现在导出一份存到「文件 / iCloud 云盘」。`
              : `你已积累 ${progressCount} 条学习记录且尚未备份，建议导出一份 JSON 备份以防清理浏览器缓存丢失数据。`}
          </span>
        </div>
      ) : null}

      {/* 操作结果提示 */}
      {feedback ? (
        <div
          className={`mb-4 flex items-start gap-2.5 rounded-2xl border p-3.5 text-xs ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-200'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      {/* 数据防丢备份卡片 */}
      <section className="mb-5 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
          数据备份与恢复
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          当前本地数据：{progressCount} 条学习进度 · {interestWords.length} 条兴趣词
          {customMeaningsCount > 0 ? ` · ${customMeaningsCount} 条自定义释义` : ''}
        </p>
        <p className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">
          上次备份时间：{formatDateTime(meta.lastExportedAt)}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            className="flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 py-3 text-sm font-semibold text-white active:bg-indigo-700 dark:bg-indigo-500 select-none touch-manipulation"
          >
            <Download className="h-4 w-4" />
            <span>导出全量 JSON</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 py-3 text-sm font-semibold text-slate-700 active:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 select-none touch-manipulation"
          >
            <Upload className="h-4 w-4" />
            <span>导入恢复备份</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
      </section>

      {/* 学习参数设置 */}
      <section className="mb-5 space-y-5 rounded-3xl border border-slate-200/80 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-50">
          学习与朗读设置
        </h2>

        {/* 每日新词目标 */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
              每日新词目标
            </span>
            <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
              {settings.dailyNewLimit} 词 / 天
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {DAILY_LIMIT_PRESETS.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() =>
                  onUpdateSettings({ ...settings, dailyNewLimit: num })
                }
                className={`rounded-xl py-2 text-xs font-semibold transition-colors select-none touch-manipulation ${
                  settings.dailyNewLimit === num
                    ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {num} 词
              </button>
            ))}
          </div>
        </div>

        {/* 每组新词数 */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
              每组新词数量
            </span>
            <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
              {settings.batchSize} 词 / 组
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {BATCH_SIZE_PRESETS.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => onUpdateSettings({ ...settings, batchSize: num })}
                className={`rounded-xl py-2 text-xs font-semibold transition-colors select-none touch-manipulation ${
                  settings.batchSize === num
                    ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {num} 词
              </button>
            ))}
          </div>
        </div>

        {/* 正面自动朗读开关 */}
        <div className="flex items-center justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
          <div>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              正面自动朗读单词
            </p>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              切换卡片时在点击手势内同步触发，兼容 iOS Safari
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoSpeak}
            onClick={() =>
              onUpdateSettings({ ...settings, autoSpeak: !settings.autoSpeak })
            }
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors select-none touch-manipulation ${
              settings.autoSpeak
                ? 'bg-indigo-600 dark:bg-indigo-500'
                : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                settings.autoSpeak ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* 与背景音乐共存开关 */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div>
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              与背景音乐共存（听歌不打断）
            </p>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              开启后戴耳机可边听歌边背词；如需不戴耳机且开静音键外放，请关闭此项。
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={mixWithBackgroundAudio}
            onClick={() => {
              const nextValue = !mixWithBackgroundAudio;
              onUpdateSettings({
                ...settings,
                mixWithBackgroundAudio: nextValue,
              });
              applyAudioSession(nextValue);
            }}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors select-none touch-manipulation ${
              mixWithBackgroundAudio
                ? 'bg-indigo-600 dark:bg-indigo-500'
                : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                mixWithBackgroundAudio ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* 朗读语速滑块 */}
        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
              朗读语速
            </span>
            <span className="text-sm font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
              {settings.speechRate.toFixed(2)}x
            </span>
          </div>
          <input
            type="range"
            min={0.8}
            max={1.2}
            step={0.05}
            value={settings.speechRate}
            onChange={(e) =>
              onUpdateSettings({
                ...settings,
                speechRate: Number(e.target.value),
              })
            }
            className="w-full accent-indigo-600"
          />
          <div className="mt-1 flex justify-between text-[11px] text-slate-400">
            <span>0.8x 偏慢</span>
            <span>1.0x 标准</span>
            <span>1.2x 偏快</span>
          </div>
        </div>

        {/* 口音偏好与试听 */}
        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
              口音偏好
            </span>
            <button
              type="button"
              disabled={!isSpeechSupported()}
              onClick={() =>
                speakText('Lock in and stay consistent every day.', {
                  ...settings,
                  isExample: true,
                })
              }
              className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-600 active:bg-indigo-100 disabled:opacity-50 dark:bg-indigo-950/60 dark:text-indigo-300 select-none touch-manipulation"
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>试听发音</span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { value: 'en-US', label: '美式英语 (en-US)' },
                { value: 'en-GB', label: '英式英语 (en-GB)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() =>
                  onUpdateSettings({ ...settings, preferredAccent: opt.value })
                }
                className={`rounded-xl py-2.5 text-xs font-semibold transition-colors select-none touch-manipulation ${
                  settings.preferredAccent === opt.value
                    ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 应用状态信息 */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <p className="font-semibold text-slate-700 dark:text-slate-200">
          词库与离线状态
        </p>
        <ul className="mt-2 space-y-1">
          <li>
            四级静态词库：{cet4Count} 词
            {isFallbackCet4 ? '（当前为内置兜底测试词）' : '（已完整加载）'}
          </li>
          <li>兴趣支线词库：{interestWords.length} 词</li>
          <li>
            iPhone 推荐：在 Safari 点击底部「分享」→「添加到主屏幕」，获得全屏离线体验。
          </li>
        </ul>
      </section>

      {/* 导入确认弹窗 */}
      <ConfirmModal
        open={!!pendingImport}
        title="确认导入并覆盖本地数据？"
        description={
          pendingImport ? (
            <div className="space-y-1.5">
              <p>已校验通过备份文件（Schema v{pendingImport.schemaVersion}）：</p>
              <ul className="list-disc pl-5 text-slate-700 dark:text-slate-200">
                <li>
                  学习进度记录：
                  <strong>{Object.keys(pendingImport.progressMap).length}</strong>{' '}
                  条
                </li>
                <li>
                  兴趣支线词条：
                  <strong>{pendingImport.interestWords.length}</strong> 条
                </li>
                <li>备份时间：{formatDateTime(pendingImport.exportedAt)}</li>
              </ul>
              <p className="pt-1 text-xs text-rose-600 dark:text-rose-400">
                点击确认后将覆盖当前浏览器的所有学习记录、兴趣词和设置。
              </p>
            </div>
          ) : null
        }
        confirmLabel="确认恢复"
        onCancel={() => setPendingImport(null)}
        onConfirm={handleConfirmImport}
      />
    </div>
  );
}
