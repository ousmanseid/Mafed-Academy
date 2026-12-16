import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

type Ctx = { params: { id: string; slotId: string } };
const path = (p: Ctx['params']) => `/gradehead/timetables/${encodeURIComponent(p.id)}/slots/${encodeURIComponent(p.slotId)}`;

export async function PATCH(request: Request, { params }: Ctx) {
  return proxyApiResponse(
    path(params),
    { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: await request.text() },
    request,
  );
}

export async function DELETE(request: Request, { params }: Ctx) {
  return proxyApiResponse(path(params), { method: 'DELETE' }, request);
}
