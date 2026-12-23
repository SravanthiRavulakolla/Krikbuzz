import http from 'http';
import { URL } from 'url';
import Redis from 'ioredis';
import WebSocket, { WebSocketServer } from 'ws';
import { BallModel, MatchModel } from '../db/models';
import { getRedis, getRedisSubscriber, redisKey } from '../db/redis';
import { MatchEvent, registerMatchEventHandler } from './eventBus';
import { computeScoreboard } from './scoreboard';

interface ClientSession {
  ws: WebSocket;
  matchId: string;
  state: 'buffering' | 'live';
  buffer: MatchEvent[];
  lastSentSeq: number;
  isAlive: boolean;
}

const CHANNEL_PREFIX = redisKey('match:');

export class WsHub {
  private wss: WebSocketServer | null = null;
  private clientsByMatch = new Map<string, Set<ClientSession>>();
  private allClients = new Set<ClientSession>();
  private subscribedChannels = new Set<string>();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private unregisterEventBus: (() => void) | null = null;
  private latencySamplesMs: number[] = [];
  private totalBroadcasts = 0;

  constructor(
    private readonly customPub?: Redis,
    private readonly customSub?: Redis,
    private readonly bindEventBus = true
  ) {}

  private pubClient(): Redis {
    return this.customPub ?? getRedis();
  }

  private subClient(): Redis {
    return this.customSub ?? getRedisSubscriber();
  }

  attach(server: http.Server): void {
    if (this.wss) return;

    this.wss = new WebSocketServer({ noServer: true });

    server.on('upgrade', (req, socket, head) => {
      try {
        const parsed = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
        if (parsed.pathname !== '/ws') {
          socket.destroy();
          return;
        }
        this.wss!.handleUpgrade(req, socket, head, (ws) => {
          void this.handleConnection(ws, parsed);
        });
      } catch {
        socket.destroy();
      }
    });

    // Subscribe Redis pub/sub dispatcher once
    const sub = this.subClient();
    sub.on('message', (channel, message) => {
      if (!channel.startsWith(CHANNEL_PREFIX)) return;
      try {
        const event = JSON.parse(message) as MatchEvent;
        this.fanOutLocal(event);
      } catch (err) {
        console.error('[WsHub] failed to parse Redis message:', (err as Error).message);
      }
    });

    // Hook internal eventBus -> Redis Pub/Sub (or local fallback if Redis not ready)
    if (this.bindEventBus) {
      this.unregisterEventBus = registerMatchEventHandler(async (event) => {
        const payload = {
          ...event,
          publishedAtMs: Date.now(),
        };
        await this.publish(payload);
      });
    }

    // Heartbeat ping/pong cleanup every 25s
    this.heartbeatTimer = setInterval(() => {
      for (const client of this.allClients) {
        if (!client.isAlive) {
          this.cleanupClient(client);
          client.ws.terminate();
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }, 25_000);
  }

  private async ensureRedisChannel(matchId: string): Promise<void> {
    const channel = `${CHANNEL_PREFIX}${matchId}`;
    if (this.subscribedChannels.has(channel)) return;
    this.subscribedChannels.add(channel);
    try {
      const sub = this.subClient();
      await sub.subscribe(channel);
    } catch (err) {
      this.subscribedChannels.delete(channel);
      console.warn('[WsHub] Redis subscribe warning:', (err as Error).message);
    }
  }

  async publish(event: MatchEvent & { publishedAtMs?: number }): Promise<void> {
    const channel = `${CHANNEL_PREFIX}${event.matchId}`;
    const serialized = JSON.stringify(event);

    try {
      const redis = this.pubClient();
      if (redis.status === 'ready') {
        await this.ensureRedisChannel(event.matchId);
        await redis.publish(channel, serialized);
        return;
      }
    } catch (err) {
      console.warn('[WsHub] Redis publish fallback to local:', (err as Error).message);
    }

    this.fanOutLocal(event);
  }

  fanOutLocal(event: MatchEvent & { publishedAtMs?: number }): void {
    const room = this.clientsByMatch.get(event.matchId);
    if (!room || room.size === 0) return;

    const startMs = Date.now();
    // Serialize once for all live sockets in the room (zero per-client DB or JSON overhead)
    const serialized = JSON.stringify(event);
    const seq = typeof event.seq === 'number' ? event.seq : null;

    for (const client of room) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.state === 'buffering') {
        client.buffer.push(event);
        continue;
      }

      if (event.type === 'ball' && seq !== null) {
        if (seq <= client.lastSentSeq) {
          continue; // Deduplicate
        }
        client.lastSentSeq = seq;
      }

      client.ws.send(serialized);
    }

    const fanoutEndMs = Date.now();
    const latency =
      typeof event.publishedAtMs === 'number'
        ? Math.max(0, fanoutEndMs - event.publishedAtMs)
        : Math.max(0, fanoutEndMs - startMs);

    this.recordLatency(latency);
    this.totalBroadcasts += 1;
  }

