import crypto from 'crypto';
import { env } from '../config/env';
import {
  BallModel,
  ExtraType,
  IBall,
  MatchModel,
  PredictionModel,
  nextMatchSeq,
} from '../db/models';
import { getRedis, redisKey } from '../db/redis';
import { publishMatchEvent } from './eventBus';
import { computeScoreboard } from './scoreboard';

const IND_BATTERS = [
  'R. Sharma',
  'Y. Jaiswal',
  'V. Kohli',
  'S. Yadav',
  'R. Pant',
  'H. Pandya',
  'R. Jadeja',
  'A. Patel',
  'K. Yadav',
  'J. Bumrah',
  'A. Singh',
];

const AUS_BATTERS = [
  'T. Head',
  'M. Marsh',
  'S. Smith',
  'G. Maxwell',
  'M. Stoinis',
  'T. David',
  'M. Wade',
  'P. Cummins',
  'M. Starc',
  'A. Zampa',
  'J. Hazlewood',
];

const IND_BOWLERS = ['J. Bumrah', 'A. Singh', 'H. Pandya', 'K. Yadav', 'A. Patel', 'R. Jadeja'];
const AUS_BOWLERS = ['M. Starc', 'J. Hazlewood', 'P. Cummins', 'A. Zampa', 'G. Maxwell', 'M. Stoinis'];
const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'caught behind', 'run out'];

export interface SimulateOverride {
  runsBat?: number;
  extras?: number;
  extraType?: ExtraType;
  wicket?: boolean;
  wicketType?: string | null;
  legal?: boolean;
}

type OverEndHook = (params: {
  matchId: string;
  loopNumber: number;
  innings: number;
  over: number;
}) => Promise<void>;

type InningsEndHook = (params: {
  matchId: string;
  loopNumber: number;
  innings: number;
}) => Promise<void>;

type CommentaryHook = (ball: IBall) => void;
type WicketHook = (ball: IBall) => Promise<void>;

let overEndHook: OverEndHook | null = null;
let inningsEndHook: InningsEndHook | null = null;
let commentaryHook: CommentaryHook | null = null;
let wicketHook: WicketHook | null = null;

export function setSimulatorHooks(hooks: {
  onOverEnd?: OverEndHook;
  onInningsEnd?: InningsEndHook;
  onBallCreated?: CommentaryHook;
  onWicket?: WicketHook;
}): void {
  if (hooks.onOverEnd) overEndHook = hooks.onOverEnd;
  if (hooks.onInningsEnd) inningsEndHook = hooks.onInningsEnd;
  if (hooks.onBallCreated) commentaryHook = hooks.onBallCreated;
  if (hooks.onWicket) wicketHook = hooks.onWicket;
}

function pickRandomOutcome(): {
  legal: boolean;
  runsBat: number;
  extras: number;
  extraType: ExtraType;
  wicket: boolean;
  wicketType: string | null;
} {
  const r = Math.random();
  if (r < 0.04) {
    return { legal: false, runsBat: 0, extras: 1, extraType: 'wide', wicket: false, wicketType: null };
  }
  if (r < 0.06) {
    return { legal: false, runsBat: 1, extras: 1, extraType: 'noball', wicket: false, wicketType: null };
  }
  if (r < 0.09) {
    return {
      legal: true,
      runsBat: 0,
      extras: 1,
      extraType: Math.random() < 0.5 ? 'bye' : 'legbye',
      wicket: false,
      wicketType: null,
    };
  }
  if (r < 0.14) {
    const wt = WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)];
    return { legal: true, runsBat: 0, extras: 0, extraType: 'none', wicket: true, wicketType: wt };
  }
  if (r < 0.42) {
    return { legal: true, runsBat: 0, extras: 0, extraType: 'none', wicket: false, wicketType: null };
  }
  if (r < 0.75) {
    return { legal: true, runsBat: 1, extras: 0, extraType: 'none', wicket: false, wicketType: null };
  }
  if (r < 0.85) {
    return { legal: true, runsBat: 2, extras: 0, extraType: 'none', wicket: false, wicketType: null };
  }
  if (r < 0.95) {
    return { legal: true, runsBat: 4, extras: 0, extraType: 'none', wicket: false, wicketType: null };
  }
  return { legal: true, runsBat: 6, extras: 0, extraType: 'none', wicket: false, wicketType: null };
}

