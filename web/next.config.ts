import type { NextConfig } from 'next';

const rawApiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    if (!rawApiUrl) return [];
    return [
      {
        source: '/api/:path*',
        destination: `${rawApiUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
