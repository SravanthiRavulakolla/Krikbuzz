'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { ScorecardTables } from '@/lib/scorecard';
import { MatchSummary, Scoreboard } from '@/lib/types';
import { BigMoment, ConnectionState } from '@/lib/useMatchSocket';
import { ballBadge } from './BallTimeline';

interface Props {
  match: MatchSummary | null;
  scoreboard: Scoreboard | null;
  tables: ScorecardTables;
  connectionState: ConnectionState;
  lastSeq: number;
  lastLatencyMs: number | null;
  bigMoment: BigMoment | null;
  loading: boolean;
}

export function ScoreboardHero({
  match,
  scoreboard,
  tables,
  connectionState,
  lastSeq,
  lastLatencyMs,
  bigMoment,
  loading,
}: Props) {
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
        className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 space-y-3 animate-pulse"
      >
        <div className="flex justify-between">
          <div className="h-5 w-40 rounded-full bg-slate-800" />
          <div className="h-5 w-24 rounded-full bg-slate-800" />
        </div>
        <div className="h-11 w-44 rounded bg-slate-800" />
        <div className="grid grid-cols-2 gap-2">
          <div className="h-12 rounded-lg bg-slate-800" />
          <div className="h-12 rounded-lg bg-slate-800" />
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-800" />
      </section>
    );
  }

  if (!match || !scoreboard) {
    return (
      <section className="rounded-2xl border border-slate-800 bg-pitch-900 p-4 space-y-3">
        <div className="h-5 w-36 rounded-full bg-slate-800 animate-pulse" />
        <div className="h-10 w-44 rounded bg-slate-800 animate-pulse" />
        <div className="h-2 w-full rounded-full bg-slate-800 animate-pulse" />
      </section>
    );
  }

  const battingTeam = scoreboard.innings === 1 ? match.teamA : match.teamB;
  const bowlingTeam = scoreboard.innings === 1 ? match.teamB : match.teamA;
  const winProb = scoreboard.battingWinProb;

  const currentBatters = tables.batting.filter((r) => r.isCurrent).slice(0, 2);
  const currentBowler = tables.bowling.find((r) => r.isCurrent) ?? null;

  const momentClass =
    bigMoment?.type === 'W'
      ? 'border-red-400/80 animate-card-glow [--glow-color:rgba(248,113,113,0.55)]'
      : bigMoment?.type === '6'
        ? 'border-sky-400/80 animate-card-glow [--glow-color:rgba(56,189,248,0.55)]'
        : bigMoment?.type === '4'
          ? 'border-amber-400/80 animate-card-glow [--glow-color:rgba(251,191,36,0.55)]'
          : 'border-slate-800/90';

  const momentBannerClass =
    bigMoment?.type === 'W'
      ? 'bg-red-500 text-white'
      : bigMoment?.type === '6'
        ? 'bg-sky-400 text-slate-950'
        : 'bg-amber-400 text-slate-950';

  return (
    <section
      aria-label="Live scoreboard"
      className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br from-pitch-900 via-pitch-900 to-pitch-800 p-4 shadow-xl transition-colors ${momentClass}`}
    >
      {/* Big-moment celebration flash (slim non-overlapping bar) */}
      {bigMoment && (
        <div
          key={bigMoment.seq}
          role="status"
          className={`mb-2.5 flex items-center justify-between rounded-xl px-3 py-1.5 text-xs font-extrabold shadow-md animate-moment-flash ${momentBannerClass}`}
        >
          <span>{bigMoment.label}</span>
          <span className="font-mono">{bigMoment.detail}</span>
        </div>
      )}

      {/* Top status & Trust badge */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-300 border border-emerald-500/35">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            {connectionState === 'live' ? 'LIVE' : 'SYNC'}
          </span>
          <span className="truncate font-semibold text-slate-100">
            {match.teamA} vs {match.teamB}
          </span>
          <span className="hidden sm:inline text-slate-300">· Inn {scoreboard.innings}</span>
        </div>

        <Link
          href="/status"
          title="View live WebSocket observability & latency metrics"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-500/30 bg-pitch-950/70 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-200 hover:border-emerald-400"
        >
          <span>
            {connectionState === 'live' ? 'Live' : 'Last known'} · seq #{lastSeq}
            {lastLatencyMs !== null ? ` · ${lastLatencyMs} ms` : ''}
          </span>
        </Link>
      </div>

      {/* Main score row */}
      <div className="mt-3 flex items-baseline justify-between gap-3">
        <div>
          <div className="text-[11px] uppercase tracking-wider text-slate-300 font-semibold">
            {battingTeam} batting · Inn {scoreboard.innings}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span
              className={`text-4xl font-black tracking-tight tabular-nums text-white ${
                pop ? 'animate-score-pop text-emerald-300' : ''
              }`}
            >
              {scoreboard.runs}/{scoreboard.wickets}
            </span>
            <span className="text-lg font-bold tabular-nums text-slate-300">
              ({scoreboard.overs}/{match.oversLimit})
            </span>
          </div>
        </div>

        <div className="text-right tabular-nums shrink-0">
          <div className="text-[11px] font-medium text-slate-300">CRR</div>
          <div className="text-xl font-extrabold text-emerald-300 leading-tight">
            {scoreboard.runRate.toFixed(2)}
          </div>
          {scoreboard.targetRuns !== null && (
            <div className="text-[11px] font-semibold text-amber-300 mt-0.5">
              Tgt {scoreboard.targetRuns}
              {scoreboard.requiredRunRate !== null
                ? ` · RRR ${scoreboard.requiredRunRate.toFixed(2)}`
                : ''}
            </div>
          )}
        </div>
      </div>

      {/* Batters at crease + Current bowler (Cricbuzz-style compact strip) */}
      {(currentBatters.length > 0 || currentBowler) && (
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="rounded-lg border border-slate-800 bg-pitch-950/60 px-2.5 py-2 space-y-1">
            {currentBatters.map((b) => (
              <div key={b.batter} className="flex items-center justify-between text-xs gap-2">
                <span className="truncate text-slate-100 font-medium">
                  {b.batter}
                  {b.isStriker && (
                    <span className="ml-1 text-emerald-300 font-bold" aria-label="on strike">
                      *
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-slate-200 tabular-nums">
                  <strong className="text-white">{b.runs}</strong> ({b.balls})
                </span>
              </div>
            ))}
          </div>

          {currentBowler && (
            <div className="rounded-lg border border-slate-800 bg-pitch-950/60 px-2.5 py-2 flex flex-col justify-between gap-1">
              <div className="flex items-center justify-between text-xs gap-2">
                <span className="truncate text-slate-200 font-medium">
                  {currentBowler.bowler}
                </span>
                <span className="shrink-0 font-mono text-[11px] text-sky-200 tabular-nums">
                  <strong className="text-white">
                    {currentBowler.wickets}-{currentBowler.runs}
                  </strong>{' '}
                  ({currentBowler.overs})
                </span>
              </div>
              <div className="flex items-center gap-1 overflow-x-auto">
                <span className="text-[10px] font-semibold uppercase text-slate-300 mr-1 shrink-0">
                  Over:
                </span>
                {tables.currentOverBalls.slice(-8).map((ball) => {
                  const badge = ballBadge(ball);
                  return (
                    <span
                      key={ball.seq}
                      title={`#${ball.seq}: ${badge.desc}`}
                      className={`inline-flex h-5 min-w-[1.35rem] items-center justify-center rounded-full border px-1 text-[10px] tabular-nums shrink-0 ${badge.classes}`}
                    >
                      {badge.label}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Formula-driven Win Probability / Momentum Bar */}
      <div className="mt-3">
        <div className="flex justify-between text-[11px] font-medium text-slate-200 mb-1">
          <span>
            {battingTeam} Momentum {winProb}%
          </span>
          <span className="tabular-nums text-slate-300">
            4s: {scoreboard.fours} · 6s: {scoreboard.sixes} · Ext: {scoreboard.extras}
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

      {/* One-line provability explanation */}
      <p className="mt-2.5 text-[11px] text-slate-300 leading-snug">
        Provable feed: every stat is computed from sequenced deliveries; reconnecting replays every
        missed ball in order.
      </p>
    </section>
  );
}
