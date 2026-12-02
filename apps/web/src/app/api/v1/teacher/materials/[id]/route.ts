import { NextResponse } from 'next/server';
import { proxyApiResponse } from '@/lib/server/api-proxy';

export const dynamic = 'force-dynamic';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const contentType = request.headers.get('content-type') || '';

  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData();
    const file = formData.get('file');
    const payload: Record<string, unknown> = {};
    if (formData.has('title')) payload.title = String(formData.get('title'));
    if (formData.has('description')) payload.description = String(formData.get('description'));
    if (formData.has('teacherAssignmentId')) {
      payload.teacherAssignmentId = String(formData.get('teacherAssignmentId'));
    }
    if (file instanceof File && file.size > 0) {
      const bytes = Buffer.from(await file.arrayBuffer());
      payload.originalFilename = file.name;
      payload.mimeType = file.type || 'application/pdf';
      payload.contentBase64 = bytes.toString('base64');
    }

    return proxyApiResponse(
      `/teacher/materials/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      },
      request,
    );
  }

  return proxyApiResponse(
    `/teacher/materials/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: await request.text(),
    },
    request,
  );
}
