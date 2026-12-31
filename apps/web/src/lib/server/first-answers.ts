import { cookies, headers } from 'next/headers';
import { FIRST_PATH_HEADER } from '../first-path-header';
import { getBackendApiBaseUrl } from './api-proxy';
import { forwardedClientIp } from './client-ip';

/**
 * What a role's home page shows first, read by this server before it sends the page. A phone then gets the filled-in
 * page at once, instead of an empty one whose code must arrive, ask who is signed in and then ask for the figures.
 *
 * The API authorises every read by the visitor's own session cookie, exactly as when the browser asks. Nothing is
 * stored here. Whatever is refused, fails or takes too long is left out, and the browser asks for it as before.
 */
export interface FirstAnswers {
  /** The answer of /auth/me. */
  session: unknown;
  /** Answers by the address the page itself uses. */
  answers: Record<string, unknown>;
  /** When this server drew the page. */
  at: number;
  /** A phone: the menu starts closed and is not drawn. */
  phone: boolean;
}

const SESSION_COOKIE = 'mafed_session';
const SESSION_WAIT_MS = 1500;
const ANSWER_WAIT_MS = 900;

const same = (...paths: string[]): Array<[string, string]> => paths.map((p) => [`/api/v1${p}`, p]);

/** [address used by the page, API path] of each home page. */
const HOME_READS: Record<string, Array<[string, string]>> = {
  '/admin/super': same('/superadmin/telemetry', '/superadmin/lockouts'),
  '/admin': [],
  '/director': same('/director/overview', '/finance/billing/summary', '/finance/billing/report'),
  '/registrar': [
    ...same('/registrar/enrollments?view=desk', '/academics/departments', '/student-services/documents?page=1&pageSize=1'),
    ['/api/v1/registrar/results/packages', '/examinations/results/packages'],
  ],
  '/finance': same('/finance/billing/summary', '/finance/billing/report'),
  '/hr': [],
  '/teacher': [['/api/v1/teacher/overview', '/teacher/dashboard-metrics']],
  '/teacher/department': [],
  '/teacher/grade': [],
  '/student': [...same('/students/me', '/students/me/year-results?all=1', '/students/me/timetable', '/students/me/assignments'), ['/api/v1/students/me/stream-choice', '/progression/student/me/stream']],
  '/parent': same('/parents/portal'),
  '/it-support': [],
  '/board': [],
  '/admissions/portal': [],
};

async function read(path: string, init: Record<string, string>, waitMs: number): Promise<any> {
  try {
    const res = await fetch(`${getBackendApiBaseUrl()}${path}`, { headers: init, cache: 'no-store', signal: AbortSignal.timeout(waitMs) });
    return res.ok ? await res.json() : undefined;
  } catch {
    return undefined;
  }
}

export async function readFirstAnswers(): Promise<FirstAnswers | null> {
  const incoming = headers();
  const home = HOME_READS[incoming.get(FIRST_PATH_HEADER) ?? ''];
  // Only for a page opened by itself: moving inside the console keeps the frame that is already on screen.
  if (!home || !incoming.get('accept')?.includes('text/html') || !cookies().has(SESSION_COOKIE)) return null;

  const init: Record<string, string> = {
    cookie: incoming.get('cookie') ?? '',
    'x-forwarded-for': forwardedClientIp(incoming.get('x-forwarded-for')) ?? 'unknown',
  };
  const agent = incoming.get('user-agent');
  if (agent) init['user-agent'] = agent;

  const [session, ...found] = await Promise.all([
    read('/auth/me', init, SESSION_WAIT_MS),
    ...home.map(([, path]) => read(path, init, ANSWER_WAIT_MS)),
  ]);
  // Not signed in, or a password must be changed first: the page decides that itself, as always.
  if (!session?.user?.actorCode || session.user.mustChangePassword) return null;
  const answers: Record<string, unknown> = {};
  home.forEach(([url], i) => {
    if (found[i] !== undefined) answers[url] = found[i];
  });
  return { session, answers, at: Date.now(), phone: /Mobi/i.test(agent ?? '') };
}