export async function simulateSingleBall(
  matchId: string,
  override?: SimulateOverride
): Promise<{ ball: IBall; scoreboard: ReturnType<typeof computeScoreboard> }> {
  const match = await MatchModel.findById(matchId);
  if (!match) {
    throw new Error(`Match ${matchId} not found`);
  }

  let currentBalls = await BallModel.find({
    matchId,
    loopNumber: match.loopNumber,
    innings: match.currentInnings,
  })
    .sort({ seq: 1 })
    .lean();

  let board = computeScoreboard(currentBalls, {
    innings: match.currentInnings,
    oversLimit: match.oversLimit,
    targetRuns: match.targetRuns,
  });

  const maxLegalBalls = match.oversLimit * 6;
  const inningsDone =
    board.wickets >= 10 ||
    board.legalBalls >= maxLegalBalls ||
    (match.currentInnings === 2 &&
      match.targetRuns !== null &&
      board.runs >= match.targetRuns);

  if (inningsDone) {
    if (match.currentInnings === 1) {
      match.currentInnings = 2;
      match.targetRuns = board.runs + 1;
      await match.save();
    } else {
      // Loop forever: increment loopNumber, reset to innings 1, keep seq increasing
      match.loopNumber += 1;
      match.currentInnings = 1;
      match.targetRuns = null;
      await match.save();
      // Clear previous loop predictions so unique index {userId, matchId, innings, over} stays active
      await PredictionModel.deleteMany({ matchId, loopNumber: { $lt: match.loopNumber } });
    }
    currentBalls = [];
    board = computeScoreboard([], {
      innings: match.currentInnings,
      oversLimit: match.oversLimit,
      targetRuns: match.targetRuns,
    });
  }

  const legalInInnings = board.legalBalls;
  const over = Math.floor(legalInInnings / 6) + 1;
  const legalInCurrentOver = legalInInnings % 6;

  const outcome = override
    ? {
        legal:
          override.legal ??
          (override.extraType !== 'wide' && override.extraType !== 'noball'),
        runsBat: override.runsBat ?? 0,
        extras: override.extras ?? 0,
        extraType: override.extraType ?? ('none' as ExtraType),
        wicket: override.wicket ?? false,
        wicketType: override.wicket ? (override.wicketType ?? 'caught') : null,
      }
    : pickRandomOutcome();

  const ballInOver = legalInCurrentOver + 1;
  const battingLineup = match.currentInnings === 1 ? IND_BATTERS : AUS_BATTERS;
  const bowlingLineup = match.currentInnings === 1 ? AUS_BOWLERS : IND_BOWLERS;

  const strikerIdx = Math.min(board.wickets, battingLineup.length - 1);
  const nonStrikerIdx = Math.min(board.wickets + 1, battingLineup.length - 1);
  const swapStrike = (legalInInnings + board.runs) % 2 === 1;
  const batter = swapStrike ? battingLineup[nonStrikerIdx] : battingLineup[strikerIdx];
  const nonStriker = swapStrike ? battingLineup[strikerIdx] : battingLineup[nonStrikerIdx];
  const bowler = bowlingLineup[(over - 1) % bowlingLineup.length];

  const seq = await nextMatchSeq(matchId);

  const created = await BallModel.create({
    matchId,
    seq,
    loopNumber: match.loopNumber,
    innings: match.currentInnings,
    over,
    ballInOver,
    legal: outcome.legal,
    runsBat: outcome.runsBat,
    extras: outcome.extras,
    extraType: outcome.extraType,
    wicket: outcome.wicket,
    wicketType: outcome.wicketType,
    batter,
    bowler,
    nonStriker,
    commentary: null,
  });

  const ballObj = created.toObject();
  const updatedBalls = [...currentBalls, ballObj];
  const updatedScoreboard = computeScoreboard(updatedBalls, {
    innings: match.currentInnings,
    oversLimit: match.oversLimit,
    targetRuns: match.targetRuns,
  });

  // Update match.lastSeq concurrently with publishing the ball event
  await Promise.all([
    MatchModel.updateOne({ _id: matchId }, { $set: { lastSeq: seq } }),
    publishMatchEvent({
      type: 'ball',
      matchId,
      seq: ballObj.seq,
      ball: ballObj,
      scoreboard: updatedScoreboard,
      match: {
        id: match._id,
        title: match.title,
        teamA: match.teamA,
        teamB: match.teamB,
        oversLimit: match.oversLimit,
        currentInnings: match.currentInnings,
        loopNumber: match.loopNumber,
        targetRuns: match.targetRuns,
        lastSeq: seq,
      },
    }),
  ]);

  if (commentaryHook) {
    commentaryHook(ballObj);
  }

  if (ballObj.wicket && wicketHook) {
    void wicketHook(ballObj).catch((err) => {
      console.error('[Simulator] wicketHook error:', (err as Error).message);
    });
  }

  // Trigger over-end scoring if this legal ball completed the over
  if (outcome.legal && legalInCurrentOver + 1 === 6 && overEndHook) {
    await overEndHook({
      matchId,
      loopNumber: match.loopNumber,
      innings: match.currentInnings,
      over,
    });
  }

  // Trigger innings-end summary hook (G2)
  const endedNow =
    updatedScoreboard.wickets >= 10 ||
    updatedScoreboard.legalBalls >= maxLegalBalls ||
    (match.currentInnings === 2 &&
      match.targetRuns !== null &&
      updatedScoreboard.runs >= match.targetRuns);

  if (endedNow && inningsEndHook) {
    void inningsEndHook({
      matchId,
      loopNumber: match.loopNumber,
      innings: match.currentInnings,
    }).catch((err) => {
      console.error('[Simulator] inningsEndHook error:', err);
    });
  }

  return { ball: ballObj, scoreboard: updatedScoreboard };
}

