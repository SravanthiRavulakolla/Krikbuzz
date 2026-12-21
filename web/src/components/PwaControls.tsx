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

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void togglePush()}
      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
        subscribed
          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
          : 'border-slate-800 bg-pitch-900 text-slate-300 hover:border-slate-600 hover:text-white'
      }`}
    >
      {subscribed ? 'Wicket Alerts On' : 'Wicket Alerts'}
    </button>
  );
}
