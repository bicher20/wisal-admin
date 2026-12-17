import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Image Docker légère (serveur Node autonome)
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  // Les composants Ant Design / ProComponents sont transpilés pour le rendu serveur
  transpilePackages: ['@ant-design/pro-components'],
  experimental: { agentUpgrade: false },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
