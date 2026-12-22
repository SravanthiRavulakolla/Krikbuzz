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
            <div className="h-3 w-36 bg-slate-800 rounded mb-2" />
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
            <span className="text-[11px] text-emerald-200">Computed Stats Only</span>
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
        <div className="space-y-3" aria-label="Syncing ball feed">
          {[1, 2, 3].map((i) => (
            <div key={i} className="rounded-xl border border-slate-800 bg-pitch-900 p-3.5 animate-pulse">
              <div className="h-3 w-32 bg-slate-800 rounded mb-2" />
              <div className="h-4 w-4/5 bg-slate-800 rounded" />
            </div>
          ))}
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

          const isSix = !b.wicket && b.runsBat === 6;
          const isFour = !b.wicket && b.runsBat === 4;

          const cardClass = b.wicket
            ? 'border-red-500/60 border-l-4 border-l-red-400 bg-red-950/25'
            : isSix
              ? 'border-sky-500/50 border-l-4 border-l-sky-400 bg-sky-950/25'
              : isFour
                ? 'border-amber-500/50 border-l-4 border-l-amber-400 bg-amber-950/20'
                : 'border-slate-800/90 bg-pitch-900 hover:border-slate-700';

          const badgeColor = b.wicket
            ? 'bg-red-500/25 text-red-200 border-red-400/60'
            : isSix
              ? 'bg-sky-500/25 text-sky-100 border-sky-400/60'
              : isFour
                ? 'bg-amber-500/25 text-amber-100 border-amber-400/60'
                : 'bg-slate-800 text-slate-200 border-slate-700';

          const momentTag = b.wicket
            ? { text: 'WICKET', cls: 'bg-red-500/25 text-red-200' }
            : isSix
              ? { text: 'SIX', cls: 'bg-sky-500/25 text-sky-100' }
              : isFour
                ? { text: 'FOUR', cls: 'bg-amber-500/25 text-amber-100' }
                : null;

          return (
            <article
              key={b.seq}
              className={`rounded-xl border p-3.5 transition-colors ${cardClass}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300">
                    <span className="font-mono font-bold text-emerald-300 tabular-nums">
                      {b.over}.{b.ballInOver}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-200">
                      #{b.seq}
                    </span>
                    {momentTag && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide ${momentTag.cls}`}
                      >
                        {momentTag.text}
                      </span>
                    )}
                    <span className="truncate text-slate-200">
                      {b.bowler} → <strong className="text-white">{b.batter}</strong>
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-100 leading-snug">
                    {b.commentary ? (
                      b.commentary
                    ) : (
                      <span className="italic text-slate-300">Generating AI commentary…</span>
                    )}
                  </p>
                </div>
                <span
                  className={`h-8 min-w-[2.2rem] px-2 rounded-lg border flex items-center justify-center text-xs font-extrabold tabular-nums shrink-0 ${badgeColor}`}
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
