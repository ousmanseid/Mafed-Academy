import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

const ALLOWED_ACTIONS = new Set([
  'shortlist',
  'interviews',
  'submit-director',
  'director-decision',
]);

export async function POST(
  request: Request,
  { params }: { params: { id: string; action: string } },
) {
  if (!ALLOWED_ACTIONS.has(params.action)) {
    return NextResponse.json({ error: 'Unsupported application action.' }, { status: 400 });
  }
  return proxyApiResponse(
    `/hr/applications/${params.id}/${params.action}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
