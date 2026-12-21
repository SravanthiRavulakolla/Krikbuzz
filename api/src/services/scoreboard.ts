import { ExtraType } from '../db/models';

export interface BallLike {
  seq: number;
  innings: number;
  over: number;
  ballInOver: number;
  legal: boolean;
  runsBat: number;
  extras: number;
  extraType: ExtraType;
  wicket: boolean;
  wicketType?: string | null;
  batter: string;
  bowler: string;
  nonStriker: string;
  commentary?: string | null;
}

export interface InningsScoreboard {
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: number;
  fours: number;
  sixes: number;
  targetRuns: number | null;
  requiredRunRate: number | null;
  battingWinProb: number;
  lastBall: BallLike | null;
  recentBalls: BallLike[];
}

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completedOvers}.${rem}`;
}

export function computeRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs / legalBalls) * 6).toFixed(2));
}

export function computeWinProbability(params: {
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversLimit: number;
  targetRuns: number | null;
}): number {
  const { innings, runs, wickets, legalBalls, oversLimit, targetRuns } = params;
  const maxBalls = oversLimit * 6;
  const rr = computeRunRate(runs, legalBalls);

  if (innings === 2 && targetRuns !== null) {
    if (runs >= targetRuns) return 100;
    const ballsLeft = Math.max(0, maxBalls - legalBalls);
    if (wickets >= 10 || ballsLeft === 0) return 0;
    const runsNeeded = targetRuns - runs;
    const rrr = (runsNeeded / ballsLeft) * 6;
    const raw = 50 + (rr - rrr) * 6 + (5 - wickets) * 2.5;
    return Math.round(Math.max(5, Math.min(95, raw)));
  }

  // Innings 1 momentum around a par T20 run rate of 8.0
  if (legalBalls === 0) return 50;
  const raw = 50 + (rr - 8.0) * 4 - wickets * 3.2;
  return Math.round(Math.max(10, Math.min(90, raw)));
}

export function computeScoreboard(
  balls: BallLike[],
  options: { innings?: number; oversLimit?: number; targetRuns?: number | null } = {}
): InningsScoreboard {
  const oversLimit = options.oversLimit ?? 20;
  const targetRuns = options.targetRuns ?? null;
  const activeInnings =
    options.innings ?? (balls.length > 0 ? balls[balls.length - 1].innings : 1);

  const inningsBalls = balls.filter((b) => b.innings === activeInnings);

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;
  let fours = 0;
  let sixes = 0;

  for (const b of inningsBalls) {
    runs += b.runsBat + b.extras;
    extras += b.extras;
    if (b.wicket) wickets += 1;
    if (b.legal) legalBalls += 1;
    if (b.runsBat === 4) fours += 1;
    if (b.runsBat === 6) sixes += 1;
  }

  const overs = formatOvers(legalBalls);
  const runRate = computeRunRate(runs, legalBalls);

  let requiredRunRate: number | null = null;
  if (activeInnings === 2 && targetRuns !== null) {
    const ballsLeft = Math.max(0, oversLimit * 6 - legalBalls);
    const runsNeeded = Math.max(0, targetRuns - runs);
    requiredRunRate =
      ballsLeft > 0 ? Number(((runsNeeded / ballsLeft) * 6).toFixed(2)) : null;
  }

  const battingWinProb = computeWinProbability({
    innings: activeInnings,
    runs,
    wickets,
    legalBalls,
    oversLimit,
    targetRuns,
  });

  const lastBall = inningsBalls.length > 0 ? inningsBalls[inningsBalls.length - 1] : null;
  const recentBalls = inningsBalls.slice(-12);

  return {
    innings: activeInnings,
    runs,
    wickets,
    legalBalls,
    overs,
    runRate,
    extras,
    fours,
    sixes,
    targetRuns,
    requiredRunRate,
    battingWinProb,
    lastBall,
    recentBalls,
  };
}
