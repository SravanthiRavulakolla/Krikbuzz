'use client';

import React, { useEffect, useState } from 'react';
import { ApiError, fetchMyPredictions, submitPrediction } from '@/lib/api';
import { ScorecardTables } from '@/lib/scorecard';
import {
  LeaderboardEntry,
  MatchSummary,
  Prediction,
  PredictionBucket,
  Scoreboard,
  User,
} from '@/lib/types';

interface Props {
  match: MatchSummary | null;
  scoreboard: Scoreboard | null;
  tables: ScorecardTables;
  leaderboard: LeaderboardEntry[];
  user: User | null;
  token: string | null;
  onOpenAuth: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: '0-5', label: '0–5 runs', hint: 'Tight over' },
  { value: '6-10', label: '6–10 runs', hint: 'Balanced' },
  { value: '11+', label: '11+ runs', hint: 'Big over' },
];

export function PredictionsPanel({
  match,
  scoreboard,
  tables,
  leaderboard,
  user,
  token,
  onOpenAuth,
}: Props) {
  const [myPredictions, setMyPredictions] = useState<Prediction[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const currentInnings = scoreboard?.innings ?? match?.currentInnings ?? 1;
  const currentOverStarted =
    scoreboard && scoreboard.legalBalls > 0
      ? Math.floor(scoreboard.legalBalls / 6) + 1
      : scoreboard?.lastBall?.over ?? 0;

  // Target the next unstarted over
  const nextOver = Math.min(match?.oversLimit ?? 20, currentOverStarted + 1);
  const ballsUntilLock = currentOverStarted === 0 ? 0 : tables.ballsLeftInOver;
  const estSecondsUntilLock = Math.round(ballsUntilLock * 2.5);

  useEffect(() => {
    if (!match || !token) {
      setMyPredictions([]);
      return;
    }
    fetchMyPredictions(match.id, token)
      .then((res) => setMyPredictions(res.predictions))
      .catch(() => {});
  }, [match?.id, match?.loopNumber, scoreboard?.legalBalls, token]);

  const existingForCurrentOver = myPredictions.find(
    (p) => p.innings === currentInnings && p.over === currentOverStarted
  );
  const existingForNextOver = myPredictions.find(
    (p) => p.innings === currentInnings && p.over === nextOver
  );
  const recentHistory = [...myPredictions].reverse().slice(0, 5);

  const handlePredict = async (bucket: PredictionBucket) => {
    if (!match) return;
    if (!token) {
      onOpenAuth();
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await submitPrediction(
        match.id,
        { innings: currentInnings, over: nextOver, bucket },
        token
      );
      setMyPredictions((prev) => [...prev, res.prediction]);
      setFeedback({
        type: 'ok',
        text: `Locked in ${bucket} runs for Innings ${currentInnings}, Over ${nextOver}!`,
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not submit prediction';
      setFeedback({ type: 'err', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Locked in-progress over indicator */}
      {currentOverStarted > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-700 bg-pitch-900/90 px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex shrink-0 items-center rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300 border border-amber-500/30">
              LOCKED
            </span>
            <span className="truncate text-slate-100">
              Over {currentOverStarted}
              {existingForCurrentOver ? ` · Pick: ${existingForCurrentOver.bucket}` : ' · Closed'}
            </span>
          </div>
          <span className="shrink-0 font-mono text-[11px] text-slate-300 tabular-nums">
            {ballsUntilLock} ball{ballsUntilLock === 1 ? '' : 's'} left
          </span>
        </div>
      )}

      {/* Next Over Prediction Card */}
      <section className="rounded-xl border border-slate-800 bg-pitch-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <h2 className="text-sm font-bold text-white">
            Predict Over {nextOver} (Inn {currentInnings})
          </h2>
          <span className="text-[11px] rounded-full bg-slate-800 px-2.5 py-0.5 text-slate-200">
            10 pts exact · 3 pts adjacent
          </span>
        </div>

        {/* Countdown to lock */}
        <p className="text-[11px] text-emerald-300 font-medium tabular-nums mb-3">
          {ballsUntilLock > 0
            ? `Locks when Over ${nextOver} starts — ${ballsUntilLock} legal ball${
                ballsUntilLock === 1 ? '' : 's'
              } (~${estSecondsUntilLock}s) left`
            : `Open now — locks on the first delivery of Over ${nextOver}`}
        </p>

        {!user ? (
          <div className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-pitch-950/60 p-3">
            <span className="text-xs text-slate-200">Sign in to predict runs & earn points.</span>
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              Sign in
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => {
              const isPicked = existingForNextOver?.bucket === b.value;
              const disabled = submitting || Boolean(existingForNextOver);
              return (
                <button
                  key={b.value}
                  type="button"
                  disabled={disabled}
                  aria-pressed={isPicked}
                  onClick={() => void handlePredict(b.value)}
                  className={`rounded-xl border px-2 py-3 text-center transition ${
                    isPicked
                      ? 'border-emerald-400 bg-emerald-500/20 text-white ring-1 ring-emerald-400/60'
                      : 'border-slate-700 bg-pitch-800 text-slate-100 hover:border-emerald-400 hover:bg-pitch-700 disabled:opacity-50'
                  }`}
                >
                  <div className="text-sm font-bold">{b.label}</div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    {isPicked ? '✓ Your pick' : b.hint}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {existingForNextOver && (
          <p className="mt-2.5 text-xs text-emerald-200">
            Picked <strong>{existingForNextOver.bucket}</strong> for Over {nextOver}. Points are
            awarded automatically after its 6th legal ball.
          </p>
        )}

        {feedback && (
          <p
            role="status"
            className={`mt-2.5 text-xs ${
              feedback.type === 'ok' ? 'text-emerald-300' : 'text-red-300'
            }`}
          >
            {feedback.text}
          </p>
        )}
      </section>

      {/* Personal Points History */}
      {user && recentHistory.length > 0 && (
        <section className="rounded-xl border border-slate-800 bg-pitch-900 p-4">
          <h3 className="text-sm font-bold text-white mb-2.5">Your Picks & Points</h3>
          <ul className="space-y-2">
            {recentHistory.map((p, idx) => {
              const scored = p.pointsAwarded !== null && p.pointsAwarded !== undefined;
              const ptsClass =
                p.pointsAwarded === 10
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40'
                  : p.pointsAwarded === 3
                    ? 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                    : scored
                      ? 'bg-slate-800 text-slate-300 border-slate-700'
                      : 'bg-sky-500/15 text-sky-200 border-sky-500/30';
              return (
                <li
                  key={p.id || p._id || `${p.innings}-${p.over}-${idx}`}
                  className="flex items-center justify-between rounded-lg border border-slate-800 bg-pitch-950/60 px-3 py-2 text-xs"
                >
                  <span className="text-slate-200">
                    Inn {p.innings} · Over {p.over} —{' '}
                    <strong className="text-white">{p.bucket} runs</strong>
                  </span>
                  <span className={`rounded-full border px-2 py-0.5 font-mono font-bold tabular-nums ${ptsClass}`}>
                    {scored ? `+${p.pointsAwarded} pts` : 'Pending'}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Live Leaderboard */}
      <section className="rounded-xl border border-slate-800 bg-pitch-900 p-4">
        <h3 className="text-sm font-bold text-white mb-3">Live Leaderboard</h3>
        {leaderboard.length === 0 ? (
          <p className="text-xs text-slate-300">
            No scored predictions yet — lock in the next over to top the table!
          </p>
        ) : (
          <ol className="space-y-2">
            {leaderboard.map((entry) => (
              <li
                key={entry.userId}
                className="flex items-center justify-between rounded-lg border border-slate-800 bg-pitch-950/50 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="font-mono font-bold text-amber-300 w-5">#{entry.rank}</span>
                  <span className="truncate font-medium text-slate-100">{entry.userName}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0 tabular-nums">
                  <span className="text-slate-300">{entry.correctExact} exact</span>
                  <span className="font-bold text-emerald-300">{entry.points} pts</span>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
