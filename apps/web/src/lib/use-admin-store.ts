'use client';

// ZERO-MOCK: localStorage caches start empty; live data is hydrated from the API.

import { useState, useEffect, useCallback, useRef } from 'react';
import { fetchAuthMe } from './auth-me';
import { invalidateClientCache } from './client-cache';
import { cachedSectionJson, useOptionalPathname } from './route-scope';
import { createSharedRoleStore } from './shared-role-store';
import {
  AdminProfile,
  MasterCourseItem,
  AcademicCalendarTerm,
  CampusFacilityItem,
  FacilityBookingItem,
  AnnouncementItem,
  AssetIssuanceItem,
  AdminMetrics,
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
  operationalFacilities: 0,
  totalSections: 0,
  currentTermWeek: 0,
  publishedNoticesCount: 0,
  pendingFacilityBookings: 0,
  activeCoursesCount: 0,
  timetableParityPct: 0,
};

interface AdminStoreState {
  profile: AdminProfile;
  courses: MasterCourseItem[];
  terms: AcademicCalendarTerm[];
  facilities: CampusFacilityItem[];
  bookings: FacilityBookingItem[];
  announcements: AnnouncementItem[];
  assets: AssetIssuanceItem[];
  metrics: AdminMetrics;
}

function getAdminSlices(pathname: string | null): string[] {
  if (!pathname) return ['overview', 'facilities', 'announcements', 'calendar', 'courses', 'profile'];
  if (pathname.startsWith('/admin/facilities')) return ['facilities'];
  if (pathname.startsWith('/admin/announcements')) return ['announcements', 'profile'];
  if (pathname.startsWith('/admin/calendar')) return ['calendar', 'overview'];
  if (pathname.startsWith('/admin/master-data')) return ['courses'];
  if (pathname.startsWith('/admin/sections')) return ['overview'];
  if (pathname.startsWith('/admin/profile')) return ['profile'];
  return ['overview', 'facilities', 'announcements'];
}

