export interface MatchEvent {
  type: 'ball' | 'commentary' | 'chat' | 'leaderboard' | 'innings_summary';
  matchId: string;
  [key: string]: unknown;
}

type MatchEventHandler = (event: MatchEvent) => void | Promise<void>;

const handlers = new Set<MatchEventHandler>();

export function registerMatchEventHandler(handler: MatchEventHandler): () => void {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}

export async function publishMatchEvent(event: MatchEvent): Promise<void> {
  for (const handler of handlers) {
    await handler(event);
  }
}
