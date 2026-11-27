import { BookOpen, Home, Settings } from 'lucide-react';
import type { TabKey } from '../types/vocab';

interface BottomNavProps {
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
}

const NAV_ITEMS: { key: TabKey; label: string; icon: typeof Home }[] = [
  { key: 'home', label: '今日学习', icon: Home },
  { key: 'decks', label: '词库', icon: BookOpen },
  { key: 'settings', label: '设置备份', icon: Settings },
];

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  return (
    <nav
      aria-label="主导航"
      className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90 safe-bottom"
    >
      <div className="mx-auto flex max-w-lg items-center justify-around px-2 py-1.5">
        {NAV_ITEMS.map(({ key, label, icon: Icon }) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectTab(key)}
              className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl transition-colors select-none touch-manipulation ${
                active
                  ? 'text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500 active:text-slate-800 dark:text-slate-400 dark:active:text-slate-200'
              }`}
            >
              <Icon
                className={`h-5 w-5 transition-transform ${
                  active ? 'scale-105 stroke-[2.3]' : 'stroke-[1.9]'
                }`}
              />
              <span className="text-[11px] font-medium leading-none">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
