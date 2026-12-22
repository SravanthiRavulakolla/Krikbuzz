'use client';

import React, { useState } from 'react';
import { ApiError, sendChatMessage } from '@/lib/api';
import { ChatMessage, User } from '@/lib/types';

interface Props {
  matchId: string;
  messages: ChatMessage[];
  user: User | null;
  token: string | null;
  onOpenAuth: () => void;
}

export function ChatPanel({ matchId, messages, user, token, onOpenAuth }: Props) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    if (!token) {
      onOpenAuth();
      return;
    }

    setSending(true);
    setError(null);
    try {
      await sendChatMessage(matchId, trimmed, token);
      setText('');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 422) {
          setError(`Moderation blocked: ${err.message}`);
        } else if (err.status === 429) {
          setError('Slow down! Max 5 chat messages per 10 seconds.');
        } else {
          setError(err.message);
        }
      } else {
        setError('Failed to send message');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      aria-label="Live fan chat"
      className="rounded-xl border border-slate-800 bg-pitch-900 p-4 flex flex-col gap-3"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-white">Fan Chat</h2>
        <span className="text-[11px] text-slate-300">AI moderated • 5 msg / 10s</span>
      </div>

      <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
        {messages.length === 0 ? (
          <p className="text-xs text-slate-300 py-6 text-center">
            No messages yet. Start cheering for your side!
          </p>
        ) : (
          messages.map((m, idx) => (
            <div
              key={m.id || m._id || `${m.userId}-${idx}`}
              className="rounded-lg border border-slate-800/80 bg-pitch-950/60 px-3 py-2 text-xs"
            >
              <span className="font-semibold text-emerald-300 mr-2">{m.userName}:</span>
              <span className="text-slate-100 break-words">{m.text}</span>
            </div>
          ))
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200"
        >
          {error}
        </div>
      )}

      {!user ? (
        <button
          type="button"
          onClick={onOpenAuth}
          className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
        >
          Sign in to join fan chat
        </button>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="flex gap-2">
          <label htmlFor="fan-chat-input" className="sr-only">
            Fan chat message
          </label>
          <input
            id="fan-chat-input"
            type="text"
            value={text}
            maxLength={300}
            onChange={(e) => setText(e.target.value)}
            placeholder="Cheer on your team…"
            className="flex-1 rounded-xl border border-slate-700 bg-pitch-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-400"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {sending ? '…' : 'Send'}
          </button>
        </form>
      )}
    </section>
  );
}
