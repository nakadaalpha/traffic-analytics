import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async headers() {
    return [
      {
        // Terapkan header keamanan enterprise standar OWASP ke seluruh rute
        source: '/:path*',
        headers: [
          {
            key: 'X-DNS-Prefetch-Control',
            value: 'on',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'strict-origin-when-cross-origin',
          },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
          },
        ],
      },
    ];
  },
  async rewrites() {
    const isDev = process.env.NODE_ENV !== 'production';
    const defaultBackendUrl = isDev
      ? 'http://localhost:5000'
      : 'https://traffic-analytics-api.fireup-dist.workers.dev';
    const backendUrl = process.env.BACKEND_INTERNAL_URL || defaultBackendUrl;
    return [
      {
        source: '/api/track/:path*',
        destination: `${backendUrl}/api/track/:path*`,
      },
      {
        source: '/api/auth/:path*',
        destination: `${backendUrl}/api/auth/:path*`,
      },
      {
        source: '/api/v1/:path*',
        destination: `${backendUrl}/api/v1/:path*`,
      },
      {
        source: '/api/composio/:path*',
        destination: `${backendUrl}/api/composio/:path*`,
      },
      {
        source: '/api/webhooks/:path*',
        destination: `${backendUrl}/api/webhooks/:path*`,
      },
      {
        source: '/api/media/:path*',
        destination: `${backendUrl}/api/media/:path*`,
      },
    ];
  },
};

export default nextConfig;
