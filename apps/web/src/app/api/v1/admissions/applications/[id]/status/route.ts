import { proxyApiResponse } from '@/lib/server/api-proxy';
import { applicantEmailHeader } from '@/lib/server/applicant-email-header';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  context: { params: { id: string } },
) {
  return proxyApiResponse(
    `/admissions/applications/${encodeURIComponent(context.params.id)}/status`,
    { headers: applicantEmailHeader(request) },
    request,
  );
}

export async function PATCH(
  request: Request,
  context: { params: { id: string } },
) {
  return proxyApiResponse(
    `/admissions/applications/${encodeURIComponent(context.params.id)}/status`,
    {
      method: 'PATCH',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
