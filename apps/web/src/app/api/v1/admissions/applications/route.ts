import { proxyApiResponse } from '@/lib/server/api-proxy';
import { applicantEmailHeader } from '@/lib/server/applicant-email-header';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.toString();
  return proxyApiResponse(`/admissions/applications${q ? `?${q}` : ''}`, { headers: applicantEmailHeader(request) }, request);
}

export async function POST(request: Request) {
  return proxyApiResponse(
    '/admissions/applications',
    {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}

export async function PATCH(request: Request) {
  return proxyApiResponse(
    '/admissions/applications',
    {
      method: 'PATCH',
      headers: { 'content-type': request.headers.get('content-type') || 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
