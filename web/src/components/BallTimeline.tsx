'use client';

import React from 'react';
import { Ball } from '@/lib/types';

function ballBadge(ball: Ball): { label: string; classes: string; desc: string } {
  if (ball.wicket) {
    return {
      label: 'W',
      classes: 'bg-red-500/20 text-red-300 border-red-500/50 font-bold',
      desc: `Wicket (${ball.wicketType ?? 'out'})`,
    };
  }
  if (ball.extraType === 'wide') {
    return {
      label: 'Wd',
      classes: 'bg-slate-800 text-slate-300 border-dashed border-slate-500',
      desc: 'Wide ball',
    };
  }
  if (ball.extraType === 'noball') {
    return {
      label: `${ball.runsBat > 0 ? ball.runsBat : ''}Nb`,
      classes: 'bg-slate-800 text-amber-200 border-dashed border-amber-500/60',
      desc: 'No-ball',
    };
  }
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') {
    return {
      label: `${ball.extras}${ball.extraType === 'bye' ? 'B' : 'Lb'}`,
      classes: 'bg-slate-800 text-slate-300 border-slate-600',
      desc: `${ball.extraType} ${ball.extras}`,
    };
  }
  if (ball.runsBat === 6) {
    return {
      label: '6',
      classes: 'bg-sky-500/25 text-sky-200 border-sky-400/60 font-bold',
      desc: 'Six runs',
    };
  }
  if (ball.runsBat === 4) {
    return {
      label: '4',
      classes: 'bg-amber-500/25 text-amber-200 border-amber-400/60 font-bold',
      desc: 'Four runs',
    };
  }
  if (ball.runsBat === 0) {
    return {
      label: '•',
      classes: 'bg-slate-900 text-slate-400 border-slate-700',
      desc: 'Dot ball',
    };
  }
  return {
    label: String(ball.runsBat),
    classes: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40',
    desc: `${ball.runsBat} runs`,
  };
}

export function BallTimeline({ balls }: { balls: Ball[] }) {
  const recent = balls.slice(-12);

  return (
    <section aria-label="Recent balls timeline" className="rounded-xl border border-slate-800 bg-pitch-900/90 px-3 py-2.5">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Ball-by-ball timeline
        </span>
        <span className="text-[11px] text-slate-400 tabular-nums">
          {recent.length > 0 ? `Last ${recent.length} balls` : 'Waiting for first ball'}
        </span>
      </div>
      {recent.length === 0 ? (
        <div className="text-xs text-slate-500 py-1">No deliveries bowled in this sequence yet.</div>
      ) : (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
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
