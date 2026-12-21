'use client';

import React from 'react';
import { Ball, InningsSummaryEvent } from '@/lib/types';

interface Props {
  balls: Ball[];
  inningsSummary: InningsSummaryEvent | null;
  loading: boolean;
}

export function FeedPanel({ balls, inningsSummary, loading }: Props) {
  if (loading && balls.length === 0) {
    return (
      <div className="space-y-3" aria-label="Loading ball feed">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-xl border border-slate-800 bg-pitch-900 p-3.5 animate-pulse">
            <div className="h-3 w-32 bg-slate-800 rounded mb-2" />
            <div className="h-4 w-5/6 bg-slate-800 rounded" />
          </div>
        ))}
      </div>
    );
  }

  const ordered = [...balls].reverse().slice(0, 40);

  return (
    <div className="space-y-3">
      {inningsSummary && (
        <div
          role="region"
          aria-label="Innings AI summary"
          className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4"
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
              Innings {inningsSummary.innings} AI Summary
            </span>
            <span className="text-[11px] text-emerald-200/80">Computed Stats Only</span>
          </div>
          <p className="text-sm text-slate-100 leading-relaxed">{inningsSummary.summaryText}</p>
          {inningsSummary.highlights.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs text-emerald-100 list-disc pl-4">
              {inningsSummary.highlights.map((h, idx) => (
                <li key={idx}>{h}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {ordered.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-pitch-900 p-6 text-center text-sm text-slate-400">
          Waiting for the first delivery…
        </div>
      ) : (
        ordered.map((b) => {
          const totalRuns = b.runsBat + b.extras;
          const badge = b.wicket
            ? 'W'
            : b.extraType === 'wide'
              ? 'Wd'
              : b.extraType === 'noball'
                ? 'Nb'
                : String(totalRuns);

          const badgeColor = b.wicket
            ? 'bg-red-500/20 text-red-300 border-red-500/40'
            : b.runsBat === 6
              ? 'bg-sky-500/20 text-sky-200 border-sky-400/50'
              : b.runsBat === 4
                ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                : 'bg-slate-800 text-slate-200 border-slate-700';

          return (
            <article
              key={b.seq}
              className="rounded-xl border border-slate-800/90 bg-pitch-900 p-3.5 transition-colors hover:border-slate-700"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                      {b.over}.{b.ballInOver}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-300">
                      #{b.seq}
                    </span>
                    <span className="truncate text-slate-300">
                      {b.bowler} → <strong className="text-white">{b.batter}</strong>
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-200 leading-snug">
                    {b.commentary ? (
                      b.commentary
                    ) : (
                      <span className="italic text-slate-400">Generating AI commentary…</span>
                    )}
                  </p>
                </div>
                <span
                  className={`h-8 min-w-[2.2rem] px-2 rounded-lg border flex items-center justify-center text-xs font-bold tabular-nums shrink-0 ${badgeColor}`}
                >
                  {badge}
                </span>
              </div>
            </article>
          );
        })
      )}
    </div>
  );
}
