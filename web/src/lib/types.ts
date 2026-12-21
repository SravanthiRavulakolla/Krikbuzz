export type ExtraType = 'none' | 'wide' | 'noball' | 'bye' | 'legbye';
export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'fan' | 'admin';
}

export interface Ball {
  seq: number;
  loopNumber?: number;
  innings: number;
  over: number;
  ballInOver: number;
  legal: boolean;
  runsBat: number;
  extras: number;
  extraType: ExtraType;
  wicket: boolean;
  wicketType?: string | null;
  batter: string;
  bowler: string;
  nonStriker: string;
  commentary?: string | null;
  createdAt?: string;
}

export interface Scoreboard {
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: number;
  fours: number;
  sixes: number;
  targetRuns: number | null;
  requiredRunRate: number | null;
  battingWinProb: number;
  lastBall: Ball | null;
  recentBalls: Ball[];
}

export interface MatchSummary {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  oversLimit: number;
  status: 'live' | 'completed';
  currentInnings: number;
  loopNumber: number;
  targetRuns: number | null;
  lastSeq: number;
  scoreboard: Scoreboard;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  userName: string;
  points: number;
  correctExact: number;
  correctAdjacent: number;
}

export interface ChatMessage {
  id?: string;
  _id?: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface Prediction {
  id?: string;
  _id?: string;
  matchId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  pointsAwarded: number | null;
  createdAt: string;
}

export interface AskResult {
  answer: string;
  sources: {
    fromSeq: number;
    toSeq: number;
    label: string;
  } | null;
  toolUsed: string;
  validated: boolean;
}

export interface InningsSummaryEvent {
  matchId: string;
  loopNumber: number;
  innings: number;
  summaryText: string;
  highlights: string[];
}
