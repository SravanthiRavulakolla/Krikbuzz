import {
  AskResult,
  Ball,
  ChatMessage,
  LeaderboardEntry,
  MatchSummary,
  Prediction,
  PredictionBucket,
  User,
} from './types';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:4000';

export const WS_BASE =
  process.env.NEXT_PUBLIC_WS_URL?.replace(/\/$/, '') ||
  API_BASE.replace(/^http/i, 'ws');

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

async function requestJson<T>(path: string, init: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function login(email: string, password: string): Promise<{ token: string; user: User }> {
  return requestJson('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function signup(
  email: string,
  password: string,
  name: string
): Promise<{ token: string; user: User }> {
  return requestJson('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, password, name }),
  });
}

export async function demoLogin(): Promise<{ token: string; user: User }> {
  return requestJson('/api/auth/demo', { method: 'POST' });
}

export async function fetchMatches(): Promise<{ matches: MatchSummary[] }> {
  return requestJson('/api/matches');
}

export async function fetchBallsSince(
  matchId: string,
  since: number,
  limit?: number
): Promise<{ balls: Ball[] }> {
  const limitQuery = typeof limit === 'number' ? `&limit=${limit}` : '';
  return requestJson(`/api/matches/${encodeURIComponent(matchId)}/balls?since=${since}${limitQuery}`);
}

export async function fetchLeaderboard(
  matchId: string
): Promise<{ leaderboard: LeaderboardEntry[] }> {
  return requestJson(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`);
}

export async function fetchMyPredictions(
  matchId: string,
  token: string
): Promise<{ predictions: Prediction[] }> {
  return requestJson(`/api/matches/${encodeURIComponent(matchId)}/predictions/me`, {}, token);
}

export async function submitPrediction(
  matchId: string,
  payload: { innings: number; over: number; bucket: PredictionBucket },
  token: string
): Promise<{ prediction: Prediction }> {
  return requestJson(
    `/api/matches/${encodeURIComponent(matchId)}/predictions`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function fetchChatHistory(matchId: string): Promise<{ messages: ChatMessage[] }> {
  return requestJson(`/api/matches/${encodeURIComponent(matchId)}/chat`);
}

export async function sendChatMessage(
  matchId: string,
  text: string,
  token: string
): Promise<{ message: ChatMessage }> {
  return requestJson(
    `/api/matches/${encodeURIComponent(matchId)}/chat`,
    {
      method: 'POST',
      body: JSON.stringify({ text }),
    },
    token
  );
}

export async function askMatch(matchId: string, question: string): Promise<AskResult> {
  return requestJson(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
    method: 'POST',
    body: JSON.stringify({ question }),
  });
}

export async function fetchSystemStatus() {
  return requestJson<{
    status: string;
    uptimeSeconds: number;
    pid: number;
    redisStatus: string;
    lastSeq: number;
    loopNumber: number;
    currentInnings: number;
    ws: {
      connectedClients: number;
      totalBroadcasts: number;
      sampleCount: number;
      p50LatencyMs: number;
      p95LatencyMs: number;
    };
    simulator: {
      enabled: boolean;
      running: boolean;
      isLeader: boolean;
      instanceId: string;
      intervalMs: number;
      lastTickAt: string | null;
    };
  }>('/api/status');
}
