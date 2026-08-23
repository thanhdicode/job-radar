/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Standalone output is produced ONLY for container builds (Dockerfile sets
  // this flag): it requires symlink privileges that plain Windows checkouts
  // don't have. Local dev/builds stay in default mode.
  ...(process.env.NEXT_OUTPUT_STANDALONE === 'true' ? { output: 'standalone' } : {}),
};

module.exports = nextConfig;
