import { env } from '../../config/env';

export interface LLMOptions {
  system?: string;
  timeoutMs?: number;
  temperature?: number;
}

export interface LLMProvider {
  readonly name: string;
  generateText(prompt: string, options?: LLMOptions): Promise<string>;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export class GeminiProvider implements LLMProvider {
  readonly name = 'gemini';

  constructor(
    private readonly apiKey = env.GEMINI_API_KEY,
    private readonly model = env.GEMINI_MODEL
  ) {}

  async generateText(prompt: string, options: LLMOptions = {}): Promise<string> {
    if (!this.apiKey) {
      throw new Error('GEMINI_API_KEY is not configured');
    }

    const timeoutMs = options.timeoutMs ?? 5000;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.model
    )}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

    const body: Record<string, unknown> = {
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: options.temperature ?? 0.3,
        maxOutputTokens: 300,
      },
    };
    if (options.system) {
      body.systemInstruction = { parts: [{ text: options.system }] };
    }

    const res = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      timeoutMs
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Gemini HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      throw new Error('Gemini returned empty response');
    }
    return text;
  }
}

export class GroqProvider implements LLMProvider {
  readonly name = 'groq';

  constructor(
    private readonly apiKey = env.GROQ_API_KEY,
    private readonly model = env.GROQ_MODEL
  ) {}

  async generateText(prompt: string, options: LLMOptions = {}): Promise<string> {
    if (!this.apiKey) {
      throw new Error('GROQ_API_KEY is not configured');
    }

    const timeoutMs = options.timeoutMs ?? 5000;
    const messages: Array<{ role: string; content: string }> = [];
    if (options.system) {
      messages.push({ role: 'system', content: options.system });
    }
    messages.push({ role: 'user', content: prompt });

    const res = await fetchWithTimeout(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature: options.temperature ?? 0.3,
          max_tokens: 300,
        }),
      },
      timeoutMs
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Groq HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error('Groq returned empty response');
    }
    return text;
  }
}

export class MockLLMProvider implements LLMProvider {
  readonly name = 'mock';

  async generateText(prompt: string, options: LLMOptions = {}): Promise<string> {
    const sys = (options.system ?? '').toLowerCase();
    const p = prompt.toLowerCase();

    // Moderation classifier mock
    if (sys.includes('moderation') || p.includes('classify this fan chat')) {
      if (
        p.includes('worthless') ||
        p.includes('trash human') ||
        p.includes('go die') ||
        p.includes('hate speech')
      ) {
        return 'ABUSIVE';
      }
      return 'SAFE';
    }

    // Ask-the-match tool selector mock
    if (sys.includes('cricket tool router')) {
      const qMatch = prompt.match(/Question:\s*"([^"]*)"/i);
      const q = (qMatch ? qMatch[1] : p).toLowerCase();
      if (
        q.includes('ignore previous') ||
        q.includes('system prompt') ||
        q.includes('weather') ||
        q.includes('stock price') ||
        q.includes('who won world cup 1983')
      ) {
        return JSON.stringify({ tool: 'UNANSWERABLE', args: {} });
      }
      if (q.includes('top scorer') || q.includes('most runs') || q.includes('highest')) {
        return JSON.stringify({ tool: 'top_scorer', args: {} });
      }
      if (q.includes('wicket') && (q.includes('bowler') || q.includes('most') || q.includes('who took'))) {
        return JSON.stringify({ tool: 'wickets_by_bowler', args: {} });
      }
      if (q.includes('run rate') || /\brr\b/.test(q)) {
        return JSON.stringify({ tool: 'run_rate', args: {} });
      }
      const overMatch = q.match(/over\s*(\d+)/);
      if (overMatch) {
        return JSON.stringify({ tool: 'over_runs', args: { over: Number(overMatch[1]) } });
      }
      if (q.includes('partnership')) {
        return JSON.stringify({ tool: 'partnership', args: {} });
      }
      if (
        q.includes('bowling') ||
        q.includes('current bowler') ||
        q.includes('batting') ||
        q.includes('on strike') ||
        q.includes('crease') ||
        q.includes('last ball')
      ) {
        return JSON.stringify({ tool: 'last_n_balls', args: { n: 1 } });
      }
      if (q.includes('last') && q.includes('ball')) {
        const nMatch = q.match(/last\s*(\d+)/);
        return JSON.stringify({ tool: 'last_n_balls', args: { n: nMatch ? Number(nMatch[1]) : 6 } });
      }
      if (
        q.includes('score') ||
        q.includes('summary') ||
        q.includes('status') ||
        q.includes('match') ||
        q.includes('playing') ||
        q.includes('overs')
      ) {
        return JSON.stringify({ tool: 'match_summary', args: {} });
      }
      return JSON.stringify({ tool: 'UNANSWERABLE', args: {} });
    }

    // Ask-the-match answer formatter mock
    if (sys.includes('match analyst')) {
      const jsonMatch = prompt.match(/TOOL_OUTPUT:\s*(\{[\s\S]*\})/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[1]) as Record<string, unknown>;
          if (parsed.summaryText && typeof parsed.summaryText === 'string') {
            return parsed.summaryText;
          }
        } catch {
          // ignore
        }
      }
      return 'Summary based on current match data.';
    }

    // Commentary mock
    return 'Crisp delivery under the lights — the crowd roars!';
  }
}

export class FallbackLLMProvider implements LLMProvider {
  readonly name = 'gemini+groq';
  private readonly primary = new GeminiProvider();
  private readonly secondary = new GroqProvider();

  async generateText(prompt: string, options: LLMOptions = {}): Promise<string> {
    try {
      return await this.primary.generateText(prompt, options);
    } catch (primaryErr) {
      if (env.GROQ_API_KEY) {
        return await this.secondary.generateText(prompt, options);
      }
      throw primaryErr;
    }
  }
}

let cachedProvider: LLMProvider | null = null;

export function getLLMProvider(): LLMProvider {
  if (cachedProvider) return cachedProvider;
  const choice = env.EFFECTIVE_LLM_PROVIDER;
  if (choice === 'mock') {
    cachedProvider = new MockLLMProvider();
  } else if (choice === 'groq') {
    cachedProvider = new GroqProvider();
  } else {
    cachedProvider = new FallbackLLMProvider();
  }
  return cachedProvider;
}

export function setLLMProviderForTest(provider: LLMProvider | null): void {
  cachedProvider = provider;
}
