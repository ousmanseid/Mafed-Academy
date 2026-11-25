import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: { enrollmentId: string; examinationId: string } },
) {
  return proxyApiResponse(
    `/examinations/report-card/${encodeURIComponent(context.params.enrollmentId)}/${encodeURIComponent(context.params.examinationId)}`,
    {},
    request,
  );
}
