import { Ball } from './types';

export interface BattingRow {
  batter: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissal: string | null;
  isCurrent: boolean;
  isStriker: boolean;
}

export interface BowlingRow {
  bowler: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
  isCurrent: boolean;
}

export interface ScorecardTables {
  batting: BattingRow[];
  bowling: BowlingRow[];
  extras: number;
  totalRuns: number;
  totalWickets: number;
  overs: string;
  fromSeq: number | null;
  toSeq: number | null;
  currentOverBalls: Ball[];
  currentOverNumber: number;
  ballsLeftInOver: number;
}

function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export function computeScorecardTables(
  allBalls: Ball[],
  activeLoopNumber?: number,
  activeInnings?: number
): ScorecardTables {
  if (allBalls.length === 0) {
    return {
      batting: [],
      bowling: [],
      extras: 0,
      totalRuns: 0,
      totalWickets: 0,
      overs: '0.0',
      fromSeq: null,
      toSeq: null,
      currentOverBalls: [],
      currentOverNumber: 1,
      ballsLeftInOver: 6,
    };
  }

  const latestOverall = allBalls[allBalls.length - 1];
  const loop = activeLoopNumber ?? latestOverall.loopNumber;
  const innings = activeInnings ?? latestOverall.innings;

  const balls = allBalls.filter((b) => {
    if (loop !== undefined && b.loopNumber !== undefined && b.loopNumber !== loop) return false;
    return b.innings === innings;
  });

  if (balls.length === 0) {
    return {
      batting: [],
      bowling: [],
      extras: 0,
      totalRuns: 0,
      totalWickets: 0,
      overs: '0.0',
      fromSeq: null,
      toSeq: null,
      currentOverBalls: [],
      currentOverNumber: 1,
      ballsLeftInOver: 6,
    };
  }

  const lastBall = balls[balls.length - 1];
  const battersMap = new Map<
    string,
    {
      batter: string;
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      isOut: boolean;
      dismissal: string | null;
    }
  >();

  const bowlersMap = new Map<
    string,
    {
      bowler: string;
      legalBalls: number;
      runs: number;
      wickets: number;
    }
  >();

  let extras = 0;
  let totalRuns = 0;
  let totalWickets = 0;
  let totalLegalBalls = 0;

  for (const b of balls) {
    totalRuns += b.runsBat + b.extras;
    extras += b.extras;
    if (b.legal) totalLegalBalls += 1;
    if (b.wicket) totalWickets += 1;

    // Ensure non-striker appears in batting table order too
    if (!battersMap.has(b.batter)) {
      battersMap.set(b.batter, {
        batter: b.batter,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissal: null,
      });
    }
    if (b.nonStriker && !battersMap.has(b.nonStriker)) {
      battersMap.set(b.nonStriker, {
        batter: b.nonStriker,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        isOut: false,
        dismissal: null,
      });
    }

    const batterRow = battersMap.get(b.batter)!;
    batterRow.runs += b.runsBat;
    if (b.extraType !== 'wide') {
      batterRow.balls += 1;
    }
    if (b.runsBat === 4) batterRow.fours += 1;
    if (b.runsBat === 6) batterRow.sixes += 1;
    if (b.wicket) {
      batterRow.isOut = true;
      batterRow.dismissal = b.wicketType
        ? `${b.wicketType} b ${b.bowler}`
        : `b ${b.bowler}`;
    }

    if (!bowlersMap.has(b.bowler)) {
      bowlersMap.set(b.bowler, {
        bowler: b.bowler,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
      });
    }
    const bowlerRow = bowlersMap.get(b.bowler)!;
    if (b.legal) bowlerRow.legalBalls += 1;
    bowlerRow.runs +=
      b.runsBat + (b.extraType === 'wide' || b.extraType === 'noball' ? b.extras : 0);
    if (b.wicket) bowlerRow.wickets += 1;
  }

  const batting: BattingRow[] = [...battersMap.values()].map((r) => {
    const isStriker = r.batter === lastBall.batter && !r.isOut;
    const isNonStriker = r.batter === lastBall.nonStriker && !r.isOut;
    return {
      ...r,
      strikeRate: r.balls > 0 ? Number(((r.runs / r.balls) * 100).toFixed(1)) : 0,
      isCurrent: isStriker || isNonStriker,
      isStriker,
    };
  });

  const bowling: BowlingRow[] = [...bowlersMap.values()].map((r) => ({
    ...r,
    overs: formatOvers(r.legalBalls),
    economy: r.legalBalls > 0 ? Number(((r.runs / r.legalBalls) * 6).toFixed(2)) : 0,
    isCurrent: r.bowler === lastBall.bowler,
  }));

  const currentOverNumber = Math.floor(totalLegalBalls / 6) + 1;
  const legalInCurrentOver = totalLegalBalls % 6;
  const ballsLeftInOver = 6 - legalInCurrentOver;
  // Show the in-progress over's balls; if an over just completed (0 legal balls in new over), show that just-finished over
  const displayOver = legalInCurrentOver === 0 && totalLegalBalls > 0 ? currentOverNumber - 1 : currentOverNumber;
  const currentOverBalls = balls.filter((b) => b.over === displayOver);

  return {
    batting,
    bowling,
    extras,
    totalRuns,
    totalWickets,
    overs: formatOvers(totalLegalBalls),
    fromSeq: balls[0].seq,
    toSeq: lastBall.seq,
    currentOverBalls,
    currentOverNumber,
    ballsLeftInOver,
  };
}
