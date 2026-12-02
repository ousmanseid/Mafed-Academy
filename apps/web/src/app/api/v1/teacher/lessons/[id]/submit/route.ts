import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: { id: string } },
) {
  return proxyApiResponse(
    `/teacher/lessons/${params.id}/submit`,
    { method: 'POST' },
    request,
  );
}
