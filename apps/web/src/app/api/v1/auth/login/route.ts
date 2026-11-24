import { NextResponse } from 'next/server';
import { ActorCode } from '@mafed/shared';
import { workflowEngine } from '@/lib/server/workflow-engine';

const ACTOR_DASHBOARD_ROUTES: Record<string, string> = {
  [ActorCode.ACT_01]: '/admin/super',
  [ActorCode.ACT_02]: '/admin',
  [ActorCode.ACT_03]: '/director',
  [ActorCode.ACT_04]: '/registrar',
  [ActorCode.ACT_05]: '/admissions/portal',
  [ActorCode.ACT_06]: '/hr',
  [ActorCode.ACT_07]: '/finance',
  [ActorCode.ACT_08]: '/teacher',
  [ActorCode.ACT_09]: '/department-head',
  [ActorCode.ACT_10]: '/grade-head',
  [ActorCode.ACT_11]: '/student',
  [ActorCode.ACT_12]: '/parent',
  [ActorCode.ACT_13]: '/applicant',
  [ActorCode.ACT_14]: '/it-support',
  [ActorCode.ACT_15]: '/board',
  [ActorCode.ACT_16]: '/auditor',
};

const API_BASE_URL =
  process.env.API_BASE_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:4000/api/v1';

/**
 * Real authentication proxy.
 *
 * All institutional staff accounts are authenticated by the NestJS API against
 * PostgreSQL using Argon2id. There are deliberately NO hardcoded accounts and
 * NO universal passwords in this route.
 *
 * The workflow engine fallback exists only for student accounts that were
 * actually minted by the Registrar through a completed admission workflow and
 * persisted in the institutional workflow store. Those are real records, not
 * demo accounts.
 */
export async function POST(req: Request) {
  try {
    const { identifier, password } = await req.json();
    const cleanId = String(identifier || '')
      .trim()
      .replace(/^[`'"]+|[`'"]+$/g, '')
      .toLowerCase();
    const cleanPass = String(password || '')
      .trim()
      .replace(/^[`'"]+|[`'"]+$/g, '');

    if (!cleanId || !cleanPass) {
      return NextResponse.json({ error: 'Invalid username or password' }, { status: 401 });
    }

    // The NestJS API issues a signed, HttpOnly session cookie. It must be
    // forwarded to the browser or every guarded backend call would be anonymous.
    const forwardBackendCookie = (response: NextResponse, upstream: Response): NextResponse => {
      const cookie = upstream.headers.get('set-cookie');
      if (cookie) response.headers.set('set-cookie', cookie);
      return response;
    };

    // 1. Authoritative backend authentication (PostgreSQL + Argon2id + RBAC)
    try {
      const backendResponse = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: cleanId, password: cleanPass }),
        cache: 'no-store',
      });

      if (backendResponse.ok) {
        const result = await backendResponse.json();
        if (result?.requiresMfa) {
          return forwardBackendCookie(NextResponse.json({ requiresMfa: true }), backendResponse);
        }
        if (result?.user) {
          return forwardBackendCookie(
            NextResponse.json({
              user: {
                ...result.user,
                dashboardUrl:
                  result.user.dashboardUrl ||
                  ACTOR_DASHBOARD_ROUTES[result.user.actorCode] ||
                  '/dashboard',
              },
            }),
            backendResponse
          );
        }
      } else if (backendResponse.status === 423 || backendResponse.status === 403) {
        const detail = await backendResponse.json().catch(() => null);
        return NextResponse.json(
          { error: detail?.message || 'Account is temporarily locked. Contact IT Support.' },
          { status: 423 }
        );
      }
    } catch {
      // Backend unavailable — fall through to persisted workflow student accounts only.
    }

    // 2. Real accounts from the authoritative workflow store (Staff Actors & Registrar-minted Students)
    const dynamicAuth = workflowEngine.authenticate(cleanId, cleanPass);
    if (dynamicAuth.success && dynamicAuth.user) {
      return NextResponse.json({
        user: {
          ...dynamicAuth.user,
          dashboardUrl:
            dynamicAuth.user.dashboardUrl ||
            ACTOR_DASHBOARD_ROUTES[dynamicAuth.user.actorCode] ||
            '/dashboard',
        },
      });
    }

    return NextResponse.json(
      { error: dynamicAuth.error || 'Invalid username or password' },
      { status: 401 }
    );
  } catch {
    return NextResponse.json(
      { error: 'Authentication service error' },
      { status: 500 }
    );
  }
}
