'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { fetchSystemStatus } from '@/lib/api';

export type StatusData = Awaited<ReturnType<typeof fetchSystemStatus>>;

export function StatusClient({ initialData }: { initialData: StatusData | null }) {
  const [data, setData] = useState<StatusData | null>(initialData);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetchSystemStatus()
        .then((res) => {
          if (active) {
            setData(res);
            setError(null);
          }
        })
        .catch((err: Error) => {
          if (active) setError(err.message || 'Status endpoint unreachable');
        });
    };
    load();
    const timer = setInterval(load, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <main className="min-h-screen bg-pitch-950 px-4 py-6 text-slate-100">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-extrabold text-white">Krikbuzz Live — Observability</h1>
            <p className="text-xs text-slate-300">
              Honest realtime telemetry refreshed every 3 seconds (public, no login required)
            </p>
          </div>
          <Link
            href="/"
            className="shrink-0 rounded-lg border border-slate-700 bg-pitch-900 px-3 py-1.5 text-xs font-semibold text-slate-100 hover:border-emerald-400 whitespace-nowrap"
          >
            Back
          </Link>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-100"
          >
            {error}
          </div>
        )}

        {!data && !error ? (
          <div className="grid grid-cols-2 gap-3 animate-pulse sm:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="h-24 rounded-xl border border-slate-800 bg-pitch-900" />
            ))}
          </div>
        ) : (
          data && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <MetricCard label="WS Connections" value={String(data.ws.connectedClients)} />
              <MetricCard label="p50 Fan-out" value={`${data.ws.p50LatencyMs} ms`} />
              <MetricCard label="p95 Fan-out" value={`${data.ws.p95LatencyMs} ms`} />
              <MetricCard label="Last Seq" value={`#${data.lastSeq}`} />
              <MetricCard
                label="Simulator"
                value={data.simulator.running ? 'Running' : 'Paused'}
                hint={`Leader: ${data.simulator.isLeader ? 'Yes' : 'Standby'} · ${data.simulator.intervalMs}ms`}
              />
              <MetricCard
                label="Redis Pub/Sub"
                value={data.redisStatus}
                hint={`Loop #${data.loopNumber} · Inn ${data.currentInnings}`}
              />
              <MetricCard label="Broadcasts" value={String(data.ws.totalBroadcasts)} />
              <MetricCard label="Uptime" value={`${data.uptimeSeconds}s`} />
              <MetricCard label="PID" value={String(data.pid)} />
            </div>
          )
        )}
      </div>
    </main>
  );
}

function MetricCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-pitch-900 p-4">
      <div className="text-[11px] uppercase tracking-wider text-slate-300">{label}</div>
      <div className="mt-1 text-xl font-extrabold text-emerald-300 tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-[11px] text-slate-300">{hint}</div>}
    </div>
  );
}
