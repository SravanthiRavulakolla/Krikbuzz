import http from 'http';
import https from 'https';
import { Request, Response } from 'express';

const SKIP_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'keep-alive',
  'transfer-encoding',
  'content-length',
  'accept-encoding',
]);

const SKIP_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'content-length',
  'content-encoding',
]);

export function createFrontendProxyHandler(frontendBaseUrl: string) {
  const targetBase = new URL(frontendBaseUrl);
  const transport = targetBase.protocol === 'https:' ? https : http;

  return (req: Request, res: Response): void => {
    // Prevent accidental proxy loops
    if (req.headers['x-krikbuzz-proxy'] === '1') {
      res.status(508).json({ error: 'Proxy loop detected' });
      return;
    }

    // Never proxy API or WS paths
    if (req.path.startsWith('/api') || req.path === '/ws') {
      res.status(404).json({ error: 'Not found' });
      return;
    }

    const upstreamUrl = new URL(req.originalUrl, targetBase);
    const headers: http.OutgoingHttpHeaders = {};

    for (const [key, value] of Object.entries(req.headers)) {
      if (!SKIP_REQUEST_HEADERS.has(key.toLowerCase()) && value !== undefined) {
        headers[key] = value;
      }
    }
    headers.host = targetBase.host;
    headers['accept-encoding'] = 'identity';
    headers['x-krikbuzz-proxy'] = '1';

    const proxyReq = transport.request(
      upstreamUrl,
      {
        method: req.method,
        headers,
        timeout: 15_000,
      },
      (proxyRes) => {
        res.status(proxyRes.statusCode ?? 502);
        for (const [key, value] of Object.entries(proxyRes.headers)) {
          if (!SKIP_RESPONSE_HEADERS.has(key.toLowerCase()) && value !== undefined) {
            res.setHeader(key, value);
          }
        }
        proxyRes.pipe(res);
      }
    );

    proxyReq.on('timeout', () => {
      proxyReq.destroy(new Error('Upstream timeout'));
    });

    proxyReq.on('error', (err) => {
      if (!res.headersSent) {
        res.status(502).json({
          error: 'Frontend upstream unavailable',
          detail: err.message,
        });
      } else {
        res.end();
      }
    });

    proxyReq.end();
  };
}
