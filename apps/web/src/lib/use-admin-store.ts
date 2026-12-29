'use client';

// ZERO-MOCK: every record shown on the administrator console is hydrated from the API and every
// create action is a real server call. Nothing is added, approved or archived in the browser.

import { useState, useEffect, useCallback, useRef } from 'react';
import { fetchAuthMe } from './auth-me';
import { expireClientCache } from './client-cache';
import { cachedSectionJson, useOptionalPathname } from './route-scope';
import { announceDataLoad, onDataRetry } from './section-loader';
import { createSharedRoleStore } from './shared-role-store';
import { extractApiError } from './api-error';
import {
  AdminProfile,
  MasterCourseItem,
  AcademicCalendarTerm,
  CampusFacilityItem,
  AnnouncementItem,
  AdminMetrics,
  SectionRosterItem,
} from './admin-data';

const EMPTY_ADMIN_PROFILE: AdminProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  department: '',
  academicYear: '',
  authorityStatement: '',
};

const EMPTY_ADMIN_METRICS: AdminMetrics = {
  totalFacilities: 0,
  totalSections: 0,
  currentTermWeek: null,
  publishedNoticesCount: 0,
  activeCoursesCount: 0,
};

/** Audience scopes accepted by POST /communications/announcements without an extra filter. */
export type AnnouncementAudience = 'Public' | 'AllAuthenticated';

export interface AdminActionResult {
  ok: boolean;
  error?: string;
  id?: string;
}

export interface DepartmentOption {
  id: string;
  name: string;
}

interface AdminStoreState {
  profile: AdminProfile;
  courses: MasterCourseItem[];
  departments: DepartmentOption[];
  terms: AcademicCalendarTerm[];
  facilities: CampusFacilityItem[];
  sections: SectionRosterItem[];
  announcements: AnnouncementItem[];
  metrics: AdminMetrics;
}

function asList(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  return [];
}

function day(value: unknown): string {
  return value ? String(value).slice(0, 10) : '';
}

function termStatus(startDate: string, endDate: string, today: string): AcademicCalendarTerm['status'] {
  if (startDate && today < startDate) return 'UPCOMING';
  if (endDate && today > endDate) return 'CONCLUDED';
  return 'CURRENT';
}

function currentTermWeek(terms: AcademicCalendarTerm[], now: Date): number | null {
  const current = terms.find((t) => t.status === 'CURRENT' && t.startDate);
  if (!current) return null;
  const start = new Date(`${current.startDate}T00:00:00`);
  const diffDays = Math.floor((now.getTime() - start.getTime()) / 86_400_000);
  return diffDays >= 0 ? Math.floor(diffDays / 7) + 1 : null;
}

async function postJson(url: string, body: unknown, fallback: string): Promise<AdminActionResult> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(body),
    });
    if (!res.ok) return { ok: false, error: await extractApiError(res, `${fallback} (HTTP ${res.status}).`) };
    const data = await res.json().catch(() => null);
    const id = data?.id ?? data?.data?.id;
    return { ok: true, id: id ? String(id) : undefined };
  } catch {
    return { ok: false, error: 'Unable to reach the server. Check your connection and retry.' };
  }
}

function getAdminSlices(pathname: string | null): string[] {
  if (!pathname) return ['overview', 'facilities', 'announcements', 'calendar', 'courses', 'profile'];
  if (pathname.startsWith('/admin/facilities')) return ['facilities'];
  if (pathname.startsWith('/admin/announcements')) return ['announcements'];
  if (pathname.startsWith('/admin/calendar')) return ['calendar'];
  if (pathname.startsWith('/admin/master-data')) return ['courses', 'departments'];
  if (pathname.startsWith('/admin/sections')) return ['sections', 'facilities'];
  if (pathname.startsWith('/admin/timetables')) return ['sections', 'calendar'];
  if (pathname.startsWith('/admin/profile')) return ['profile'];
  if (pathname.startsWith('/admin/assets')) return [];
  return ['overview', 'facilities', 'announcements', 'calendar'];
}

