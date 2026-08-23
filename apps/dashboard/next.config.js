/** @type {import('next').NextConfig} */

// Local E2E/dev proxying: when NEXT_API_REWRITE_TARGET is set (e.g.
// http://127.0.0.1:4000), same-origin /api|/webhooks|/health paths are
// rewritten to the Fastify server — mirroring the Caddy layout used in
// production so behavior matches deployment exactly.
async function rewrites() {
  const target = process.env.NEXT_API_REWRITE_TARGET;
  if (!target) return [];
  return [
    { source: '/api/:path*', destination: `${target}/api/:path*` },
    { source: '/webhooks/:path*', destination: `${target}/webhooks/:path*` },
    { source: '/health/:path*', destination: `${target}/health/:path*` },
  ];
}

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Standalone output is produced ONLY for container builds (Dockerfile sets
  // this flag): it requires symlink privileges that plain Windows checkouts
  // don't have. Local dev/builds stay in default mode.
  ...(process.env.NEXT_OUTPUT_STANDALONE === 'true' ? { output: 'standalone' } : {}),
  rewrites,
};

module.exports = nextConfig;
