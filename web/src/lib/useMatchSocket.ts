'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchBallsSince, fetchChatHistory, fetchLeaderboard, fetchMatches, WS_BASE } from './api';
import {
  Ball,
  ChatMessage,
  InningsSummaryEvent,
  LeaderboardEntry,
  MatchSummary,
  Scoreboard,
} from './types';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

const CACHE_KEY = 'krikbuzz_offline_snapshot_v1';

export function useMatchSocket(matchId: string) {
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [scoreboard, setScoreboard] = useState<Scoreboard | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [inningsSummary, setInningsSummary] = useState<InningsSummaryEvent | null>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [fromCache, setFromCache] = useState(false);

  const lastSeqRef = useRef<number>(0);
  const seenSeqsRef = useRef<Set<number>>(new Set());
  const attemptRef = useRef<number>(0);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountedRef = useRef(false);

  const saveSnapshot = useCallback(
    (m: MatchSummary | null, sb: Scoreboard | null, b: Ball[]) => {
      try {
        localStorage.setItem(
          CACHE_KEY,
          JSON.stringify({
            match: m,
            scoreboard: sb,
            balls: b.slice(-40),
            savedAt: Date.now(),
          })
        );
      } catch {
        // ignore storage quota errors
      }
    },
    []
  );

  const hydrateFromCache = useCallback(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as {
        match?: MatchSummary;
        scoreboard?: Scoreboard;
        balls?: Ball[];
      };
      if (parsed.match) setMatch(parsed.match);
      if (parsed.scoreboard) setScoreboard(parsed.scoreboard);
      if (Array.isArray(parsed.balls)) {
        setBalls(parsed.balls);
        for (const ball of parsed.balls) {
          seenSeqsRef.current.add(ball.seq);
          if (ball.seq > lastSeqRef.current) lastSeqRef.current = ball.seq;
        }
      }
      setFromCache(true);
      return true;
    } catch {
      return false;
    }
  }, []);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [matchesRes, ballsRes, lbRes, chatRes] = await Promise.all([
        fetchMatches(),
        fetchBallsSince(matchId, 0),
        fetchLeaderboard(matchId),
        fetchChatHistory(matchId),
      ]);

      const found = matchesRes.matches.find((m) => m.id === matchId) ?? matchesRes.matches[0] ?? null;
      if (found) {
        setMatch(found);
        setScoreboard(found.scoreboard);
      }

      const initialBalls = ballsRes.balls;
      seenSeqsRef.current = new Set(initialBalls.map((b) => b.seq));
      lastSeqRef.current =
        initialBalls.length > 0 ? initialBalls[initialBalls.length - 1].seq : found?.lastSeq ?? 0;

      setBalls(initialBalls);
      setLeaderboard(lbRes.leaderboard);
      setChatMessages(chatRes.messages);
      setFromCache(false);
      saveSnapshot(found, found?.scoreboard ?? null, initialBalls);
    } catch (err) {
      const cached = hydrateFromCache();
      setError(
        cached
          ? 'Showing offline cached scorecard — live connection unavailable.'
          : (err as Error).message || 'Failed to load match data'
      );
      if (!navigator.onLine) {
        setConnectionState('offline');
      }
    } finally {
      setLoading(false);
    }
  }, [hydrateFromCache, matchId, saveSnapshot]);

  useEffect(() => {
    unmountedRef.current = false;
    void loadInitial();

    const connect = () => {
      if (unmountedRef.current) return;
      if (!navigator.onLine) {
        setConnectionState('offline');
        return;
      }

      const since = lastSeqRef.current;
      const wsUrl = `${WS_BASE}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        attemptRef.current = 0;
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data as string) as Record<string, unknown>;
          if (msg.type === 'ready') {
            setConnectionState('live');
            setFromCache(false);
            setError(null);
            return;
          }

          if (msg.type === 'ball') {
            const seq = Number(msg.seq);
            const ball = msg.ball as Ball;
            if (!ball || seenSeqsRef.current.has(seq)) return;

            seenSeqsRef.current.add(seq);
            if (seq > lastSeqRef.current) lastSeqRef.current = seq;

            setBalls((prev) => {
              // If demo looped to a new loopNumber, keep full seq history or trim gracefully
              const next = [...prev, ball];
              return next.length > 200 ? next.slice(-200) : next;
            });

            if (msg.scoreboard) {
              const sb = msg.scoreboard as Scoreboard;
              setScoreboard(sb);
              setMatch((prev) => {
                const updated = msg.match
                  ? { ...(prev ?? ({} as MatchSummary)), ...(msg.match as Partial<MatchSummary>), scoreboard: sb }
                  : prev
                    ? { ...prev, lastSeq: seq, scoreboard: sb }
                    : null;
                saveSnapshot(updated, sb, [ball]);
                return updated;
              });
            }

            const outcomeText = ball.wicket
              ? `Wicket! ${ball.batter} out`
              : `${ball.runsBat + ball.extras} run${ball.runsBat + ball.extras === 1 ? '' : 's'}`;
            setAnnouncement(
              `Ball ${ball.over}.${ball.ballInOver}: ${ball.bowler} to ${ball.batter}, ${outcomeText}`
            );
            return;
          }

          if (msg.type === 'commentary') {
            const seq = Number(msg.seq);
            const text = String(msg.text ?? '');
            setBalls((prev) =>
              prev.map((b) => (b.seq === seq ? { ...b, commentary: text } : b))
            );
            return;
          }

          if (msg.type === 'chat' && msg.message) {
            const chatMsg = msg.message as ChatMessage;
            setChatMessages((prev) => {
              const exists = prev.some(
                (m) => (m.id && m.id === chatMsg.id) || (m._id && m._id === chatMsg.id)
              );
              if (exists) return prev;
              return [...prev.slice(-79), chatMsg];
            });
            return;
          }

          if (msg.type === 'leaderboard' && Array.isArray(msg.leaderboard)) {
            setLeaderboard(msg.leaderboard as LeaderboardEntry[]);
            return;
          }

          if (msg.type === 'innings_summary') {
            setInningsSummary({
              matchId: String(msg.matchId ?? matchId),
              loopNumber: Number(msg.loopNumber ?? 1),
              innings: Number(msg.innings ?? 1),
              summaryText: String(msg.summaryText ?? ''),
              highlights: Array.isArray(msg.highlights) ? (msg.highlights as string[]) : [],
            });
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        if (unmountedRef.current) return;
        setConnectionState(navigator.onLine ? 'reconnecting' : 'offline');
        const exp = Math.min(15_000, 500 * Math.pow(2, attemptRef.current));
        const jitter = Math.floor(Math.random() * 500);
        attemptRef.current += 1;
        reconnectTimerRef.current = setTimeout(connect, exp + jitter);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    const handleOnline = () => {
      setConnectionState('reconnecting');
      if (wsRef.current) {
        wsRef.current.close();
      } else {
        connect();
      }
    };
    const handleOffline = () => {
      setConnectionState('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      unmountedRef.current = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [loadInitial, matchId, saveSnapshot]);

  return {
    match,
    scoreboard,
    balls,
    chatMessages,
    leaderboard,
    inningsSummary,
    connectionState,
    lastSeq: lastSeqRef.current,
    loading,
    error,
    fromCache,
    announcement,
    retry: loadInitial,
  };
}
