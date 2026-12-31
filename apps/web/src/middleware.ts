import { NextResponse, type NextRequest } from 'next/server';
import { FIRST_PATH_HEADER } from '@/lib/first-path-header';

/**
 * Tells the server which home page is being opened, so it can send that page already filled in (see
 * lib/server/first-answers.ts). It decides nothing about access. A value sent by the visitor is always replaced.
 */
export function middleware(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set(FIRST_PATH_HEADER, request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ['/admin/super', '/admin', '/director', '/registrar', '/finance', '/hr', '/teacher', '/teacher/department', '/teacher/grade', '/student', '/parent', '/it-support', '/board', '/admissions/portal'],
};
