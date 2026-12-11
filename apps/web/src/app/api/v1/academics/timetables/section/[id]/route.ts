/**
 * ZERO-MOCK: a section's slots from the latest published timetable, proxied from the NestJS
 * academics service (GET /academics/timetables/section/:id, authenticated session required).
 */
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, context: { params: { id: string } }) {
  return proxyApiResponse(
    `/academics/timetables/section/${encodeURIComponent(context.params.id)}`,
    {},
    request,
  );
}
