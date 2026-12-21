'use client';

import React, { useState } from 'react';
import { ApiError, demoLogin, login, signup } from '@/lib/api';
import { User } from '@/lib/types';

interface Props {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, user: User) => void;
}

export function AuthModal({ open, onClose, onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res =
        mode === 'login'
          ? await login(email, password)
          : await signup(email, password, name);
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await demoLogin();
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-pitch-900 p-5 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <h2 id="auth-modal-title" className="text-base font-bold text-white">
            {mode === 'login' ? 'Sign in to Krikbuzz Live' : 'Create Fan Account'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            Close
          </button>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void handleDemo()}
          className="mb-4 w-full rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2.5 text-sm font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
        >
          ⚡ Instant Demo Fan Login (1-Click)
        </button>

        <div className="flex gap-2 mb-4 text-xs">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`flex-1 rounded-lg py-2 font-semibold ${
              mode === 'login' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Log in
          </button>
          <button
            type="button"
            onClick={() => setMode('signup')}
            className={`flex-1 rounded-lg py-2 font-semibold ${
              mode === 'signup' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="block text-xs text-slate-300 mb-1">
                Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-pitch-950 px-3 py-2 text-sm text-white"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs text-slate-300 mb-1">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-pitch-950 px-3 py-2 text-sm text-white"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs text-slate-300 mb-1">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-pitch-950 px-3 py-2 text-sm text-white"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs text-red-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {loading ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>
      </div>
    </div>
  );
}
