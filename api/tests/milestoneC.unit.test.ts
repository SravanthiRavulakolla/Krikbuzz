import { describe, expect, it } from 'vitest';
import { checkKeywordModeration } from '../src/services/moderation';
import { bucketForRuns, scorePrediction } from '../src/services/predictions';
import { evaluateSlidingWindow } from '../src/services/rateLimit';

describe('Milestone C pure unit tests', () => {
  it('scores predictions accurately (10 exact, 3 adjacent, 0 miss)', () => {
    expect(bucketForRuns(0)).toBe('0-5');
    expect(bucketForRuns(5)).toBe('0-5');
    expect(bucketForRuns(6)).toBe('6-10');
    expect(bucketForRuns(10)).toBe('6-10');
    expect(bucketForRuns(11)).toBe('11+');

    expect(scorePrediction('0-5', 4)).toEqual({ points: 10, outcome: 'exact', actualBucket: '0-5' });
    expect(scorePrediction('0-5', 7)).toEqual({ points: 3, outcome: 'adjacent', actualBucket: '6-10' });
    expect(scorePrediction('0-5', 14)).toEqual({ points: 0, outcome: 'miss', actualBucket: '11+' });
    expect(scorePrediction('6-10', 12)).toEqual({ points: 3, outcome: 'adjacent', actualBucket: '11+' });
    expect(scorePrediction('11+', 15)).toEqual({ points: 10, outcome: 'exact', actualBucket: '11+' });
  });

  it('enforces sliding window rate limit (5 per 10 seconds)', () => {
    let timestamps: number[] = [];
    const base = 1_000_000;

    for (let i = 0; i < 5; i++) {
      const res = evaluateSlidingWindow(timestamps, base + i * 1000, 10_000, 5);
      expect(res.allowed).toBe(true);
      timestamps = res.activeTimestamps;
    }

    // 6th within 10s blocked
    const blocked = evaluateSlidingWindow(timestamps, base + 5000, 10_000, 5);
    expect(blocked.allowed).toBe(false);

    // After oldest expires (>10s), allowed again
    const allowedAgain = evaluateSlidingWindow(timestamps, base + 10_001, 10_000, 5);
    expect(allowedAgain.allowed).toBe(true);
  });

  it('detects English and Hinglish abuse without false positives on cricket chat', () => {
    expect(checkKeywordModeration('What a massive six by Kohli!')).toBe(false);
    expect(checkKeywordModeration('Great shot, classic cover drive')).toBe(false);
    expect(checkKeywordModeration('You are a fucking idiot')).toBe(true);
    expect(checkKeywordModeration('chutiya umpiring hai ye')).toBe(true);
    expect(checkKeywordModeration('bsdk slow over')).toBe(true);
  });
});
