'use client';

import Link from 'next/link';
import React, { useEffect, useMemo, useState } from 'react';
import { AskMatchPanel } from '@/components/AskMatchPanel';
import { AuthModal } from '@/components/AuthModal';
import { BallTimeline } from '@/components/BallTimeline';
import { ChatPanel } from '@/components/ChatPanel';
import { FeedPanel } from '@/components/FeedPanel';
import { PredictionsPanel } from '@/components/PredictionsPanel';
import { PwaControls } from '@/components/PwaControls';
import { ScoreboardHero } from '@/components/ScoreboardHero';
import { ScorecardPanel } from '@/components/ScorecardPanel';
import { demoLogin } from '@/lib/api';
import { computeScorecardTables } from '@/lib/scorecard';
import { User } from '@/lib/types';
import { InitialMatchData, useMatchSocket } from '@/lib/useMatchSocket';

type Tab = 'feed' | 'scorecard' | 'predict' | 'chat' | 'ask';

export function MatchCentreClient({
  matchId,
  initialData,
}: {
  matchId: string;
  initialData?: InitialMatchData;
}) {
  const [tab, setTab] = useState<Tab>('feed');
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const {
    match,
    scoreboard,
    balls,
    chatMessages,
    leaderboard,
    inningsSummary,
    connectionState,
    showReconnectBanner,
    lastSeq,
    lastLatencyMs,
    bigMoment,
    loading,
    error,
    fromCache,
    announcement,
    retry,
  } = useMatchSocket(matchId, initialData);

  const tables = useMemo(
    () =>
      computeScorecardTables(
        balls,
        match?.loopNumber,
        scoreboard?.innings ?? match?.currentInnings
      ),
    [balls, match?.loopNumber, match?.currentInnings, scoreboard?.innings]
  );

  useEffect(() => {
    try {
      const savedToken = localStorage.getItem('krikbuzz_token');
      const savedUser = localStorage.getItem('krikbuzz_user');
      if (savedToken && savedUser) {
        setToken(savedToken);
        setUser(JSON.parse(savedUser) as User);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleAuthenticated = (nextToken: string, nextUser: User) => {
    setToken(nextToken);
    setUser(nextUser);
    try {
      localStorage.setItem('krikbuzz_token', nextToken);
      localStorage.setItem('krikbuzz_user', JSON.stringify(nextUser));
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    setToken(null);
    setUser(null);
    try {
      localStorage.removeItem('krikbuzz_token');
      localStorage.removeItem('krikbuzz_user');
    } catch {
      // ignore
    }
  };

  const handleQuickDemo = async () => {
    setDemoLoading(true);
    try {
      const res = await demoLogin();
      handleAuthenticated(res.token, res.user);
    } finally {
      setDemoLoading(false);
    }
  };

  const battingTeam = match ? (scoreboard?.innings === 1 ? match.teamA : match.teamB) : 'Team A';
  const bowlingTeam = match ? (scoreboard?.innings === 1 ? match.teamB : match.teamA) : 'Team B';

  return (
    <div className="min-h-screen bg-pitch-950 pb-14 sm:pb-8">
      {/* Screen-reader live announcement for new deliveries */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Single-row mobile header at 390px */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-pitch-950/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-xs font-black text-slate-950">
              KB
            </span>
            <div className="min-w-0">
              <h1 className="text-sm font-extrabold tracking-tight text-white leading-none truncate">
                Krikbuzz Live
              </h1>
              <p className="text-[10px] text-slate-300 leading-tight truncate mt-0.5">
                Provable · Lossless · Live
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <PwaControls />
            <Link
              href="/status"
              aria-label="Open live system status and latency metrics"
              title="System Status"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-pitch-900 text-slate-200 hover:border-emerald-400 hover:text-white transition"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
              </svg>
            </Link>
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                title={`Signed in as ${user.name} — click to sign out`}
                className="inline-flex h-8 items-center rounded-lg border border-slate-700 bg-pitch-900 px-2.5 text-[11px] font-semibold text-slate-100 hover:border-slate-500 whitespace-nowrap"
              >
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="inline-flex h-8 items-center rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-400 whitespace-nowrap"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Non-blocking status / reconnect / error banners */}
      <div className="mx-auto max-w-2xl px-3 pt-3 space-y-2 sm:px-4">
        {fromCache && connectionState !== 'live' && (
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-pitch-900/90 px-3.5 py-1.5 text-[11px] text-slate-200">
            <span>Last known scorecard</span>
            <span className="inline-flex items-center gap-1.5 text-emerald-300 font-medium">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Live in a moment
            </span>
          </div>
        )}

        {showReconnectBanner && connectionState !== 'live' && connectionState !== 'offline' && (
          <div
            role="status"
            className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-medium text-amber-100 flex items-center justify-between"
          >
            <span>Reconnecting… catching up from ball #{lastSeq}</span>
            <span className="font-mono text-[11px]">seq #{lastSeq}</span>
          </div>
        )}

        {connectionState === 'offline' && (
          <div
            role="status"
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-slate-100"
          >
            Offline mode — showing {fromCache ? 'cached scorecard' : 'last known state'}.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-100 flex items-center justify-between gap-2"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void retry()}
              className="shrink-0 rounded-lg bg-red-500/20 px-2.5 py-1 font-semibold text-red-100 hover:bg-red-500/30"
            >
              Retry
            </button>
          </div>
        )}

        {!user && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 flex items-center justify-between gap-3">
            <span className="text-xs text-emerald-100 leading-snug">
              Demo Mode: try predictions &amp; chat in one tap.
            </span>
            <button
              type="button"
              disabled={demoLoading}
              onClick={() => void handleQuickDemo()}
              className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 whitespace-nowrap"
            >
              {demoLoading ? 'Wait…' : 'Demo Login'}
            </button>
          </div>
        )}
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-2xl px-3 pt-3 space-y-3 sm:px-4">
        <ScoreboardHero
          match={match}
          scoreboard={scoreboard}
          tables={tables}
          connectionState={connectionState}
          lastSeq={lastSeq}
          lastLatencyMs={lastLatencyMs}
          bigMoment={bigMoment}
          loading={loading}
        />

        <BallTimeline balls={balls} loading={loading} />

        {/* 5-Tab Navigation Bar */}
        <nav
          role="tablist"
          aria-label="Match sections"
          className="grid grid-cols-5 gap-1 rounded-xl bg-pitch-900 p-1 border border-slate-800"
        >
          {(
            [
              { id: 'feed', label: 'Feed' },
              { id: 'scorecard', label: 'Score' },
              { id: 'predict', label: 'Predict' },
              { id: 'chat', label: 'Chat' },
              { id: 'ask', label: 'Ask AI' },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={`rounded-lg py-2 text-[11px] sm:text-xs font-bold transition whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'text-slate-200 hover:bg-slate-800/70 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div role="tabpanel">
          {tab === 'feed' && (
            <FeedPanel balls={balls} inningsSummary={inningsSummary} loading={loading} />
          )}
          {tab === 'scorecard' && (
            <ScorecardPanel
              scorecard={tables}
              innings={scoreboard?.innings ?? match?.currentInnings ?? 1}
              teamName={battingTeam}
              bowlingTeamName={bowlingTeam}
              loading={loading}
            />
          )}
          {tab === 'predict' && (
            <PredictionsPanel
              match={match}
              scoreboard={scoreboard}
              tables={tables}
              leaderboard={leaderboard}
              user={user}
              token={token}
              onOpenAuth={() => setAuthOpen(true)}
            />
          )}
          {tab === 'chat' && (
            <ChatPanel
              matchId={matchId}
              messages={chatMessages}
              user={user}
              token={token}
              onOpenAuth={() => setAuthOpen(true)}
            />
          )}
          {tab === 'ask' && <AskMatchPanel matchId={matchId} />}
        </div>
      </main>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
