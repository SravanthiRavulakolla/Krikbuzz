'use client';

import React, { useEffect, useState } from 'react';
import { ApiError, fetchMyPredictions, submitPrediction } from '@/lib/api';
import { LeaderboardEntry, MatchSummary, Prediction, PredictionBucket, Scoreboard, User } from '@/lib/types';

interface Props {
  match: MatchSummary | null;
  scoreboard: Scoreboard | null;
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

  useEffect(() => {
    if (!match || !token) {
      setMyPredictions([]);
      return;
    }
    fetchMyPredictions(match.id, token)
      .then((res) => setMyPredictions(res.predictions))
      .catch(() => {});
  }, [match?.id, match?.loopNumber, scoreboard?.legalBalls, token]);

  const existingForNextOver = myPredictions.find(
    (p) => p.innings === currentInnings && p.over === nextOver
  );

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
      <section className="rounded-xl border border-slate-800 bg-pitch-900 p-4">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h2 className="text-sm font-bold text-white">
            Predict Over {nextOver} (Innings {currentInnings})
          </h2>
          <span className="text-[11px] rounded-full bg-slate-800 px-2.5 py-0.5 text-slate-300">
            10 pts exact • 3 pts adjacent
          </span>
        </div>

        {!user ? (
          <div className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-pitch-950/60 p-3">
            <span className="text-xs text-slate-300">Sign in to predict runs & earn points.</span>
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              Sign in
            </button>
          </div>
        ) : existingForNextOver ? (
          <div className="mt-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
            You picked <strong>{existingForNextOver.bucket}</strong> for Over {nextOver}. Scoring
            updates automatically after the 6th legal ball.
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => (
              <button
                key={b.value}
                type="button"
                disabled={submitting}
                onClick={() => void handlePredict(b.value)}
                className="rounded-xl border border-slate-700 bg-pitch-800 px-2 py-3 text-center transition hover:border-emerald-400 hover:bg-pitch-700 disabled:opacity-50"
              >
                <div className="text-sm font-bold text-white">{b.label}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{b.hint}</div>
              </button>
            ))}
          </div>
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

      <section className="rounded-xl border border-slate-800 bg-pitch-900 p-4">
        <h3 className="text-sm font-bold text-white mb-3">Live Leaderboard</h3>
        {leaderboard.length === 0 ? (
          <p className="text-xs text-slate-400">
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
                  <span className="text-slate-400">{entry.correctExact} exact</span>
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
