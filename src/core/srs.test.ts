import { describe, expect, it } from 'vitest';
import {
  addDays,
  calculateNextProgress,
  getRatingPreviews,
  getStudyDate,
  isWordBedtimeTarget,
  isWordDue,
  isWordLearnedToday,
  reinsertAfterAgain,
  restoreKilledProgress,
} from './srs';
import type { WordProgress } from '../types/vocab';

describe('getStudyDate (04:00 local cutoff)', () => {
  it('treats 03:59 as previous study day', () => {
    const dt = new Date(2026, 10, 27, 3, 59, 0);
    expect(getStudyDate(dt)).toBe('2026-11-26');
  });

  it('treats 04:00 as current study day', () => {
    const dt = new Date(2026, 10, 27, 4, 0, 0);
    expect(getStudyDate(dt)).toBe('2026-11-27');
  });

  it('adds days safely across month boundaries', () => {
    expect(addDays('2026-11-27', 4)).toBe('2026-12-01');
  });
});

describe('calculateNextProgress (4-tier SRS + kill)', () => {
  const today = '2026-11-27';

  it('handles good progression: rep1=1d, rep2=4d, rep3=round(interval*ease)', () => {
    const r1 = calculateNextProgress(undefined, 'w1', 'good', { today });
    expect(r1.progress.reps).toBe(1);
    expect(r1.progress.interval).toBe(1);
    expect(r1.progress.ease).toBe(2.5);
    expect(r1.progress.nextReviewDate).toBe('2026-11-28');
    expect(r1.progress.learnedDate).toBe(today);
    expect(r1.requeueMode).toBe(false);

    const r2 = calculateNextProgress(r1.progress, 'w1', 'good', {
      today: '2026-11-28',
    });
    expect(r2.progress.reps).toBe(2);
    expect(r2.progress.interval).toBe(4);
    expect(r2.progress.nextReviewDate).toBe('2026-12-02');

    const r3 = calculateNextProgress(r2.progress, 'w1', 'good', {
      today: '2026-12-02',
    });
    expect(r3.progress.reps).toBe(3);
    expect(r3.progress.interval).toBe(10);
    expect(r3.progress.nextReviewDate).toBe('2026-12-12');
  });

  it('handles easy progression: rep1=4d, rep2=max(interval+2, round(interval*ease*1.3))', () => {
    const r1 = calculateNextProgress(undefined, 'w2', 'easy', { today });
    expect(r1.progress.reps).toBe(1);
    expect(r1.progress.ease).toBe(2.65);
    expect(r1.progress.interval).toBe(4);
    expect(r1.progress.nextReviewDate).toBe('2026-12-01');

    const r2 = calculateNextProgress(r1.progress, 'w2', 'easy', {
      today: '2026-12-01',
    });
    expect(r2.progress.reps).toBe(2);
    expect(r2.progress.ease).toBe(2.8);
    // round(4 * 2.8 * 1.3) = round(14.56) = 15
    expect(r2.progress.interval).toBe(15);
  });

  it('handles again: resets reps, increments lapses, records lastForgotDate, requeues', () => {
    const existing: WordProgress = {
      wordId: 'w3',
      status: 'review',
      reps: 3,
      interval: 10,
      ease: 2.5,
      lapses: 0,
      nextReviewDate: today,
      learnedDate: '2026-11-10',
      updatedAt: 1,
    };
    const res = calculateNextProgress(existing, 'w3', 'again', { today });
    expect(res.requeueMode).toBe('again');
    expect(res.progress.reps).toBe(0);
    expect(res.progress.lapses).toBe(1);
    expect(res.progress.ease).toBe(2.3);
    expect(res.progress.interval).toBe(1);
    expect(res.progress.nextReviewDate).toBe('2026-11-28');
    expect(res.progress.lastForgotDate).toBe(today);
    expect(isWordBedtimeTarget(res.progress, today)).toBe(true);

    // Subsequent good in the same session preserves lastForgotDate for bedtime sweep
    const recovered = calculateNextProgress(res.progress, 'w3', 'good', { today });
    expect(recovered.progress.lastForgotDate).toBe(today);
    expect(isWordBedtimeTarget(recovered.progress, today)).toBe(true);
  });

  it('handles hard for new word vs review word', () => {
    const rNew = calculateNextProgress(undefined, 'w4', 'hard', { today });
    expect(rNew.requeueMode).toBe('hard');
    expect(rNew.progress.status).toBe('learning');
    expect(rNew.progress.reps).toBe(0);
    expect(rNew.progress.interval).toBe(1);
    expect(rNew.progress.ease).toBe(2.35);

    // Same session second pass: clicking good should get 1 day (reps=1), not jump to 4 days
    const rSecondGood = calculateNextProgress(rNew.progress, 'w4', 'good', {
      today,
    });
    expect(rSecondGood.requeueMode).toBe(false);
    expect(rSecondGood.progress.reps).toBe(1);
    expect(rSecondGood.progress.interval).toBe(1);

    // Same session second pass: clicking hard again exits the session with 1 day
    const rSecondHard = calculateNextProgress(rNew.progress, 'w4', 'hard', {
      today,
    });
    expect(rSecondHard.requeueMode).toBe(false);
    expect(rSecondHard.progress.reps).toBe(1);
    expect(rSecondHard.progress.interval).toBe(1);

    const existingReview: WordProgress = {
      wordId: 'w4',
      status: 'review',
      reps: 3,
      interval: 10,
      ease: 2.5,
      lapses: 0,
      nextReviewDate: today,
      learnedDate: '2026-11-01',
      updatedAt: 1,
    };
    const rReview = calculateNextProgress(existingReview, 'w4', 'hard', { today });
    expect(rReview.requeueMode).toBe(false);
    expect(rReview.progress.reps).toBe(3);
    expect(rReview.progress.interval).toBe(12);
    expect(rReview.progress.ease).toBe(2.35);
  });

  it('handles kill without counting toward today new limit and supports restore', () => {
    const killed = calculateNextProgress(undefined, 'w5', 'kill', { today });
    expect(killed.progress.status).toBe('killed');
    expect(killed.progress.learnedDate).toBeUndefined();
    expect(isWordLearnedToday(killed.progress, today)).toBe(false);
    expect(isWordDue(killed.progress, today)).toBe(false);
    expect(isWordBedtimeTarget(killed.progress, today)).toBe(false);

    // Restoring a never-learned killed word resets it back to undefined (brand new)
    expect(restoreKilledProgress(killed.progress, today)).toBeUndefined();
  });

  it('provides accurate rating previews and again reinsertion', () => {
    const previews = getRatingPreviews(undefined, 'w6', today);
    expect(previews).toEqual({
      again: '本轮重现',
      hard: '1天后',
      good: '1天后',
      easy: '4天后',
    });

    const queue = ['a', 'b', 'c', 'd', 'e'];
    expect(reinsertAfterAgain(queue, 'X', 3)).toEqual([
      'a',
      'b',
      'c',
      'X',
      'd',
      'e',
    ]);
    expect(reinsertAfterAgain(['a', 'b'], 'X', 4)).toEqual(['a', 'b', 'X']);
  });
});
