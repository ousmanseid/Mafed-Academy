'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  AdminProfile,
  MasterCourseItem,
  AcademicCalendarTerm,
  CampusFacilityItem,
  FacilityBookingItem,
  AnnouncementItem,
  AssetIssuanceItem,
  AdminMetrics,
  INITIAL_ADMIN_PROFILE,
  INITIAL_MASTER_COURSES,
  INITIAL_ACADEMIC_TERMS,
  INITIAL_CAMPUS_FACILITIES,
  INITIAL_FACILITY_BOOKINGS,
  INITIAL_ANNOUNCEMENTS,
  INITIAL_ASSET_ISSUANCES,
  INITIAL_ADMIN_METRICS,
} from './admin-data';

const STORAGE_KEY = 'mafed_admin_store_v1';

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

export function useAdminStore() {
  const [state, setState] = useState<AdminStoreState>({
    profile: INITIAL_ADMIN_PROFILE,
    courses: INITIAL_MASTER_COURSES,
    terms: INITIAL_ACADEMIC_TERMS,
    facilities: INITIAL_CAMPUS_FACILITIES,
    bookings: INITIAL_FACILITY_BOOKINGS,
    announcements: INITIAL_ANNOUNCEMENTS,
    assets: INITIAL_ASSET_ISSUANCES,
    metrics: INITIAL_ADMIN_METRICS,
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
