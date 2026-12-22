'use client';

import React from 'react';
import { ScorecardTables } from '@/lib/scorecard';

interface Props {
  scorecard: ScorecardTables;
  innings: number;
  teamName: string;
  bowlingTeamName: string;
  loading: boolean;
}

export function ScorecardPanel({
  scorecard,
  innings,
  teamName,
  bowlingTeamName,
  loading,
}: Props) {
  if (loading && scorecard.batting.length === 0) {
    return (
      <div className="space-y-3" aria-label="Scorecard loading">
        <div className="h-44 rounded-xl border border-slate-800 bg-pitch-900 animate-pulse" />
        <div className="h-36 rounded-xl border border-slate-800 bg-pitch-900 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section
        aria-label={`${teamName} batting scorecard`}
        className="rounded-xl border border-slate-800 bg-pitch-900 overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-pitch-800/60">
          <div>
            <h2 className="text-sm font-bold text-white">
              {teamName} Batting — Inn {innings}
            </h2>
            {scorecard.fromSeq !== null && scorecard.toSeq !== null && (
              <p className="text-[11px] text-slate-300">
                Computed from balls #{scorecard.fromSeq}–#{scorecard.toSeq}
              </p>
            )}
          </div>
          <span className="font-mono text-sm font-extrabold text-emerald-300 tabular-nums">
            {scorecard.totalRuns}/{scorecard.totalWickets}{' '}
            <span className="text-xs font-medium text-slate-300">({scorecard.overs})</span>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-pitch-950/60 text-slate-300 border-b border-slate-800">
              <tr>
                <th scope="col" className="py-2.5 pl-4 pr-2 font-semibold">
                  Batter
                </th>
                <th scope="col" className="py-2.5 px-2 text-right font-semibold tabular-nums">
                  R
                </th>
                <th scope="col" className="py-2.5 px-2 text-right font-semibold tabular-nums">
                  B
                </th>
                <th scope="col" className="py-2.5 px-2 text-right font-semibold tabular-nums">
                  4s
                </th>
                <th scope="col" className="py-2.5 px-2 text-right font-semibold tabular-nums">
                  6s
                </th>
                <th scope="col" className="py-2.5 pl-2 pr-4 text-right font-semibold tabular-nums">
                  SR
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {scorecard.batting.map((row) => (
                <tr
                  key={row.batter}
                  className={row.isCurrent ? 'bg-emerald-500/10' : 'hover:bg-pitch-800/40'}
                >
                  <td className="py-2.5 pl-4 pr-2">
                    <div className="font-semibold text-white">
                      {row.batter}
                      {row.isStriker && (
                        <span className="ml-1 text-emerald-300" aria-label="on strike">
                          *
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-300">
                      {row.isOut ? row.dismissal : row.isCurrent ? 'batting' : 'not out'}
                    </div>
                  </td>
                  <td className="py-2.5 px-2 text-right font-bold text-white tabular-nums">
                    {row.runs}
                  </td>
                  <td className="py-2.5 px-2 text-right text-slate-200 tabular-nums">{row.balls}</td>
                  <td className="py-2.5 px-2 text-right text-amber-200 tabular-nums">{row.fours}</td>
                  <td className="py-2.5 px-2 text-right text-sky-200 tabular-nums">{row.sixes}</td>
                  <td className="py-2.5 pl-2 pr-4 text-right text-slate-200 tabular-nums">
                    {row.strikeRate.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-pitch-950/60 border-t border-slate-800 text-slate-200">
              <tr>
                <td className="py-2 pl-4 pr-2 font-medium">Extras</td>
                <td colSpan={5} className="py-2 pl-2 pr-4 text-right font-semibold tabular-nums">
                  {scorecard.extras}
                </td>
              </tr>
              <tr className="border-t border-slate-800/80">
                <td className="py-2.5 pl-4 pr-2 font-bold text-white">Total</td>
                <td colSpan={5} className="py-2.5 pl-2 pr-4 text-right font-extrabold text-emerald-300 tabular-nums">
                  {scorecard.totalRuns}/{scorecard.totalWickets} ({scorecard.overs} ov)
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <section
        aria-label={`${bowlingTeamName} bowling scorecard`}
        className="rounded-xl border border-slate-800 bg-pitch-900 overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-800 bg-pitch-800/60">
          <h3 className="text-sm font-bold text-white">{bowlingTeamName} Bowling</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-pitch-950/60 text-slate-300 border-b border-slate-800">
              <tr>
                <th scope="col" className="py-2.5 pl-4 pr-2 font-semibold">
                  Bowler
                </th>
                <th scope="col" className="py-2.5 px-2 text-right font-semibold tabular-nums">
                  O
                </th>
                <th scope="col" className="py-2.5 px-2 text-right font-semibold tabular-nums">
                  R
                </th>
                <th scope="col" className="py-2.5 px-2 text-right font-semibold tabular-nums">
                  W
                </th>
                <th scope="col" className="py-2.5 pl-2 pr-4 text-right font-semibold tabular-nums">
                  Econ
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {scorecard.bowling.map((row) => (
                <tr
                  key={row.bowler}
                  className={row.isCurrent ? 'bg-sky-500/10' : 'hover:bg-pitch-800/40'}
                >
                  <td className="py-2.5 pl-4 pr-2 font-semibold text-white">
                    {row.bowler}
                    {row.isCurrent && (
                      <span className="ml-1.5 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-bold text-sky-200">
                        BOWLING
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-right text-slate-200 tabular-nums">{row.overs}</td>
                  <td className="py-2.5 px-2 text-right text-slate-200 tabular-nums">{row.runs}</td>
                  <td className="py-2.5 px-2 text-right font-bold text-red-300 tabular-nums">
                    {row.wickets}
                  </td>
                  <td className="py-2.5 pl-2 pr-4 text-right text-slate-200 tabular-nums">
                    {row.economy.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
