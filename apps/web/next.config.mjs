import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@mafed/shared'],
  async rewrites() {
    if (process.env.NEXT_PUBLIC_API_URL) {
      const trimmed = process.env.NEXT_PUBLIC_API_URL.replace(/\/+$/, '');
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
    }
    return {
      beforeFiles: [],
      afterFiles: [],
      fallback: [],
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
