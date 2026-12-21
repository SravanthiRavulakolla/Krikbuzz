import { getLLMProvider } from './llm/provider';

const BANNED_PATTERNS: RegExp[] = [
  // English profanity / slurs / self-harm
  /\b(fuck|fucking|fucker|motherfucker|shit|bullshit|bitch|asshole|bastard|cunt|whore|slut|dickhead|retard|faggot|nigger)\b/i,
  /\b(kill\s+yourself|kys|go\s+die)\b/i,
  // Hinglish abuse / slurs
  /\b(madarchod|maderchod|bhenchod|behenchod|bhosdike|bsdk|chutiya|chutiye|harami|haramkhor|kamina|kamine|randi|gandu|gaand|lauda|loda|chodu|kutte|suar)\b/i,
  /\b(mc|bc)\b/i,
];

export interface ModerationResult {
  allowed: boolean;
  layer: 'keyword' | 'llm' | 'fail-open';
  reason?: string;
}

export function checkKeywordModeration(text: string): boolean {
  const normalized = text.replace(/[@$!*_.]+/g, (m) => (m.length > 1 ? '' : m));
  return BANNED_PATTERNS.some((pattern) => pattern.test(text) || pattern.test(normalized));
}

/**
 * Two-layer moderation:
 * 1) Fast deterministic English + Hinglish keyword/regex filter.
 * 2) LLM classifier with a strict 2000ms timeout, fail-open if LLM errors or times out.
 */
export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  if (checkKeywordModeration(text)) {
    return {
      allowed: false,
      layer: 'keyword',
      reason: 'Message blocked by abuse filter',
    };
  }

  try {
    const llm = getLLMProvider();
    const verdict = await llm.generateText(
      `Classify this fan chat message as SAFE or ABUSIVE (reply with one word only): "${text}"`,
      {
        system:
          'You are a strict live sports chat moderation classifier. Reply with only SAFE or ABUSIVE. Block hate speech, harassment, slurs, threats, and severe profanity in English or Hinglish. Allow normal sports banter.',
        timeoutMs: 2000,
        temperature: 0,
      }
    );

    if (verdict.trim().toUpperCase().startsWith('ABUSIVE')) {
      return {
        allowed: false,
        layer: 'llm',
        reason: 'Message blocked by AI moderation',
      };
    }
    return { allowed: true, layer: 'llm' };
  } catch (err) {
    // Fail-open after Layer 1 keyword check so live chat stays available during LLM outages
    console.warn('[Moderation] LLM timeout/error, failing open:', (err as Error).message);
    return { allowed: true, layer: 'fail-open' };
  }
}
