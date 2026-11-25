import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: { enrollmentId: string } }) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(
    `/examinations/results/student/${encodeURIComponent(context.params.enrollmentId)}${q ? `?${q}` : ''}`,
    {},
    request,
  );
}
