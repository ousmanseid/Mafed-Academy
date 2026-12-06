import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@mafed/shared'],
  experimental: {
    optimizePackageImports: ['lucide-react', '@mafed/shared'],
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
      config.cache = false;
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
