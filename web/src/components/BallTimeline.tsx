'use client';

import React from 'react';
import { Ball } from '@/lib/types';

export function ballBadge(ball: Ball): { label: string; classes: string; desc: string } {
  if (ball.wicket) {
    return {
      label: 'W',
      classes: 'bg-red-500/25 text-red-200 border-red-400/60 font-extrabold',
      desc: `Wicket (${ball.wicketType ?? 'out'})`,
    };
  }
  if (ball.extraType === 'wide') {
    return {
      label: 'Wd',
      classes: 'bg-slate-800 text-slate-200 border-dashed border-slate-500',
      desc: 'Wide ball',
    };
  }
  if (ball.extraType === 'noball') {
    return {
      label: `${ball.runsBat > 0 ? ball.runsBat : ''}Nb`,
      classes: 'bg-slate-800 text-amber-200 border-dashed border-amber-400/60',
      desc: 'No-ball',
    };
  }
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') {
    return {
      label: `${ball.extras}${ball.extraType === 'bye' ? 'B' : 'Lb'}`,
      classes: 'bg-slate-800 text-slate-200 border-slate-600',
      desc: `${ball.extraType} ${ball.extras}`,
    };
  }
  if (ball.runsBat === 6) {
    return {
      label: '6',
      classes: 'bg-sky-500/30 text-sky-100 border-sky-400/70 font-extrabold',
      desc: 'Six runs',
    };
  }
  if (ball.runsBat === 4) {
    return {
      label: '4',
      classes: 'bg-amber-500/30 text-amber-100 border-amber-400/70 font-extrabold',
      desc: 'Four runs',
    };
  }
  if (ball.runsBat === 0) {
    return {
      label: '•',
      classes: 'bg-slate-900 text-slate-300 border-slate-700',
      desc: 'Dot ball',
    };
  }
  return {
    label: String(ball.runsBat),
    classes: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/50',
    desc: `${ball.runsBat} runs`,
  };
}

export function BallTimeline({ balls, loading }: { balls: Ball[]; loading?: boolean }) {
  const recent = balls.slice(-12);

  return (
    <section
      aria-label="Recent balls timeline"
      className="rounded-xl border border-slate-800 bg-pitch-900/90 px-3 py-2.5"
    >
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
          Recent Deliveries
        </span>
        <span className="text-[11px] text-slate-300 tabular-nums">
          {recent.length > 0 ? `Last ${recent.length} balls` : 'Syncing…'}
        </span>
      </div>
      {recent.length === 0 ? (
        <div
          className="flex items-center gap-2 overflow-hidden pb-1"
          aria-label={loading ? 'Loading recent deliveries' : 'Syncing deliveries'}
        >
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="h-9 w-9 shrink-0 rounded-full bg-slate-800/90 border border-slate-700/60 animate-pulse"
            />
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {recent.map((b) => {
            const badge = ballBadge(b);
            return (
              <div
                key={b.seq}
                title={`#${b.seq} (${b.over}.${b.ballInOver}): ${badge.desc}`}
                aria-label={`Ball ${b.over}.${b.ballInOver}, ${badge.desc}`}
                className={`h-9 min-w-[2.25rem] px-1.5 rounded-full border flex items-center justify-center text-xs tabular-nums shrink-0 ${badge.classes}`}
              >
                {badge.label}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
