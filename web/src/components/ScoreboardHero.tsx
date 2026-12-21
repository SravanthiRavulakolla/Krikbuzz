'use client';

import React, { useEffect, useState } from 'react';
import { MatchSummary, Scoreboard } from '@/lib/types';

interface Props {
  match: MatchSummary | null;
  scoreboard: Scoreboard | null;
  loading: boolean;
}

export function ScoreboardHero({ match, scoreboard, loading }: Props) {
  const [pop, setPop] = useState(false);

  useEffect(() => {
    if (!scoreboard) return;
    setPop(true);
    const t = setTimeout(() => setPop(false), 400);
    return () => clearTimeout(t);
  }, [scoreboard?.runs, scoreboard?.wickets, scoreboard?.legalBalls]);

  if (loading && !scoreboard) {
    return (
      <section
        aria-label="Scoreboard loading"
        className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 animate-pulse"
      >
        <div className="h-4 w-44 rounded bg-slate-800 mb-3" />
        <div className="h-10 w-36 rounded bg-slate-800 mb-2" />
        <div className="h-3 w-full rounded bg-slate-800" />
      </section>
    );
  }

  if (!match || !scoreboard) {
    return (
      <section className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 text-sm text-slate-400">
        No live match data available yet.
      </section>
    );
  }

  const battingTeam = scoreboard.innings === 1 ? match.teamA : match.teamB;
  const bowlingTeam = scoreboard.innings === 1 ? match.teamB : match.teamA;
  const winProb = scoreboard.battingWinProb;
  const lastBall = scoreboard.lastBall;

  return (
    <section
      aria-label="Live scoreboard"
      className="rounded-2xl border border-slate-800/90 bg-gradient-to-br from-pitch-900 via-pitch-900 to-pitch-800 p-4 shadow-xl"
    >
      <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-semibold text-emerald-300 border border-emerald-500/30">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            LIVE
          </span>
          <span className="truncate font-medium text-slate-200">{match.title}</span>
        </div>
        <span className="shrink-0 rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-slate-300">
          Inn {scoreboard.innings} • Loop #{match.loopNumber}
        </span>
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
            {battingTeam} batting vs {bowlingTeam}
          </div>
          <div className="mt-1 flex items-baseline gap-2.5">
            <span
              className={`text-4xl font-extrabold tracking-tight tabular-nums text-white ${
                pop ? 'animate-score-pop text-emerald-300' : ''
              }`}
            >
              {scoreboard.runs}/{scoreboard.wickets}
            </span>
            <span className="text-lg font-semibold tabular-nums text-slate-300">
              ({scoreboard.overs}/{match.oversLimit})
            </span>
          </div>
        </div>

        <div className="text-right tabular-nums">
          <div className="text-xs text-slate-400">CRR</div>
          <div className="text-lg font-bold text-emerald-300">{scoreboard.runRate.toFixed(2)}</div>
          {scoreboard.targetRuns !== null && (
            <div className="text-xs text-amber-300 mt-0.5">
              Target {scoreboard.targetRuns}
              {scoreboard.requiredRunRate !== null ? ` • RRR ${scoreboard.requiredRunRate.toFixed(2)}` : ''}
            </div>
          )}
        </div>
      </div>

      {lastBall && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-300">
          <span className="rounded-md bg-slate-800/80 px-2 py-1">
            Batter: <strong className="text-white">{lastBall.batter}</strong>
          </span>
          <span className="rounded-md bg-slate-800/80 px-2 py-1">
            Bowler: <strong className="text-white">{lastBall.bowler}</strong>
          </span>
          <span className="rounded-md bg-slate-800/80 px-2 py-1 tabular-nums">
            4s: {scoreboard.fours} • 6s: {scoreboard.sixes} • Ext: {scoreboard.extras}
          </span>
        </div>
      )}

      {/* Formula-driven Win Probability / Momentum Bar */}
      <div className="mt-4">
        <div className="flex justify-between text-[11px] font-medium text-slate-300 mb-1">
          <span>
            {battingTeam} Momentum {winProb}%
          </span>
          <span>
            {bowlingTeam} {100 - winProb}%
          </span>
        </div>
        <div
          className="h-2 w-full overflow-hidden rounded-full bg-slate-800 flex"
          role="progressbar"
          aria-label={`${battingTeam} momentum ${winProb} percent`}
          aria-valuenow={winProb}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
            style={{ width: `${winProb}%` }}
          />
          <div
            className="bg-slate-600 transition-all duration-500"
            style={{ width: `${100 - winProb}%` }}
          />
        </div>
      </div>
    </section>
  );
}
