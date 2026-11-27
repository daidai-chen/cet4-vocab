import type { ReviewRating, StudyMode } from '../types/vocab';

interface RatingBarProps {
  mode: StudyMode;
  flipped: boolean;
  previews: Record<ReviewRating, string>;
  onReveal: () => void;
  onRate: (rating: ReviewRating) => void;
  onBedtimeAnswer: (remembered: boolean) => void;
}

const RATING_BUTTONS: {
  rating: ReviewRating;
  label: string;
  classes: string;
}[] = [
  {
    rating: 'again',
    label: '忘了',
    classes:
      'bg-rose-50 text-rose-700 border-rose-200 active:bg-rose-100 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900/80 dark:active:bg-rose-900/70',
  },
  {
    rating: 'hard',
    label: '模糊',
    classes:
      'bg-amber-50 text-amber-700 border-amber-200 active:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-900/80 dark:active:bg-amber-900/70',
  },
  {
    rating: 'good',
    label: '认识',
    classes:
      'bg-emerald-50 text-emerald-700 border-emerald-200 active:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900/80 dark:active:bg-emerald-900/70',
  },
  {
    rating: 'easy',
    label: '太简单',
    classes:
      'bg-sky-50 text-sky-700 border-sky-200 active:bg-sky-100 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-900/80 dark:active:bg-sky-900/70',
  },
];

export function RatingBar({
  mode,
  flipped,
  previews,
  onReveal,
  onRate,
  onBedtimeAnswer,
}: RatingBarProps) {
  if (!flipped) {
    return (
      <div className="pt-3 safe-bottom">
        <button
          type="button"
          onClick={onReveal}
          className="w-full rounded-2xl bg-indigo-600 py-4 text-base font-semibold text-white shadow-sm transition-transform active:scale-[0.98] active:bg-indigo-700 dark:bg-indigo-500 dark:active:bg-indigo-600 select-none touch-manipulation"
        >
          查看释义
        </button>
      </div>
    );
  }

  if (mode === 'bedtime') {
    return (
      <div className="grid grid-cols-2 gap-3 pt-3 safe-bottom">
        <button
          type="button"
          onClick={() => onBedtimeAnswer(false)}
          className="flex flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 py-3.5 text-rose-700 transition-transform active:scale-[0.98] active:bg-rose-100 dark:border-rose-900/80 dark:bg-rose-950/60 dark:text-rose-300 select-none touch-manipulation"
        >
          <span className="text-base font-semibold">还是忘</span>
          <span className="mt-0.5 text-[11px] opacity-75">放回本轮末尾</span>
        </button>
        <button
          type="button"
          onClick={() => onBedtimeAnswer(true)}
          className="flex flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 py-3.5 text-emerald-700 transition-transform active:scale-[0.98] active:bg-emerald-100 dark:border-emerald-900/80 dark:bg-emerald-950/60 dark:text-emerald-300 select-none touch-manipulation"
        >
          <span className="text-base font-semibold">记住了</span>
          <span className="mt-0.5 text-[11px] opacity-75">移出本轮</span>
        </button>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-4 gap-2 pt-3 safe-bottom">
      {RATING_BUTTONS.map(({ rating, label, classes }) => (
        <button
          key={rating}
          type="button"
          onClick={() => onRate(rating)}
          className={`flex min-h-[64px] flex-col items-center justify-center rounded-2xl border px-1 py-2.5 transition-transform active:scale-[0.97] select-none touch-manipulation ${classes}`}
        >
          <span className="text-[15px] font-semibold leading-tight">{label}</span>
          <span className="mt-1 text-[11px] leading-none opacity-75">
            {previews[rating]}
          </span>
        </button>
      ))}
    </div>
  );
}