class DemoSimulatorRunner {
  private timer: NodeJS.Timeout | null = null;
  private readonly instanceId = `${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  private running = false;
  private lastTickAt: Date | null = null;
  private isLeader = false;
  private lockUnavailableLogged = false;

  private async acquireOrRenewLock(): Promise<boolean> {
    const lockKey = redisKey('sim:lock:demo');
    const ttlMs = Math.max(8000, env.SIMULATOR_INTERVAL_MS * 3);
    try {
      const redis = getRedis();
      if (redis.status !== 'ready') {
        // If Redis isn't connected yet, fallback to local single-process run
        this.isLeader = true;
        return true;
      }

      const lua = `
        if redis.call("get", KEYS[1]) == ARGV[1] then
          return redis.call("pexpire", KEYS[1], ARGV[2])
        else
          return redis.call("set", KEYS[1], ARGV[1], "PX", ARGV[2], "NX")
        end
      `;
      const res = await redis.eval(lua, 1, lockKey, this.instanceId, ttlMs);
      this.isLeader = res === 'OK' || res === 1;
      this.lockUnavailableLogged = false;
      return this.isLeader;
    } catch (err) {
      if (!this.lockUnavailableLogged) {
        console.warn('[Simulator] Redis lock check failed, running standalone:', (err as Error).message);
        this.lockUnavailableLogged = true;
      }
      this.isLeader = true;
      return true;
    }
  }

  start(): void {
    if (this.timer || !env.EFFECTIVE_SIMULATOR_ENABLED) return;
    this.running = true;

    const tick = async () => {
      if (!this.running) return;
      try {
        const leader = await this.acquireOrRenewLock();
        if (leader) {
          await simulateSingleBall('demo');
          this.lastTickAt = new Date();
        }
      } catch (err) {
        console.error('[Simulator] tick error:', (err as Error).message);
      }
    };

    // Start promptly after boot
    this.timer = setInterval(() => {
      void tick();
    }, env.SIMULATOR_INTERVAL_MS);
  }

  stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getState() {
    return {
      enabled: env.EFFECTIVE_SIMULATOR_ENABLED,
      running: this.running,
      isLeader: this.isLeader,
      instanceId: this.instanceId,
      intervalMs: env.SIMULATOR_INTERVAL_MS,
      lastTickAt: this.lastTickAt?.toISOString() ?? null,
    };
  }
}

export const demoSimulator = new DemoSimulatorRunner();