  private async handleConnection(ws: WebSocket, url: URL): Promise<void> {
    const matchId = url.searchParams.get('matchId') || 'demo';
    const sinceParam = url.searchParams.get('since');
    const since = sinceParam !== null ? Number(sinceParam) : 0;

    if (!Number.isInteger(since) || since < 0) {
      ws.close(1008, 'Invalid since parameter');
      return;
    }

    const match = await MatchModel.findById(matchId).lean();
    if (!match) {
      ws.close(1008, 'Match not found');
      return;
    }

    const session: ClientSession = {
      ws,
      matchId,
      state: 'buffering',
      buffer: [],
      lastSentSeq: since,
      isAlive: true,
    };

    ws.on('pong', () => {
      session.isAlive = true;
    });
    ws.on('close', () => {
      this.cleanupClient(session);
    });
    ws.on('error', () => {
      this.cleanupClient(session);
    });

    if (!this.clientsByMatch.has(matchId)) {
      this.clientsByMatch.set(matchId, new Set());
    }
    this.clientsByMatch.get(matchId)!.add(session);
    this.allClients.add(session);

    await this.ensureRedisChannel(matchId);

    try {
      // Replay missed balls seq > since from MongoDB in ascending order.
      // For cold-start (since === 0), cap replay to latest 200 balls; for reconnects (since > 0), replay all missed balls.
      const missedBalls =
        since === 0
          ? (
              await BallModel.find({ matchId, seq: { $gt: 0 } })
                .sort({ seq: -1 })
                .limit(200)
                .lean()
            ).reverse()
          : await BallModel.find({
              matchId,
              seq: { $gt: since },
            })
              .sort({ seq: 1 })
              .lean();

      if (missedBalls.length > 0 && ws.readyState === WebSocket.OPEN) {
        // Precompute current-innings balls once to attach scoreboard on final replayed ball
        const currentInningsBalls = await BallModel.find({
          matchId,
          loopNumber: match.loopNumber,
          innings: match.currentInnings,
        })
          .sort({ seq: 1 })
          .lean();

        const latestBoard = computeScoreboard(currentInningsBalls, {
          innings: match.currentInnings,
          oversLimit: match.oversLimit,
          targetRuns: match.targetRuns,
        });

        for (let i = 0; i < missedBalls.length; i++) {
          if (ws.readyState !== WebSocket.OPEN) break;
          const b = missedBalls[i];
          if (b.seq <= session.lastSentSeq) continue;

          const isLastReplay = i === missedBalls.length - 1;
          const msg: Record<string, unknown> = {
            type: 'ball',
            matchId,
            seq: b.seq,
            ball: b,
            replayed: true,
          };
          if (isLastReplay) {
            msg.scoreboard = latestBoard;
          }
          ws.send(JSON.stringify(msg));
          session.lastSentSeq = b.seq;
        }
      }

      // Flush buffered live events while deduplicating by seq
      while (session.buffer.length > 0 && ws.readyState === WebSocket.OPEN) {
        const buffered = session.buffer.shift()!;
        const seq = typeof buffered.seq === 'number' ? buffered.seq : null;
        if (buffered.type === 'ball' && seq !== null) {
          if (seq <= session.lastSentSeq) continue;
          session.lastSentSeq = seq;
        }
        ws.send(JSON.stringify(buffered));
      }

      session.state = 'live';
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'ready',
            matchId,
            lastSeq: session.lastSentSeq,
          })
        );
      }
    } catch (err) {
      console.error('[WsHub] replay error:', (err as Error).message);
      this.cleanupClient(session);
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1011, 'Replay failed');
      }
    }
  }

  private cleanupClient(session: ClientSession): void {
    this.allClients.delete(session);
    const room = this.clientsByMatch.get(session.matchId);
    if (room) {
      room.delete(session);
      if (room.size === 0) {
        this.clientsByMatch.delete(session.matchId);
      }
    }
  }

  private recordLatency(ms: number): void {
    this.latencySamplesMs.push(ms);
    if (this.latencySamplesMs.length > 500) {
      this.latencySamplesMs.shift();
    }
  }

  getMetrics() {
    const sorted = [...this.latencySamplesMs].sort((a, b) => a - b);
    const percentile = (p: number) => {
      if (sorted.length === 0) return 0;
      const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
      return sorted[idx];
    };

    return {
      connectedClients: this.allClients.size,
      totalBroadcasts: this.totalBroadcasts,
      sampleCount: sorted.length,
      p50LatencyMs: percentile(50),
      p95LatencyMs: percentile(95),
    };
  }

  async close(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.unregisterEventBus) {
      this.unregisterEventBus();
      this.unregisterEventBus = null;
    }
    for (const client of this.allClients) {
      client.ws.terminate();
    }
    this.allClients.clear();
    this.clientsByMatch.clear();
    if (this.wss) {
      await new Promise<void>((resolve) => this.wss!.close(() => resolve()));
      this.wss = null;
    }
  }
}

export const wsHub = new WsHub();
