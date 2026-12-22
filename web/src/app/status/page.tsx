import React from 'react';
import { StatusClient, StatusData } from '@/components/StatusClient';
import { API_BASE } from '@/lib/api';

export const dynamic = 'force-dynamic';

async function getInitialStatus(): Promise<StatusData | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`${API_BASE}/api/status`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as StatusData;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function StatusPage() {
  const initialData = await getInitialStatus();
  return <StatusClient initialData={initialData} />;
}
