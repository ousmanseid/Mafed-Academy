import { proxyApiResponse } from '@/lib/server/api-proxy';
import { applicantEmailHeader } from '@/lib/server/applicant-email-header';

export const dynamic = 'force-dynamic';

/** Applicant asks for the guardian invitation again; ownership is proven with the application email (x-applicant-email). */
export async function POST(request: Request, { params }: { params: { id: string } }) {
  return proxyApiResponse(
    `/admissions/applications/${encodeURIComponent(params.id)}/guardian-invitation`,
    { method: 'POST', headers: { 'content-type': 'application/json', ...applicantEmailHeader(request) }, body: '{}' },
    request,
  );
}
