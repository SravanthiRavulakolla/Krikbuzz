import React from 'react';
import { MatchCentreClient } from '@/components/MatchCentreClient';
import { API_BASE } from '@/lib/api';
import { Ball, ChatMessage, LeaderboardEntry, MatchSummary } from '@/lib/types';
import { InitialMatchData } from '@/lib/useMatchSocket';

export const dynamic = 'force-dynamic';

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 4500): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function getInitialMatchData(matchId: string): Promise<InitialMatchData | undefined> {
  const [matchesData, ballsData, lbData, chatData] = await Promise.all([
    fetchJsonWithTimeout<{ matches: MatchSummary[] }>(`${API_BASE}/api/matches`),
    fetchJsonWithTimeout<{ balls: Ball[] }>(
      `${API_BASE}/api/matches/${encodeURIComponent(matchId)}/balls?since=0&limit=150`
    ),
    fetchJsonWithTimeout<{ leaderboard: LeaderboardEntry[] }>(
      `${API_BASE}/api/matches/${encodeURIComponent(matchId)}/leaderboard`
    ),
    fetchJsonWithTimeout<{ messages: ChatMessage[] }>(
      `${API_BASE}/api/matches/${encodeURIComponent(matchId)}/chat`
    ),
  ]);

  const found =
    matchesData?.matches?.find((m) => m.id === matchId) ?? matchesData?.matches?.[0] ?? null;
  if (!found && (!ballsData?.balls || ballsData.balls.length === 0)) {
    return undefined;
  }

  return {
    match: found,
    scoreboard: found?.scoreboard ?? null,
    balls: ballsData?.balls ?? [],
    leaderboard: lbData?.leaderboard ?? [],
    chatMessages: chatData?.messages ?? [],
  };
}

export default async function MatchCentrePage() {
  const initialData = await getInitialMatchData('demo');
  return <MatchCentreClient matchId="demo" initialData={initialData} />;
}