function useAdminStoreState(enabled = true) {
  const pathname = useOptionalPathname();
  const [state, setState] = useState<AdminStoreState>({
    profile: EMPTY_ADMIN_PROFILE,
    courses: [],
    terms: [],
    facilities: [],
    bookings: [],
    announcements: [],
    assets: [],
    metrics: EMPTY_ADMIN_METRICS,
  });

  const [isLoaded, setIsLoaded] = useState(false);
  const loadedSlicesRef = useRef<Set<string>>(new Set());

  const refresh = useCallback(
    async (force = false) => {
      if (!enabled) return;
      if (force) {
        loadedSlicesRef.current.clear();
        invalidateClientCache('/api/v1/admin/');
        invalidateClientCache('/api/v1/reports/executive-overview');
        invalidateClientCache('/api/v1/academics/');
      }
      const needed = getAdminSlices(pathname).filter(
        (slice) => force || !loadedSlicesRef.current.has(slice),
      );
      if (needed.length === 0) {
        setIsLoaded(true);
        return;
      }

      const jobs: Array<Promise<void>> = [];
      for (const slice of needed) {
        if (slice === 'overview') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/reports/executive-overview', { force }).then(
              ({ ok, data }) => {
                if (!ok || !data) return;
                loadedSlicesRef.current.add('overview');
                const m = data.metrics || data;
                setState((prev) => ({
                  ...prev,
                  metrics: {
                    ...prev.metrics,
                    totalSections: Number(m?.sections?.totalCount ?? m?.totalSections ?? prev.metrics.totalSections),
                    activeCoursesCount: Number(m?.subjects?.totalCount ?? prev.metrics.activeCoursesCount),
                    timetableParityPct: Number(m?.attendance?.averageAttendanceRatePercent ?? 100),
                  },
                }));
              },
            ),
          );
        } else if (slice === 'facilities') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/admin/facilities', { force }).then(({ ok, data }) => {
              if (!ok || !data) return;
              loadedSlicesRef.current.add('facilities');
              const classrooms = Array.isArray(data.classrooms) ? data.classrooms : [];
              const mapped: CampusFacilityItem[] = classrooms.map((c: any) => ({
                id: c.id,
                facilityCode: c.roomCode || c.id,
                name: `${c.roomCode || 'Room'} — ${c.building || 'Campus'}`,
                building: c.building || 'Main Campus',
                category: c.roomType || 'Standard',
                capacity: Number(c.capacity ?? 40),
                status: 'OPERATIONAL',
              }));
              setState((prev) => ({
                ...prev,
                facilities: mapped,
                metrics: {
                  ...prev.metrics,
                  totalFacilities: mapped.length,
                  operationalFacilities: mapped.length,
                },
              }));
            }),
          );
        } else if (slice === 'announcements') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/admin/announcements', { force }).then(({ ok, data }) => {
              if (!ok || !data) return;
              loadedSlicesRef.current.add('announcements');
              const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
              const mapped: AnnouncementItem[] = list.map((a: any) => ({
                id: a.id,
                announcementCode: String(a.id).slice(0, 8).toUpperCase(),
                title: a.title || '',
                content: a.content || a.bodySanitized || '',
                audience: a.audienceScope || 'ALL',
                priority: 'ROUTINE',
                publishedBy: a.authorName || 'Institutional Administration',
                publishedAt: a.publishedAt ? String(a.publishedAt).slice(0, 10) : 'Live',
                pinned: Boolean(a.pinned),
                status: a.status === 'Withdrawn' ? 'ARCHIVED' : 'PUBLISHED',
              }));
              setState((prev) => ({
                ...prev,
                announcements: mapped,
                metrics: {
                  ...prev.metrics,
                  publishedNoticesCount: mapped.filter((x) => x.status === 'PUBLISHED').length,
                },
              }));
            }),
          );
        } else if (slice === 'calendar') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/academics/years', { force, ttlMs: 60_000 }).then(
              ({ ok, data }) => {
                if (!ok || !data) return;
                loadedSlicesRef.current.add('calendar');
                const years = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
                const activeYear = years.find((y: any) => y.isCurrent) || years[0];
                const rawTerms = Array.isArray(activeYear?.terms) ? activeYear.terms : [];
                const mappedTerms: AcademicCalendarTerm[] = rawTerms.map((t: any) => ({
                  id: t.id,
                  name: t.name,
                  code: `T${t.sequenceNo ?? ''}`,
                  startDate: t.startDate ? String(t.startDate).slice(0, 10) : '',
                  endDate: t.endDate ? String(t.endDate).slice(0, 10) : '',
                  status: activeYear?.isCurrent ? 'ACTIVE' : 'UPCOMING',
                  academicYear: activeYear?.name || activeYear?.code || '',
                }));
                setState((prev) => ({
                  ...prev,
                  terms: mappedTerms,
                  profile: activeYear?.name
                    ? { ...prev.profile, academicYear: activeYear.name }
                    : prev.profile,
                }));
              },
            ),
          );
        } else if (slice === 'courses') {
          jobs.push(
            cachedSectionJson<any>('/api/v1/academics/subjects', { force, ttlMs: 60_000 }).then(
              ({ ok, data }) => {
                if (!ok || !data) return;
                loadedSlicesRef.current.add('courses');
                const subs = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
                const mappedCourses: MasterCourseItem[] = subs.map((s: any) => ({
                  id: s.id,
                  courseCode: s.code || '',
                  title: s.name || '',
                  department: s.department?.name || 'Academic Department',
                  gradeBand: 'Grades 9-12',
                  credits: 1,
                  weeklyPeriods: 4,
                  status: s.isActive === false ? 'INACTIVE' : 'ACTIVE',
                }));
                setState((prev) => ({
                  ...prev,
                  courses: mappedCourses,
                  metrics: { ...prev.metrics, activeCoursesCount: mappedCourses.length },
                }));
              },
            ),
          );
        } else if (slice === 'profile') {
          jobs.push(
            fetchAuthMe().then((me) => {
              if (!me.ok || !me.data?.user) return;
              loadedSlicesRef.current.add('profile');
              const u = me.data.user;
              setState((prev) => ({
                ...prev,
                profile: {
                  ...prev.profile,
                  id: u.id || prev.profile.id,
                  fullName: u.name || u.username || prev.profile.fullName,
                  staffId: u.username || prev.profile.staffId,
                  roleTitle: u.roleTitle || 'Administrator',
                  email: u.email || prev.profile.email,
                  phone: u.phone || prev.profile.phone,
                  officeLocation: 'Bole Bulbula, Addis Ababa, Ethiopia',
                  department: u.department || 'Administration',
                  authorityStatement: 'Institutional Operations & Facilities Administration (ACT-02)',
                },
              }));
            }),
          );
        }
      }

      try {
        await Promise.all(jobs);
      } finally {
        setIsLoaded(true);
      }
    },
    [enabled, pathname],
  );

  useEffect(() => {
    if (!enabled) return;
    void refresh(false);
  }, [refresh, enabled]);

  const persistState = useCallback((updater: (prev: AdminStoreState) => AdminStoreState) => {
    setState((prev) => updater(prev));
  }, []);

  /**
   * MOD-13: Publish new noticeboard announcement
   */
  const publishAnnouncement = useCallback(
    (item: Omit<AnnouncementItem, 'id' | 'announcementCode' | 'publishedAt' | 'status'> & { status?: AnnouncementItem['status'] }) => {
      persistState((prev) => {
        const randNum = Math.floor(100 + Math.random() * 900);
        const newAnnouncement: AnnouncementItem = {
          ...item,
          id: `ANC-${Date.now()}`,
          announcementCode: `ANC-2026-${randNum}`,
          publishedAt: 'Just now',
          status: item.status || 'PUBLISHED',
        };

        const updated = [newAnnouncement, ...prev.announcements];

        return {
          ...prev,
          announcements: updated,
          metrics: {
            ...prev.metrics,
            publishedNoticesCount: updated.filter((a) => a.status === 'PUBLISHED').length,
          },
        };
      });
    },
    [persistState]
  );

  /**
   * Delete or archive announcement
   */
  const updateAnnouncementStatus = useCallback(
    (id: string, status: AnnouncementItem['status']) => {
      persistState((prev) => {
        const updated = prev.announcements.map((a) => (a.id === id ? { ...a, status } : a));
        return {
          ...prev,
          announcements: updated,
          metrics: {
            ...prev.metrics,
            publishedNoticesCount: updated.filter((a) => a.status === 'PUBLISHED').length,
          },
        };
      });
    },
    [persistState]
  );

  /**
   * MOD-10: Book campus facility
   */
  const bookFacility = useCallback(
    (bookingData: Omit<FacilityBookingItem, 'id' | 'bookingCode' | 'status'>) => {
      persistState((prev) => {
        const randNum = Math.floor(100 + Math.random() * 900);
        const newBooking: FacilityBookingItem = {
          ...bookingData,
          id: `bk-${Date.now()}`,
          bookingCode: `BKG-2026-${randNum}`,
          status: 'PENDING_APPROVAL',
        };

        const updated = [newBooking, ...prev.bookings];
        const pendingCount = updated.filter((b) => b.status === 'PENDING_APPROVAL').length;

        return {
          ...prev,
          bookings: updated,
          metrics: {
            ...prev.metrics,
            pendingFacilityBookings: pendingCount,
          },
        };
      });
    },
    [persistState]
  );

  /**
   * Approve or reject facility booking
   */
  const updateBookingStatus = useCallback(
    (id: string, status: FacilityBookingItem['status']) => {
      persistState((prev) => {
        const updated = prev.bookings.map((b) => (b.id === id ? { ...b, status } : b));
        const pendingCount = updated.filter((b) => b.status === 'PENDING_APPROVAL').length;

        return {
          ...prev,
          bookings: updated,
          metrics: {
            ...prev.metrics,
            pendingFacilityBookings: pendingCount,
          },
        };
      });
    },
    [persistState]
  );

  /**
   * Update facility operational status
   */
  const updateFacilityStatus = useCallback(
    (facilityCode: string, status: CampusFacilityItem['status']) => {
      persistState((prev) => {
        const updated = prev.facilities.map((f) =>
          f.facilityCode === facilityCode ? { ...f, status } : f
        );
        const operational = updated.filter((f) => f.status === 'OPERATIONAL').length;

        return {
          ...prev,
          facilities: updated,
          metrics: {
            ...prev.metrics,
            operationalFacilities: operational,
          },
        };
      });
    },
    [persistState]
  );

  /**
   * MOD-02: Add new course to curriculum catalog
   */
  const addCourse = useCallback(
    (courseData: MasterCourseItem) => {
      persistState((prev) => ({
        ...prev,
        courses: [...prev.courses, courseData],
        metrics: {
          ...prev.metrics,
          activeCoursesCount: prev.courses.length + 1,
        },
      }));
    },
    [persistState]
  );

  /**
   * MOD-12: Issue asset or equipment
   */
  const issueAsset = useCallback(
    (assetData: Omit<AssetIssuanceItem, 'id'>) => {
      persistState((prev) => {
        const newAsset: AssetIssuanceItem = {
          ...assetData,
          id: `ast-${Date.now()}`,
        };
        return {
          ...prev,
          assets: [newAsset, ...prev.assets],
        };
      });
    },
    [persistState]
  );

  /**
   * Update asset status
   */
  const updateAssetStatus = useCallback(
    (id: string, status: AssetIssuanceItem['status']) => {
      persistState((prev) => ({
        ...prev,
        assets: prev.assets.map((a) => (a.id === id ? { ...a, status } : a)),
      }));
    },
    [persistState]
  );

  /**
   * Update admin profile
   */
  const updateProfile = useCallback(
    (patch: Partial<AdminProfile>) => {
      persistState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...patch,
        },
      }));
    },
    [persistState]
  );

  return {
    isLoaded,
    refresh,
    profile: state.profile,
    courses: state.courses,
    terms: state.terms,
    facilities: state.facilities,
    bookings: state.bookings,
    announcements: state.announcements,
    assets: state.assets,
    metrics: state.metrics,
    publishAnnouncement,
    updateAnnouncementStatus,
    bookFacility,
    updateBookingStatus,
    updateFacilityStatus,
    addCourse,
    issueAsset,
    updateAssetStatus,
    updateProfile,
  };
}

const sharedAdminStore = createSharedRoleStore(useAdminStoreState, (store) => void (store as any).refresh?.(true));

export const AdminStoreProvider = sharedAdminStore.Provider;
export const useAdminStore = sharedAdminStore.useStore;
