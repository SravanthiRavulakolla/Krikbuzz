import { BallModel, IBall } from '../db/models';
import { publishMatchEvent } from './eventBus';
import { getLLMProvider } from './llm/provider';

export function templateCommentary(ball: Pick<
  IBall,
  'over' | 'ballInOver' | 'runsBat' | 'extras' | 'extraType' | 'wicket' | 'wicketType' | 'batter' | 'bowler'
>): string {
  if (ball.wicket) {
    return `OUT! ${ball.bowler} strikes — ${ball.batter} departs (${ball.wicketType ?? 'out'})!`;
  }
  if (ball.extraType === 'wide') {
    return `Wide ball down the leg side from ${ball.bowler}, +${ball.extras} extra.`;
  }
  if (ball.extraType === 'noball') {
    return `No-ball by ${ball.bowler}! ${ball.batter} picks up ${ball.runsBat} off the bat plus the extra.`;
  }
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') {
    return `${ball.extraType === 'bye' ? 'Bye' : 'Leg-bye'}! ${ball.batter} sneaks ${ball.extras} run${ball.extras > 1 ? 's' : ''}.`;
  }
  if (ball.runsBat === 6) {
    return `SIX! ${ball.batter} launches ${ball.bowler} high over the ropes!`;
  }
  if (ball.runsBat === 4) {
    return `FOUR! ${ball.batter} creams ${ball.bowler} through the gap to the boundary.`;
  }
  if (ball.runsBat === 0) {
    return `Dot ball — tight line from ${ball.bowler} to ${ball.batter}.`;
  }
  return `${ball.batter} works ${ball.bowler} away for ${ball.runsBat} run${ball.runsBat > 1 ? 's' : ''}.`;
}

class CommentaryQueue {
  private queue: IBall[] = [];
  private active = 0;
  private readonly concurrency = 2;

  enqueue(ball: IBall): void {
    this.queue.push(ball);
    this.drain();
  }

  private drain(): void {
    while (this.active < this.concurrency && this.queue.length > 0) {
      const next = this.queue.shift()!;
      this.active += 1;
      void this.processBall(next).finally(() => {
        this.active -= 1;
        this.drain();
      });
    }
  }

  private async processBall(ball: IBall): Promise<void> {
    let text = '';
    try {
      const llm = getLLMProvider();
      const prompt = [
        `Ball data only (do not invent any other numbers or match totals):`,
        `Over ${ball.over}.${ball.ballInOver}, Bowler: ${ball.bowler}, Batter: ${ball.batter},`,
        `Runs off bat: ${ball.runsBat}, Extras: ${ball.extras} (${ball.extraType}), Wicket: ${
          ball.wicket ? ball.wicketType ?? 'yes' : 'no'
        }.`,
        `Write ONE exciting 10-18 word cricket commentary line describing only this delivery.`,
      ].join(' ');

      const generated = await llm.generateText(prompt, {
        system:
          'You are a live cricket commentator. Describe ONLY the single ball provided. Output one crisp sentence. Never invent totals, milestones, or external stats.',
        timeoutMs: 3500,
        temperature: 0.4,
      });

      text = generated.replace(/\s+/g, ' ').trim();
    } catch {
      text = templateCommentary(ball);
    }

    if (!text) {
      text = templateCommentary(ball);
    }

    await BallModel.updateOne(
      { matchId: ball.matchId, seq: ball.seq },
      { $set: { commentary: text } }
    );

    await publishMatchEvent({
      type: 'commentary',
      matchId: ball.matchId,
      seq: ball.seq,
      text,
    });
  }
}

export const commentaryQueue = new CommentaryQueue();
