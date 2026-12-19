import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(`/student-services/documents/${encodeURIComponent(params.id)}/file`, {}, request);
}
