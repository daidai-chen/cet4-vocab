import { useCallback, useEffect, useMemo, useState } from 'react';
import { BottomNav } from './components/BottomNav';
import { InterestWordModal } from './components/InterestWordModal';
import { getStudyDate, restoreKilledProgress } from './core/srs';
import { DecksPage } from './pages/DecksPage';
import { HomePage } from './pages/HomePage';
import { SettingsPage } from './pages/SettingsPage';
import { StudyPage } from './pages/StudyPage';
import { loadCet4Deck, mergeDecks } from './services/deckLoader';
import {
  applyAudioSession,
  initSpeechVoices,
  speakText,
} from './services/speech';
import { storage } from './services/storage';
import {
  DEFAULT_SETTINGS,
  type AppBackupData,
  type AppMeta,
  type DeckType,
  type StudyMode,
  type TabKey,
  type UserSettings,
  type WordItem,
  type WordMeaning,
  type WordProgress,
} from './types/vocab';

interface ActiveSession {
  id: number;
  deck: DeckType;
  mode: StudyMode;
  queue: WordItem[];
  reservePool: WordItem[];
}

function readTabFromHash(): TabKey {
  if (typeof window === 'undefined') return 'home';
  const hash = window.location.hash.replace(/^#\/?/, '');
  if (hash === 'decks' || hash === 'settings' || hash === 'home') {
    return hash;
  }
  return 'home';
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>(readTabFromHash);
  const [activeDeck, setActiveDeck] = useState<DeckType>('cet4');

  const [cet4Words, setCet4Words] = useState<WordItem[]>([]);
  const [isFallbackCet4, setIsFallbackCet4] = useState(false);
  const [interestWords, setInterestWords] = useState<WordItem[]>([]);
  const [progressMap, setProgressMap] = useState<Record<string, WordProgress>>(
    {},
  );
  const [customMeanings, setCustomMeanings] = useState<
    Record<string, WordMeaning[]>
  >({});
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [meta, setMeta] = useState<AppMeta>({ initialized: false });

  const [activeSession, setActiveSession] = useState<ActiveSession | null>(null);
  const [interestModalOpen, setInterestModalOpen] = useState(false);
  const [editingInterestWord, setEditingInterestWord] =
    useState<WordItem | null>(null);

  // 每次渲染/切回前台时刷新学习日（凌晨 04:00 切分点）
  const [today, setToday] = useState<string>(() => getStudyDate());

  useEffect(() => {
    initSpeechVoices();

    let cancelled = false;
    async function bootstrap() {
      const [backupData, loadedMeta, cet4Result] = await Promise.all([
        storage.loadBackupData(),
        storage.loadMeta(),
        loadCet4Deck(),
      ]);
      if (cancelled) return;

      applyAudioSession(backupData.settings.mixWithBackgroundAudio ?? true);
      setSettings(backupData.settings);
      setInterestWords(backupData.interestWords);
      setProgressMap(backupData.progressMap);
      setCustomMeanings(backupData.customMeanings ?? {});
      setMeta(loadedMeta);
      setCet4Words(cet4Result.words);
      setIsFallbackCet4(cet4Result.isFallback);
      setLoading(false);
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // Hash 同步：避免 GitHub Pages 子路径刷新 404，同时支持浏览器前进/后退
  useEffect(() => {
    const onHashChange = () => {
      setActiveTab(readTabFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // 应用回到前台时更新学习日
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        setToday(getStudyDate());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const handleSelectTab = useCallback((tab: TabKey) => {
    setActiveTab(tab);
    const nextHash = `#/${tab}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, []);

  const decks = useMemo(
    () => mergeDecks(cet4Words, interestWords),
    [cet4Words, interestWords],
  );

  // 点击首页「开始复习 / 开始新词 / 睡前扫词」时，必须在 onClick 同步触发第 1 张卡朗读（iOS Safari 音频解锁规范）
  const handleStartSession = useCallback(
    (mode: StudyMode, queue: WordItem[], reservePool: WordItem[] = []) => {
      if (queue.length === 0) return;
      if (settings.autoSpeak) {
        speakText(queue[0].word, settings);
      }
      setToday(getStudyDate());
      setActiveSession({
        id: Date.now(),
        deck: activeDeck,
        mode,
        queue,
        reservePool,
      });
    },
    [activeDeck, settings],
  );

  const handleUpdateProgress = useCallback(
    (wordId: string, nextProgress: WordProgress | undefined) => {
      setProgressMap((prev) => {
        const next = { ...prev };
        if (nextProgress === undefined) {
          delete next[wordId];
        } else {
          next[wordId] = nextProgress;
        }
        void storage.saveProgress(next);
        return next;
      });
    },
    [],
  );

  const handleSaveCustomMeanings = useCallback(
    (wordId: string, meanings: WordMeaning[] | undefined) => {
      setCustomMeanings((prev) => {
        const next = { ...prev };
        if (!meanings || meanings.length === 0) {
          delete next[wordId];
        } else {
          next[wordId] = meanings;
        }
        void storage.saveCustomMeanings(next);
        return next;
      });
    },
    [],
  );

  const handleSaveInterestWord = useCallback((word: WordItem) => {
    setInterestWords((prev) => {
      const idx = prev.findIndex((item) => item.id === word.id);
      const next =
        idx >= 0
          ? prev.map((item) => (item.id === word.id ? word : item))
          : [word, ...prev];
      void storage.saveInterestWords(next);
      return next;
    });
  }, []);

  const handleDeleteInterestWord = useCallback((wordId: string) => {
    setInterestWords((prev) => {
      const next = prev.filter((item) => item.id !== wordId);
      void storage.saveInterestWords(next);
      return next;
    });
    setProgressMap((prev) => {
      if (!(wordId in prev)) return prev;
      const next = { ...prev };
      delete next[wordId];
      void storage.saveProgress(next);
      return next;
    });
    setCustomMeanings((prev) => {
      if (!(wordId in prev)) return prev;
      const next = { ...prev };
      delete next[wordId];
      void storage.saveCustomMeanings(next);
      return next;
    });
  }, []);

  const handleRestoreKilled = useCallback(
    (wordId: string) => {
      setProgressMap((prev) => {
        const restored = restoreKilledProgress(prev[wordId], today);
        const next = { ...prev };
        if (restored === undefined) {
          delete next[wordId];
        } else {
          next[wordId] = restored;
        }
        void storage.saveProgress(next);
        return next;
      });
    },
    [today],
  );

  const handleUpdateSettings = useCallback((next: UserSettings) => {
    setSettings(next);
    void storage.saveSettings(next);
  }, []);

  const handleRecordExport = useCallback((isoTimestamp: string) => {
    setMeta((prev) => {
      const next: AppMeta = { ...prev, initialized: true, lastExportedAt: isoTimestamp };
      void storage.saveMeta(next);
      return next;
    });
  }, []);

  const handleImportBackup = useCallback(async (data: AppBackupData) => {
    await storage.importBackupData(data);
    applyAudioSession(data.settings.mixWithBackgroundAudio ?? true);
    setSettings(data.settings);
    setInterestWords(data.interestWords);
    setProgressMap(data.progressMap);
    setCustomMeanings(data.customMeanings ?? {});
  }, []);

  if (loading) {
    return (
      <div className="flex h-[100dvh] flex-col items-center justify-center bg-slate-50 text-slate-500 dark:bg-slate-950 dark:text-slate-400">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
        <p className="mt-3 text-sm font-medium">正在加载词库...</p>
      </div>
    );
  }

  if (activeSession) {
    return (
      <StudyPage
        key={activeSession.id}
        deck={activeSession.deck}
        mode={activeSession.mode}
        initialQueue={activeSession.queue}
        initialReservePool={activeSession.reservePool}
        progressMap={progressMap}
        customMeanings={customMeanings}
        settings={settings}
        today={today}
        onUpdateProgress={handleUpdateProgress}
        onSaveCustomMeanings={handleSaveCustomMeanings}
        onExit={() => setActiveSession(null)}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {activeTab === 'home' ? (
        <HomePage
          activeDeck={activeDeck}
          onChangeDeck={setActiveDeck}
          decks={decks}
          progressMap={progressMap}
          settings={settings}
          today={today}
          isFallbackCet4={isFallbackCet4}
          onStartSession={handleStartSession}
          onOpenAddInterest={() => {
            setEditingInterestWord(null);
            setInterestModalOpen(true);
          }}
        />
      ) : null}

      {activeTab === 'decks' ? (
        <DecksPage
          activeDeck={activeDeck}
          onChangeDeck={setActiveDeck}
          decks={decks}
          progressMap={progressMap}
          customMeanings={customMeanings}
          settings={settings}
          onOpenAddInterest={() => {
            setEditingInterestWord(null);
            setInterestModalOpen(true);
          }}
          onEditInterest={(word) => {
            setEditingInterestWord(word);
            setInterestModalOpen(true);
          }}
          onDeleteInterest={handleDeleteInterestWord}
          onRestoreKilled={handleRestoreKilled}
        />
      ) : null}

      {activeTab === 'settings' ? (
        <SettingsPage
          settings={settings}
          interestWords={interestWords}
          progressMap={progressMap}
          customMeanings={customMeanings}
          cet4Count={cet4Words.length}
          isFallbackCet4={isFallbackCet4}
          meta={meta}
          today={today}
          onUpdateSettings={handleUpdateSettings}
          onRecordExport={handleRecordExport}
          onImportBackup={handleImportBackup}
        />
      ) : null}

      <BottomNav activeTab={activeTab} onSelectTab={handleSelectTab} />

      <InterestWordModal
        open={interestModalOpen}
        editingWord={editingInterestWord}
        onClose={() => {
          setInterestModalOpen(false);
          setEditingInterestWord(null);
        }}
        onSave={handleSaveInterestWord}
      />
    </div>
  );
}
