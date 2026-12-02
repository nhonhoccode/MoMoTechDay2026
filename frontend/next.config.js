/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: false },
  experimental: { cpus: 2 },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${(process.env.INTERNAL_API_BASE_URL || 'http://backend:8000/api/v1').replace(/\/api\/v1\/?$/, '')}/api/:path*` }];
  },
};
module.exports = nextConfig;
