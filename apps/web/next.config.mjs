import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // Container image (see Dockerfile): only the files that run.
  ...(process.env.MAFED_CONTAINER_BUILD ? { output: 'standalone' } : {}),
  // No image converter anywhere: that part of this Next.js version has known security holes, so it is off here and
  // closed in deploy/Caddyfile. Pages choose ready-made small copies instead (scripts/optimize-images.mjs).
  images: {
    loader: 'custom',
    loaderFile: './src/lib/image-loader.ts',
    deviceSizes: [384, 640, 828, 1080],
    imageSizes: [64, 96, 192, 336],
  },
  transpilePackages: ['@mafed/shared'],
  experimental: {
    ...(process.env.MAFED_CONTAINER_BUILD ? { outputFileTracingRoot: path.resolve(__dirname, '../..') } : {}),
    optimizePackageImports: ['lucide-react', '@mafed/shared'],
  },
  async headers() {
    const noStoreHeaders = [
      { key: 'Cache-Control', value: 'private, no-store, no-cache, must-revalidate, max-age=0' },
      { key: 'Pragma', value: 'no-cache' },
    ];
    const protectedPrefixes = [
      '/admin/:path*',
      '/director/:path*',
      '/registrar/:path*',
      '/admissions/:path*',
      '/hr/:path*',
      '/finance/:path*',
      '/teacher/:path*',
      '/student/:path*',
      '/parent/:path*',
      '/it-support/:path*',
      '/board/:path*',
      '/applicant/:path*',
      '/dashboard',
      '/profile',
      '/roles',
      '/sessions',
      '/audit',
    ];
    return [
      // The file name changes with the picture, so browsers may keep it.
      { source: '/images/opt/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      ...protectedPrefixes.map((source) => ({ source, headers: noStoreHeaders })),
    ];
  },
  async rewrites() {
    const rawTarget =
      process.env.NEXT_PUBLIC_API_URL ||
      process.env.API_BASE_URL ||
      `http://127.0.0.1:${process.env.API_PORT || 4000}/api/v1`;
    const trimmed = rawTarget.replace(/\/+$/, '');
    const cleanBase = trimmed.endsWith('/api/v1') ? trimmed : `${trimmed}/api/v1`;
    return {
      beforeFiles: [],
      afterFiles: [],
      fallback: [
        {
          source: '/api/v1/:path*',
          destination: `${cleanBase}/:path*`,
        },
      ],
    };
  },
  webpack: (config, { dev }) => {
    if (dev) {
      // Keep compiled modules in memory: with no cache every page opened in `next dev` was compiled from
      // scratch. Nothing is written to disk, so there is no stale cache to clear after a branch change.
      config.cache = { type: 'memory' };
    }
    config.resolve.alias['@'] = path.resolve(__dirname, 'src');
    config.resolve.extensionAlias = {
      '.js': ['.ts', '.tsx', '.js'],
      '.jsx': ['.tsx', '.jsx'],
    };
    return config;
  },
};

export default nextConfig;
