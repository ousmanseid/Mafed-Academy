import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

/** One mark submission's student lines, loaded when the Head of Grade expands it. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyApiResponse(`/gradehead/academics/submissions/${encodeURIComponent(id)}/lines`, {}, request);
}
