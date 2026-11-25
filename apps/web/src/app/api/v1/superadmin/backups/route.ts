import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return proxyApiResponse('/superadmin/backups', {}, request);
}

export async function POST(request: Request) {
  return proxyApiResponse('/superadmin/backups', { method: 'POST' }, request);
}
