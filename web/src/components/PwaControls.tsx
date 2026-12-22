'use client';

import React, { useEffect, useState } from 'react';
import { API_BASE } from '@/lib/api';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function PwaControls() {
  const [pushSupported, setPushSupported] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    navigator.serviceWorker
      .register('/sw.js')
      .then(async (reg) => {
        if ('PushManager' in window) {
          setPushSupported(true);
          const sub = await reg.pushManager.getSubscription();
          setSubscribed(Boolean(sub));
        }
      })
      .catch(() => {});
  }, []);

  const togglePush = async () => {
    if (!('serviceWorker' in navigator)) return;
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (existing) {
        await fetch(`${API_BASE}/api/push/subscribe`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: existing.endpoint }),
        });
        await existing.unsubscribe();
        setSubscribed(false);
        return;
      }

      const keyRes = await fetch(`${API_BASE}/api/push/vapid-public-key`);
      const keyData = (await keyRes.json()) as { publicKey: string | null; enabled: boolean };
      if (!keyData.enabled || !keyData.publicKey) {
        return;
      }

      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return;

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey) as unknown as BufferSource,
      });

      const json = sub.toJSON();
      await fetch(`${API_BASE}/api/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
        }),
      });
      setSubscribed(true);
    } catch {
      // ignore if user denied or unsupported
    } finally {
      setBusy(false);
    }
  };

  if (!pushSupported) return null;

  const label = subscribed ? 'Disable wicket push alerts' : 'Enable wicket push alerts';

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void togglePush()}
      aria-label={label}
      title={subscribed ? 'Wicket Alerts On' : 'Wicket Alerts'}
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition ${
        subscribed
          ? 'border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
          : 'border-slate-700 bg-pitch-900 text-slate-200 hover:border-emerald-400 hover:text-white'
      }`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill={subscribed ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
        aria-hidden="true"
      >
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
    </button>
  );
}