function useAdminStoreState(enabled = true) {
  const pathname = useOptionalPathname();
  const [state, setState] = useState<AdminStoreState>({
    profile: EMPTY_ADMIN_PROFILE,
    courses: [],
    departments: [],
    terms: [],
    facilities: [],
    sections: [],
    announcements: [],
    metrics: EMPTY_ADMIN_METRICS,
  });

  // Pages whose first load has finished. Tracked per page, so a page that is still loading never says it is empty.
  const [settledPages, setSettledPages] = useState<ReadonlySet<string>>(new Set());
  const isLoaded = settledPages.has(pathname ?? '');
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadedSlicesRef = useRef<Set<string>>(new Set());

  const refresh = useCallback(
    async (force = false, _quiet = false, prefetchPath: string | null = null) => {
      if (!enabled) return;
      if (force) {
        loadedSlicesRef.current.clear();
        expireClientCache('/api/v1/admin/');
        expireClientCache('/api/v1/reports/executive-overview');
        expireClientCache('/api/v1/academics/');
      }
      const needed = getAdminSlices(prefetchPath ?? pathname).filter(
        (slice) => force || !loadedSlicesRef.current.has(slice),
      );
      if (needed.length === 0) {
        if (!prefetchPath) setSettledPages((prev) => (prev.has(pathname ?? '') ? prev : new Set(prev).add(pathname ?? '')));
        return;
      }

      const failures: string[] = [];
      const fail = (error: string | undefined, fallback: string): void => {
        failures.push(error || fallback);
      };
      const jobs: Array<Promise<void>> = [];
      for (const slice of needed) {
        if (slice === 'overview') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/reports/executive-overview', { force }).then(({ ok, data, error }) => {
              if (!ok || !data) return fail(error, 'Institutional overview could not be loaded.');
              loadedSlicesRef.current.add('overview');
              const m = data.metrics || data;
              const sections = Array.isArray(m?.sections) ? m.sections : null;
              const subjects = Array.isArray(m?.subjects) ? m.subjects : null;
              setState((prev) => ({
                ...prev,
                metrics: {
                  ...prev.metrics,
                  totalSections: sections ? sections.length : prev.metrics.totalSections,
                  activeCoursesCount: subjects ? subjects.length : prev.metrics.activeCoursesCount,
                },
              }));
            }),
          );
        } else if (slice === 'facilities') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/admin/facilities', { force }).then(({ ok, data, error }) => {
              if (!ok || !data) return fail(error, 'Facilities could not be loaded.');
              loadedSlicesRef.current.add('facilities');
              const classrooms = Array.isArray(data.classrooms) ? data.classrooms : [];
              const mapped: CampusFacilityItem[] = classrooms.map((c: any) => ({
                id: String(c.id),
                roomCode: String(c.roomCode ?? ''),
                building: String(c.building ?? ''),
                roomType: String(c.roomType ?? ''),
                capacity: Number(c.capacity ?? 0),
              }));
              setState((prev) => ({
                ...prev,
                facilities: mapped,
                metrics: { ...prev.metrics, totalFacilities: mapped.length },
              }));
            }),
          );
        } else if (slice === 'announcements') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/admin/announcements', { force }).then(({ ok, data, error }) => {
              if (!ok || !data) return fail(error, 'Announcements could not be loaded.');
              loadedSlicesRef.current.add('announcements');
              const mapped: AnnouncementItem[] = asList(data).map((a: any) => ({
                id: String(a.id),
                title: String(a.title ?? ''),
                content: String(a.content ?? a.bodySanitized ?? ''),
                audienceScope: String(a.audienceScope ?? ''),
                status: String(a.status ?? ''),
                publishedAt: day(a.publishedAt),
              }));
              setState((prev) => ({
                ...prev,
                announcements: mapped,
                metrics: { ...prev.metrics, publishedNoticesCount: mapped.length },
              }));
            }),
          );
        } else if (slice === 'calendar') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/admin/calendar', { force, ttlMs: 60_000 }).then(({ ok, data, error }) => {
              if (!ok || !data) return fail(error, 'The current academic year could not be loaded.');
              loadedSlicesRef.current.add('calendar');
              const year = data?.data && !Array.isArray(data.data) ? data.data : data;
              const yearName = String(year?.name || year?.code || '');
              const today = new Date().toISOString().slice(0, 10);
              const terms: AcademicCalendarTerm[] = (Array.isArray(year?.terms) ? year.terms : []).map((t: any) => {
                const startDate = day(t.startDate);
                const endDate = day(t.endDate);
                return {
                  id: String(t.id),
                  name: String(t.name ?? ''),
                  sequenceNo: Number(t.sequenceNo ?? 0),
                  startDate,
                  endDate,
                  academicYear: yearName,
                  status: termStatus(startDate, endDate, today),
                };
              });
              setState((prev) => ({
                ...prev,
                terms,
                profile: { ...prev.profile, academicYear: yearName },
                metrics: { ...prev.metrics, currentTermWeek: currentTermWeek(terms, new Date()) },
              }));
            }),
          );
        } else if (slice === 'courses') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/academics/subjects?includeInactive=true', { force, ttlMs: 60_000 }).then(
              ({ ok, data, error }) => {
                if (!ok || !data) return fail(error, 'The course catalog could not be loaded.');
                loadedSlicesRef.current.add('courses');
                const mapped: MasterCourseItem[] = asList(data).map((s: any) => ({
                  id: String(s.id),
                  courseCode: String(s.code ?? ''),
                  title: String(s.name ?? ''),
                  department: String(s.department?.name ?? ''),
                  description: String(s.description ?? ''),
                  status: s.isActive === false ? 'INACTIVE' : 'ACTIVE',
                }));
                setState((prev) => ({
                  ...prev,
                  courses: mapped,
                  metrics: {
                    ...prev.metrics,
                    activeCoursesCount: mapped.filter((c) => c.status === 'ACTIVE').length,
                  },
                }));
              },
            ),
          );
        } else if (slice === 'departments') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/academics/departments', { force, ttlMs: 60_000 }).then(
              ({ ok, data, error }) => {
                if (!ok || !data) return fail(error, 'Departments could not be loaded.');
                loadedSlicesRef.current.add('departments');
                setState((prev) => ({
                  ...prev,
                  departments: asList(data).map((d: any) => ({ id: String(d.id), name: String(d.name ?? d.code ?? '') })),
                }));
              },
            ),
          );
        } else if (slice === 'sections') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/academics/sections', { force, ttlMs: 60_000 }).then(({ ok, data, error }) => {
              if (!ok || !data) return fail(error, 'Sections could not be loaded.');
              loadedSlicesRef.current.add('sections');
              const mapped: SectionRosterItem[] = asList(data).map((s: any) => ({
                id: String(s.id),
                name: String(s.name ?? ''),
                gradeName: String(s.grade?.name ?? ''),
                gradeNumber: typeof s.grade?.gradeNumber === 'number' ? s.grade.gradeNumber : null,
                streamName: String(s.stream?.name ?? ''),
                academicYear: String(s.academicYear?.name ?? s.academicYear?.code ?? ''),
                capacity: Number(s.capacity ?? 0),
                occupied: Number(s.occupied ?? 0),
                classroomId: s.classroomId ? String(s.classroomId) : null,
              }));
              setState((prev) => ({
                ...prev,
                sections: mapped,
                metrics: { ...prev.metrics, totalSections: mapped.length },
              }));
            }),
          );
        } else if (slice === 'profile') {
          jobs.push(
            fetchAuthMe().then((me) => {
              if (!me.ok || !me.data?.user) return fail(undefined, 'Your profile could not be loaded.');
              loadedSlicesRef.current.add('profile');
              const u = me.data.user;
              setState((prev) => ({
                ...prev,
                profile: {
                  ...prev.profile,
                  id: u.id || '',
                  fullName: u.name || u.username || '',
                  staffId: u.username || '',
                  roleTitle: u.roleTitle || '',
                  email: u.email || '',
                  phone: u.phone || '',
                  officeLocation: u.officeLocation || '',
                  department: u.department || '',
                  authorityStatement: '',
                },
              }));
            }),
          );
        }
      }

      try {
        await Promise.all(jobs);
      } finally {
        if (!prefetchPath) setLoadError(failures.length ? failures.join(' ') : null);
        // This page shows no message of its own, so a zero there could be taken for a real figure.
        if (!prefetchPath) {
          const quiet = pathname === '/admin';
          announceDataLoad({ source: 'admin', failedSections: quiet ? failures.map((f) => f.replace(/\.$/, '')) : [] });
        }
        if (!prefetchPath) setSettledPages((prev) => (prev.has(pathname ?? '') ? prev : new Set(prev).add(pathname ?? '')));
      }
    },
    [enabled, pathname],
  );

  useEffect(() => {
    if (!enabled) return;
    void refresh(false);
    return onDataRetry('admin', () => void refresh(true));
  }, [refresh, enabled]);

  /**
   * MOD-13: Submit an announcement draft (POST /communications/announcements). Administrators
   * create drafts; publishing is reserved to the Director / Super Admin, so the draft does not
   * appear in the published feed until it is approved there.
   */
  const createAnnouncementDraft = useCallback(
    async (input: { title: string; body: string; audienceScope: AnnouncementAudience; pinned?: boolean }) => {
      const result = await postJson(
        '/api/v1/admin/announcements',
        {
          title: input.title.trim(),
          body: input.body.trim(),
          audienceScope: input.audienceScope,
          ...(input.pinned ? { audienceFilterJson: { pinned: true } } : {}),
        },
        'Announcement draft could not be saved',
      );
      if (result.ok) void refresh(true, true); // confirmed by the server: reload in the background
      return result;
    },
    [refresh],
  );

  /** MOD-10: Register a classroom / venue (POST /admin/facilities). */
  const registerFacility = useCallback(
    async (input: { roomCode: string; building: string; capacity: number; roomType: string }) => {
      const result = await postJson(
        '/api/v1/admin/facilities',
        {
          roomCode: input.roomCode.trim(),
          building: input.building.trim(),
          capacity: input.capacity,
          roomType: input.roomType,
        },
        'Room could not be registered',
      );
      if (result.ok) void refresh(true, true); // confirmed by the server: reload in the background
      return result;
    },
    [refresh],
  );

  /** MOD-02: Add a subject to the catalog (POST /academics/subjects). */
  const addCourse = useCallback(
    async (input: { code: string; name: string; departmentId: string; description?: string }) => {
      const result = await postJson(
        '/api/v1/academics/subjects',
        {
          code: input.code.trim(),
          name: input.name.trim(),
          departmentId: input.departmentId,
          ...(input.description?.trim() ? { description: input.description.trim() } : {}),
        },
        'Course could not be created',
      );
      if (result.ok) void refresh(true, true); // confirmed by the server: reload in the background
      return result;
    },
    [refresh],
  );

  return {
    isLoaded,
    loadError,
    refresh,
    profile: state.profile,
    courses: state.courses,
    departments: state.departments,
    terms: state.terms,
    facilities: state.facilities,
    sections: state.sections,
    announcements: state.announcements,
    metrics: state.metrics,
    createAnnouncementDraft,
    registerFacility,
    addCourse,
  };
}

const sharedAdminStore = createSharedRoleStore(useAdminStoreState, (store) => void (store as any).refresh?.(true, true), {
  domains: ['admin', 'hr', 'academics', 'notifications'],
  refresh: (store) => void (store as any).refresh?.(true, true),
}, '/admin');

export const AdminStoreProvider = sharedAdminStore.Provider;
export const useAdminStore = sharedAdminStore.useStore;
