/** @type {import('next').NextConfig} */
const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Proxy all /api/* requests to the Job Radar server so the browser never
  // talks directly to the ingestion runtime. The dashboard is control-plane only.
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${apiBaseUrl}/api/:path*`,
      },
    ];
  },
};

module.exports = nextConfig;
