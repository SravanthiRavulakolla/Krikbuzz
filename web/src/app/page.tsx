'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { AskMatchPanel } from '@/components/AskMatchPanel';
import { AuthModal } from '@/components/AuthModal';
import { BallTimeline } from '@/components/BallTimeline';
import { ChatPanel } from '@/components/ChatPanel';
import { FeedPanel } from '@/components/FeedPanel';
import { PredictionsPanel } from '@/components/PredictionsPanel';
import { PwaControls } from '@/components/PwaControls';
import { ScoreboardHero } from '@/components/ScoreboardHero';
import { demoLogin } from '@/lib/api';
import { User } from '@/lib/types';
import { useMatchSocket } from '@/lib/useMatchSocket';

type Tab = 'feed' | 'predict' | 'chat' | 'ask';

export default function MatchCentrePage() {
  const matchId = 'demo';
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
    loading,
    error,
    fromCache,
    announcement,
    retry,
  } = useMatchSocket(matchId);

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

  return (
    <div className="min-h-screen bg-pitch-950 pb-20 sm:pb-8">
      {/* Screen-reader live announcement for new deliveries */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-pitch-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-sm font-black text-slate-950">
              KB
            </span>
            <div>
              <h1 className="text-sm font-extrabold tracking-tight text-white leading-none">
                Krikbuzz Live
              </h1>
              <p className="text-[11px] text-slate-400">Provable • Lossless • Real-time</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <PwaControls />
            <Link
              href="/status"
              className="rounded-lg border border-slate-800 bg-pitch-900 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:border-slate-600 hover:text-white"
            >
              Status
            </Link>
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-slate-700 bg-pitch-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-slate-500"
              >
                {user.name} (Sign out)
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Reconnecting / Offline / Error banners */}
      <div className="mx-auto max-w-2xl px-4 pt-3 space-y-2">
        {fromCache && connectionState !== 'live' && (
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-pitch-900/90 px-3.5 py-1.5 text-[11px] text-slate-300">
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
            className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-medium text-amber-200 flex items-center justify-between"
          >
            <span>Reconnecting… catching up from ball #{lastSeq}</span>
            <span className="font-mono text-[11px]">seq #{lastSeq}</span>
          </div>
        )}

        {connectionState === 'offline' && (
          <div
            role="status"
            className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-slate-200"
          >
            Offline mode — showing {fromCache ? 'cached scorecard' : 'last known state'}.
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 flex items-center justify-between gap-2"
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
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span className="text-xs text-emerald-100">
              Judge / Demo Mode: try predictions & live chat with one tap.
            </span>
            <button
              type="button"
              disabled={demoLoading}
              onClick={() => void handleQuickDemo()}
              className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {demoLoading ? 'Signing in…' : 'Demo Login'}
            </button>
          </div>
        )}
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-2xl px-4 pt-3 space-y-3">
        <ScoreboardHero match={match} scoreboard={scoreboard} loading={loading} />
        <BallTimeline balls={balls} />

        {/* Desktop / Tablet inline tabs */}
        <nav aria-label="Match sections" className="grid grid-cols-4 gap-1.5 rounded-xl bg-pitch-900 p-1 border border-slate-800">
          {(
            [
              { id: 'feed', label: 'Feed' },
              { id: 'predict', label: 'Predict' },
              { id: 'chat', label: 'Chat' },
              { id: 'ask', label: 'Ask AI' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-current={tab === item.id ? 'page' : undefined}
              className={`rounded-lg py-2 text-xs font-bold transition ${
                tab === item.id
                  ? 'bg-emerald-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div>
          {tab === 'feed' && (
            <FeedPanel balls={balls} inningsSummary={inningsSummary} loading={loading} />
          )}
          {tab === 'predict' && (
            <PredictionsPanel
              match={match}
              scoreboard={scoreboard}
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
