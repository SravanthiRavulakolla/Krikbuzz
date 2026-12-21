import { describe, expect, it } from 'vitest';
import {
  computeRunRate,
  computeScoreboard,
  computeWinProbability,
  formatOvers,
} from '../src/services/scoreboard';

describe('Scoreboard pure functions', () => {
  it('formats overs from legal balls only', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(5)).toBe('0.5');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(7)).toBe('1.1');
    expect(formatOvers(120)).toBe('20.0');
  });

  it('computes run rate safely including zero balls', () => {
    expect(computeRunRate(0, 0)).toBe(0);
    expect(computeRunRate(12, 6)).toBe(12);
    expect(computeRunRate(15, 9)).toBe(10);
  });

  it('keeps overs at 0.0 and runRate at 0 when only wides/no-balls are bowled', () => {
    const balls = [
      { seq: 1, innings: 1, over: 1, ballInOver: 1, legal: false, runsBat: 0, extras: 1, extraType: 'wide' as const, wicket: false, batter: 'A', bowler: 'B', nonStriker: 'C' },
      { seq: 2, innings: 1, over: 1, ballInOver: 1, legal: false, runsBat: 2, extras: 1, extraType: 'noball' as const, wicket: false, batter: 'A', bowler: 'B', nonStriker: 'C' },
    ];
    const sb = computeScoreboard(balls, { innings: 1, oversLimit: 20 });
    expect(sb.runs).toBe(4);
    expect(sb.legalBalls).toBe(0);
    expect(sb.overs).toBe('0.0');
    expect(sb.runRate).toBe(0);
  });

  it('handles wides, no-balls, byes, leg-byes, wickets, and over rollover accurately', () => {
    const balls = [
      { seq: 1, innings: 1, over: 1, ballInOver: 1, legal: true, runsBat: 4, extras: 0, extraType: 'none' as const, wicket: false, batter: 'A', bowler: 'B', nonStriker: 'C' },
      { seq: 2, innings: 1, over: 1, ballInOver: 2, legal: false, runsBat: 0, extras: 1, extraType: 'wide' as const, wicket: false, batter: 'A', bowler: 'B', nonStriker: 'C' },
      { seq: 3, innings: 1, over: 1, ballInOver: 2, legal: false, runsBat: 4, extras: 1, extraType: 'noball' as const, wicket: false, batter: 'A', bowler: 'B', nonStriker: 'C' },
      { seq: 4, innings: 1, over: 1, ballInOver: 2, legal: true, runsBat: 0, extras: 1, extraType: 'bye' as const, wicket: false, batter: 'A', bowler: 'B', nonStriker: 'C' },
      { seq: 5, innings: 1, over: 1, ballInOver: 3, legal: true, runsBat: 0, extras: 2, extraType: 'legbye' as const, wicket: false, batter: 'C', bowler: 'B', nonStriker: 'A' },
      { seq: 6, innings: 1, over: 1, ballInOver: 4, legal: true, runsBat: 0, extras: 0, extraType: 'none' as const, wicket: true, batter: 'C', bowler: 'B', nonStriker: 'A' },
      { seq: 7, innings: 1, over: 1, ballInOver: 5, legal: true, runsBat: 6, extras: 0, extraType: 'none' as const, wicket: false, batter: 'D', bowler: 'B', nonStriker: 'A' },
      { seq: 8, innings: 1, over: 1, ballInOver: 6, legal: true, runsBat: 0, extras: 0, extraType: 'none' as const, wicket: false, batter: 'D', bowler: 'B', nonStriker: 'A' },
      { seq: 9, innings: 1, over: 2, ballInOver: 1, legal: true, runsBat: 1, extras: 0, extraType: 'none' as const, wicket: false, batter: 'A', bowler: 'E', nonStriker: 'D' },
    ];

    const sb = computeScoreboard(balls, { innings: 1, oversLimit: 20 });
    expect(sb.runs).toBe(20);
    expect(sb.wickets).toBe(1);
    expect(sb.legalBalls).toBe(7);
    expect(sb.overs).toBe('1.1');
    expect(sb.extras).toBe(5);
    expect(sb.fours).toBe(2);
    expect(sb.sixes).toBe(1);
    expect(sb.runRate).toBe(17.14);
  });

  it('computes innings 2 required run rate and win probability by formula', () => {
    const balls = [
      { seq: 10, innings: 2, over: 1, ballInOver: 1, legal: true, runsBat: 6, extras: 0, extraType: 'none' as const, wicket: false, batter: 'A', bowler: 'B', nonStriker: 'C' },
      { seq: 11, innings: 2, over: 1, ballInOver: 2, legal: true, runsBat: 6, extras: 0, extraType: 'none' as const, wicket: false, batter: 'A', bowler: 'B', nonStriker: 'C' },
    ];
    const sb = computeScoreboard(balls, { innings: 2, oversLimit: 20, targetRuns: 150 });
    expect(sb.requiredRunRate).toBeGreaterThan(0);
    expect(sb.battingWinProb).toBeGreaterThan(50);
    expect(
      computeWinProbability({
        innings: 2,
        runs: 150,
        wickets: 2,
        legalBalls: 100,
        oversLimit: 20,
        targetRuns: 150,
      })
    ).toBe(100);
  });
});
