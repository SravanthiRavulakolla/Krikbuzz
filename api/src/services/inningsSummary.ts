import { BallModel, InningsSummaryModel, MatchModel } from '../db/models';
import { validateNumbersInAnswer } from './askAgent';
import { publishMatchEvent } from './eventBus';
import { getLLMProvider } from './llm/provider';
import { computeScoreboard } from './scoreboard';

export async function generateInningsSummary(params: {
  matchId: string;
  loopNumber: number;
  innings: number;
}): Promise<{ summaryText: string; highlights: string[] } | null> {
  const { matchId, loopNumber, innings } = params;

  const existing = await InningsSummaryModel.findOne({ matchId, loopNumber, innings }).lean();
  if (existing) {
    return { summaryText: existing.summaryText, highlights: existing.highlights };
  }

  const match = await MatchModel.findById(matchId).lean();
  if (!match) return null;

  const balls = await BallModel.find({ matchId, loopNumber, innings }).sort({ seq: 1 }).lean();
  if (balls.length === 0) return null;

  const sb = computeScoreboard(balls, {
    innings,
    oversLimit: match.oversLimit,
    targetRuns: match.targetRuns,
  });

  // Compute top batter & top bowler purely in code
  const batterRuns = new Map<string, number>();
  const bowlerWickets = new Map<string, number>();
  for (const b of balls) {
    batterRuns.set(b.batter, (batterRuns.get(b.batter) ?? 0) + b.runsBat);
    if (b.wicket) {
      bowlerWickets.set(b.bowler, (bowlerWickets.get(b.bowler) ?? 0) + 1);
    }
  }
  const topBatter = [...batterRuns.entries()].sort((a, b) => b[1] - a[1])[0];
  const topBowler = [...bowlerWickets.entries()].sort((a, b) => b[1] - a[1])[0];

  const statsPayload = {
    innings,
    team: innings === 1 ? match.teamA : match.teamB,
    runs: sb.runs,
    wickets: sb.wickets,
    overs: sb.overs,
    runRate: sb.runRate,
    fours: sb.fours,
    sixes: sb.sixes,
    extras: sb.extras,
    topBatter: topBatter ? { name: topBatter[0], runs: topBatter[1] } : null,
    topBowler: topBowler ? { name: topBowler[0], wickets: topBowler[1] } : null,
  };

  const fallbackSummary = `${statsPayload.team} finished Innings ${innings} at ${sb.runs}/${sb.wickets} in ${sb.overs} overs (RR ${sb.runRate}).`;
  const fallbackHighlights = [
    `Total ${sb.runs}/${sb.wickets} in ${sb.overs} overs at a run rate of ${sb.runRate}.`,
    `Boundary count: ${sb.fours} fours and ${sb.sixes} sixes (${sb.extras} extras).`,
    topBatter
      ? `Top scorer: ${topBatter[0]} with ${topBatter[1]} runs${
          topBowler ? `; top bowler: ${topBowler[0]} (${topBowler[1]} wickets)` : ''
        }.`
      : `All ${balls.length} deliveries recorded with seq #${balls[0].seq}-#${balls[balls.length - 1].seq}.`,
  ];

  let summaryText = fallbackSummary;
  let highlights = fallbackHighlights;

  try {
    const llm = getLLMProvider();
    const raw = await llm.generateText(
      `STATS_JSON: ${JSON.stringify(statsPayload)}\nWrite JSON {"summaryText":"...","highlights":["...","...","..."]} with EXACTLY 3 concise highlights using ONLY numbers in STATS_JSON.`,
      {
        system:
          'You are a grounded cricket innings analyst. Never invent numbers. Output strict JSON with summaryText and 3 highlights.',
        timeoutMs: 3500,
        temperature: 0.2,
      }
    );
    const matchJson = raw.match(/\{[\s\S]*\}/);
    if (matchJson) {
      const parsed = JSON.parse(matchJson[0]) as {
        summaryText?: string;
        highlights?: string[];
      };
      if (
        typeof parsed.summaryText === 'string' &&
        Array.isArray(parsed.highlights) &&
        parsed.highlights.length === 3
      ) {
        const combined = [parsed.summaryText, ...parsed.highlights].join(' ');
        const check = validateNumbersInAnswer(combined, statsPayload);
        if (check.valid) {
          summaryText = parsed.summaryText.trim();
          highlights = parsed.highlights.map((h) => String(h).trim());
        }
      }
    }
  } catch {
    // Use deterministic computed fallback
  }

  await InningsSummaryModel.findOneAndUpdate(
    { matchId, loopNumber, innings },
    { $setOnInsert: { summaryText, highlights } },
    { upsert: true }
  );

  await publishMatchEvent({
    type: 'innings_summary',
    matchId,
    loopNumber,
    innings,
    summaryText,
    highlights,
  });

  return { summaryText, highlights };
}
