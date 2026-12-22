'use client';

import React, { useEffect, useState } from 'react';
import { askMatch } from '@/lib/api';
import { AskResult } from '@/lib/types';

interface Props {
  matchId: string;
}

const SAMPLE_QUESTIONS = [
  'Who is currently bowling?',
  'Who is the top scorer?',
  'What is the current run rate?',
  'Who took the most wickets?',
  'How many runs in over 1?',
];

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function AskMatchPanel({ matchId }: Props) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<{ q: string; res: AskResult }>>([]);
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);

  useEffect(() => {
    const win = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    setVoiceSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
  }, []);

  const submitQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    try {
      const res = await askMatch(matchId, trimmed);
      setHistory((prev) => [{ q: trimmed, res }, ...prev.slice(0, 9)]);
      setQuestion('');
    } catch (err) {
      setError((err as Error).message || 'Could not ask match');
    } finally {
      setLoading(false);
    }
  };

  const handleVoice = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) return;

    const recog = new Ctor();
    recog.lang = 'en-IN';
    recog.interimResults = false;
    recog.maxAlternatives = 1;
    setListening(true);

    recog.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };
    recog.onerror = () => setListening(false);
    recog.onend = () => setListening(false);
    recog.start();
  };

  return (
    <section aria-label="Ask the match AI" className="rounded-xl border border-slate-800 bg-pitch-900 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-white">Ask the Match</h2>
          <p className="text-[11px] text-slate-300">
            Provable stats from Mongo aggregations — validated against numeric hallucination.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {SAMPLE_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void submitQuestion(q)}
            disabled={loading}
            className="rounded-full border border-slate-700 bg-pitch-800 px-2.5 py-1 text-[11px] text-slate-200 hover:border-emerald-400"
          >
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(question);
        }}
        className="flex gap-2"
      >
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a question about this match
        </label>
        <input
          id="ask-match-input"
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, bowler, over…"
          className="flex-1 rounded-xl border border-slate-700 bg-pitch-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-400"
        />
        {voiceSupported && (
          <button
            type="button"
            onClick={handleVoice}
            aria-label="Voice ask the match"
            className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${
              listening
                ? 'border-red-400 bg-red-500/20 text-red-200'
                : 'border-slate-700 bg-pitch-800 text-slate-200 hover:border-emerald-400'
            }`}
          >
            {listening ? 'Listening…' : 'Mic'}
          </button>
        )}
        <button
          type="submit"
          disabled={loading || !question.trim()}
          className="rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          {loading ? 'Checking…' : 'Ask'}
        </button>
      </form>

      {error && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-200">
          {error}
        </div>
      )}

      {history.length === 0 ? (
        <p className="text-xs text-slate-400 py-3 text-center">
          Ask anything about this live match — unanswerable questions are cleanly refused.
        </p>
      ) : (
        <div className="space-y-2.5">
          {history.map((item, idx) => (
            <article
              key={idx}
              className="rounded-xl border border-slate-800 bg-pitch-950/60 p-3 space-y-2"
            >
              <div className="text-xs font-semibold text-slate-300">Q: {item.q}</div>
              <p className="text-sm text-white leading-relaxed">{item.res.answer}</p>
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                {item.res.sources ? (
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-emerald-300 font-medium">
                    {item.res.sources.label}
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-slate-400">
                    Out of match scope
                  </span>
                )}
                <span className="rounded-full bg-slate-800 px-2 py-0.5 font-mono text-slate-300">
                  tool: {item.res.toolUsed}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
