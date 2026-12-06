'use client';

// ZERO-MOCK: localStorage caches start empty; live data is hydrated from the API.

import { useState, useEffect, useCallback } from 'react';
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

const STORAGE_KEY = 'mafed_admin_store_v1';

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

function useAdminStoreState() {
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

  // Hydrate from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        setState((prev) => ({
          ...prev,
          ...parsed,
        }));
      }
    } catch {
      // SSR fallback
    } finally {
      setIsLoaded(true);
    }
  }, []);

  const persistState = useCallback((updater: (prev: AdminStoreState) => AdminStoreState) => {
    setState((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // SSR
      }
      return next;
    });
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

const sharedAdminStore = createSharedRoleStore(useAdminStoreState, () => undefined);

export const AdminStoreProvider = sharedAdminStore.Provider;
export const useAdminStore = sharedAdminStore.useStore;
