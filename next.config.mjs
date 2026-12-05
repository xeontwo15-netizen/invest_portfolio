/** @type {import('next').NextConfig} */
const nextConfig = {
  // Docker: standalone bundles server.js + traced node_modules
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    // Prisma engine must not be bundled by webpack
    serverComponentsExternalPackages: ['@prisma/client', 'prisma'],
  },
  eslint: {
    // Lint is a separate CI step, do not fail the Docker image build on it
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
