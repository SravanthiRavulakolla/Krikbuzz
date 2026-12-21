import {
  BallModel,
  MatchModel,
  MatchScoreModel,
  PredictionBucket,
  PredictionModel,
  UserModel,
} from '../db/models';
import { publishMatchEvent } from './eventBus';

const BUCKETS: PredictionBucket[] = ['0-5', '6-10', '11+'];

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(
  predicted: PredictionBucket,
  actualRuns: number
): { points: number; outcome: 'exact' | 'adjacent' | 'miss'; actualBucket: PredictionBucket } {
  const actualBucket = bucketForRuns(actualRuns);
  const diff = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actualBucket));
  if (diff === 0) return { points: 10, outcome: 'exact', actualBucket };
  if (diff === 1) return { points: 3, outcome: 'adjacent', actualBucket };
  return { points: 0, outcome: 'miss', actualBucket };
}

export async function getLeaderboard(matchId: string) {
  const rows = await MatchScoreModel.find({ matchId })
    .sort({ points: -1, correctExact: -1, userName: 1 })
    .limit(25)
    .lean();

  return rows.map((r, idx) => ({
    rank: idx + 1,
    userId: r.userId.toString(),
    userName: r.userName,
    points: r.points,
    correctExact: r.correctExact,
    correctAdjacent: r.correctAdjacent,
  }));
}

export async function isOverLocked(params: {
  matchId: string;
  loopNumber: number;
  currentInnings: number;
  innings: number;
  over: number;
}): Promise<{ locked: boolean; reason?: string }> {
  const { matchId, loopNumber, currentInnings, innings, over } = params;

  if (innings < currentInnings) {
    return { locked: true, reason: 'Innings already completed' };
  }

  // If any delivery (legal or extra) in this innings has already been bowled for `over` or later, lock it
  const started = await BallModel.exists({
    matchId,
    loopNumber,
    innings,
    over: { $gte: over },
  });

  if (started) {
    return { locked: true, reason: `Over ${over} has already started` };
  }

  return { locked: false };
}

/**
 * Idempotently scores all pending predictions for a completed over and broadcasts updated leaderboard.
 */
export async function scoreOverPredictions(params: {
  matchId: string;
  loopNumber: number;
  innings: number;
  over: number;
}): Promise<void> {
  const { matchId, loopNumber, innings, over } = params;

  const overBalls = await BallModel.find({
    matchId,
    loopNumber,
    innings,
    over,
  }).lean();

  if (overBalls.length === 0) return;

  const actualRuns = overBalls.reduce((sum, b) => sum + b.runsBat + b.extras, 0);
  const actualBucket = bucketForRuns(actualRuns);

  const pending = await PredictionModel.find({
    matchId,
    loopNumber,
    innings,
    over,
    scoredAt: null,
  }).lean();

  let anyUpdated = false;
  for (const pred of pending) {
    const result = scorePrediction(pred.bucket, actualRuns);

    // Atomic conditional update guarantees idempotency: only 1 worker can claim scoredAt: null
    const claimed = await PredictionModel.findOneAndUpdate(
      { _id: pred._id, scoredAt: null },
      { $set: { pointsAwarded: result.points, scoredAt: new Date() } },
      { new: true }
    );

    if (!claimed) continue;
    anyUpdated = true;

    const user = await UserModel.findById(pred.userId).lean();
    await MatchScoreModel.findOneAndUpdate(
      { matchId, userId: pred.userId },
      {
        $setOnInsert: { userName: user?.name ?? 'Fan' },
        $inc: {
          points: result.points,
          correctExact: result.outcome === 'exact' ? 1 : 0,
          correctAdjacent: result.outcome === 'adjacent' ? 1 : 0,
        },
      },
      { upsert: true }
    );
  }

  if (anyUpdated) {
    const leaderboard = await getLeaderboard(matchId);
    await publishMatchEvent({
      type: 'leaderboard',
      matchId,
      innings,
      over,
      actualRuns,
      actualBucket,
      leaderboard,
    });
  }
}

export async function getActiveMatchForPrediction(matchId: string) {
  return MatchModel.findById(matchId).lean();
}
