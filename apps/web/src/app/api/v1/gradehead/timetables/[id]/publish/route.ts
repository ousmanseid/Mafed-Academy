import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(
    `/gradehead/timetables/${encodeURIComponent(params.id)}/publish`,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' },
    request,
  );
}
