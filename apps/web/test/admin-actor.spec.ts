import { describe, it, expect } from 'vitest';
import {
  INITIAL_ADMIN_PROFILE,
  INITIAL_MASTER_COURSES,
  INITIAL_ACADEMIC_TERMS,
  INITIAL_CAMPUS_FACILITIES,
  INITIAL_FACILITY_BOOKINGS,
  INITIAL_ANNOUNCEMENTS,
  INITIAL_ASSET_ISSUANCES,
  INITIAL_ADMIN_METRICS,
} from '../src/lib/admin-data';
import { ADMIN_NAV_ITEMS } from '../src/components/layout/authenticated-layout';
import { GET as getAnnouncementsRoute, POST as postAnnouncementRoute } from '../src/app/api/v1/admin/announcements/route';
import { GET as getFacilitiesRoute, POST as postFacilityRoute } from '../src/app/api/v1/admin/facilities/route';
import { GET as getCalendarRoute, POST as postCalendarRoute } from '../src/app/api/v1/admin/calendar/route';

describe('ACT-02: System & Operational Administrator Specification', () => {
  it('defines the official 10 dedicated Administrator navigation items', () => {
    expect(ADMIN_NAV_ITEMS).toHaveLength(10);

    const labels = ADMIN_NAV_ITEMS.map((item) => item.label);
    expect(labels).toContain('Overview Console');
    expect(labels).toContain('Academic Master Data');
    expect(labels).toContain('Academic Calendar & Terms');
    expect(labels).toContain('Master Timetable Matrix');
    expect(labels).toContain('Campus Facilities & Labs');
    expect(labels).toContain('Section Capacity & Rosters');
    expect(labels).toContain('Announcements & Notices');
    expect(labels).toContain('Asset & Equipment Issuance');
    expect(labels).toContain('Keleme Operations Copilot');
    expect(labels).toContain('Administrator Profile');

    // All routes must point under /admin
    ADMIN_NAV_ITEMS.forEach((item) => {
      expect(item.href).toMatch(/^\/admin(\/|$)/);
    });
  });

  it('verifies Administrator Almaz Tadesse Bekele credentials and operational authority', () => {
    expect(INITIAL_ADMIN_PROFILE.fullName).toBe('Almaz Tadesse Bekele');
    expect(INITIAL_ADMIN_PROFILE.staffId).toBe('STF-ADM-002');
    expect(INITIAL_ADMIN_PROFILE.email).toBe('admin@mafed.edu.et');
    expect(INITIAL_ADMIN_PROFILE.roleTitle).toContain('System & Operational Administrator');
    expect(INITIAL_ADMIN_PROFILE.department).toContain('Operations');
    expect(INITIAL_ADMIN_PROFILE.authorityStatement).toContain('general operations, calendar, facility bookings');
    expect(INITIAL_ADMIN_PROFILE.authorityStatement).toContain('Super Admin (ACT-01)');
  });

  it('validates academic master course catalog structure (MOD-02)', () => {
    expect(INITIAL_MASTER_COURSES.length).toBeGreaterThanOrEqual(6);

    INITIAL_MASTER_COURSES.forEach((course) => {
      expect(course.courseCode).toMatch(/^[A-Z]{3}-G\d{2}-\d{2}$/);
      expect(course.title).toBeDefined();
      expect(course.credits).toBeGreaterThanOrEqual(3);
      expect(course.weeklyPeriods).toBeGreaterThanOrEqual(3);
      expect(['Common', 'Natural Science (STEM)', 'Social Science']).toContain(course.stream);
      expect(course.status).toBe('ACTIVE');
    });
  });

  it('enforces 2017 E.C. Ethiopian educational calendar terms and examination blocks (MOD-01)', () => {
    expect(INITIAL_ACADEMIC_TERMS).toHaveLength(2);

    INITIAL_ACADEMIC_TERMS.forEach((term) => {
      expect(term.academicYearEthiopic).toBe('2017 E.C.');
      expect(term.academicYearGregorian).toBe('2025/2026');
      expect(term.totalWeeks).toBe(18);
      expect(['CURRENT_ACTIVE', 'UPCOMING', 'CONCLUDED']).toContain(term.status);
      expect(term.startDate < term.endDate).toBe(true);
      expect(term.examStartDate < term.examEndDate).toBe(true);
    });

    const activeTerm = INITIAL_ACADEMIC_TERMS.find((t) => t.status === 'CURRENT_ACTIVE');
    expect(activeTerm).toBeDefined();
    expect(activeTerm?.currentWeek).toBe(9);
  });

  it('validates 44 campus facilities inventory and reservation approval docket (MOD-10)', () => {
    expect(INITIAL_CAMPUS_FACILITIES.length).toBeGreaterThanOrEqual(6);

    INITIAL_CAMPUS_FACILITIES.forEach((fac) => {
      expect(fac.facilityCode).toBeDefined();
      expect(fac.facilityName).toBeDefined();
      expect(fac.capacity).toBeGreaterThan(0);
      expect(['CLASSROOM', 'STEM_LAB', 'ICT_CENTER', 'AUDITORIUM', 'SPORTS_FACILITY', 'LIBRARY']).toContain(
        fac.category
      );
      expect(['OPERATIONAL', 'RESERVED', 'MAINTENANCE_REQUIRED']).toContain(fac.status);
    });

    expect(INITIAL_FACILITY_BOOKINGS.length).toBeGreaterThanOrEqual(3);
    INITIAL_FACILITY_BOOKINGS.forEach((booking) => {
      expect(booking.bookingCode).toMatch(/^BKG-2026-\d{3}$/);
      expect(booking.facilityCode).toBeDefined();
      expect(booking.requestedBy).toBeDefined();
      expect(['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CONCLUDED']).toContain(booking.status);
    });
  });

  it('validates multi-channel institutional announcements dispatch (MOD-13)', () => {
    expect(INITIAL_ANNOUNCEMENTS.length).toBeGreaterThanOrEqual(3);

    INITIAL_ANNOUNCEMENTS.forEach((ann) => {
      expect(ann.announcementCode).toMatch(/^ANC-2026-\d{3}$/);
      expect(ann.title).toBeDefined();
      expect(ann.content.length).toBeGreaterThan(20);
      expect(['ALL', 'STUDENTS', 'PARENTS', 'FACULTY_STAFF']).toContain(ann.audience);
      expect(['ROUTINE', 'URGENT_NOTICE', 'EMERGENCY_BROADCAST']).toContain(ann.priority);
      expect(ann.status).toBe('PUBLISHED');
    });

    const pinned = INITIAL_ANNOUNCEMENTS.filter((a) => a.pinned);
    expect(pinned.length).toBeGreaterThan(0);
  });

  it('validates asset issuance register and equipment custody tracking (MOD-12)', () => {
    expect(INITIAL_ASSET_ISSUANCES.length).toBeGreaterThanOrEqual(3);

    INITIAL_ASSET_ISSUANCES.forEach((ast) => {
      expect(ast.assetTag).toMatch(/^AST-[A-Z]{3}-\d{3}$/);
      expect(['LAPTOP', 'LAB_EQUIPMENT', 'PROJECTOR', 'SECURITY_KEYSET']).toContain(ast.assetType);
      expect(ast.assignedStaffName).toBeDefined();
      expect(['EXCELLENT', 'GOOD', 'INSPECTION_DUE']).toContain(ast.condition);
      expect(['ISSUED', 'RETURNED']).toContain(ast.status);
    });
  });

  it('processes GET and POST on /api/v1/admin/announcements route handler (MOD-13)', async () => {
    // GET
    const getRes = await getAnnouncementsRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data.length).toBeGreaterThanOrEqual(3);

    // POST: PUBLISH announcement
    const postReq = new Request('http://localhost:3000/api/v1/admin/announcements', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'PUBLISH',
        title: 'Science Olympiad State Finals Scheduled',
        content: 'MAFED Academy will host the regional science Olympiad finals next month.',
        audience: 'ALL',
        priority: 'ROUTINE',
        pinned: true,
      }),
    });
    const postRes = await postAnnouncementRoute(postReq);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.announcementCode).toMatch(/^ANC-2026-\d{3}$/);
    expect(postData.data.pinned).toBe(true);
  });

  it('processes GET and POST on /api/v1/admin/facilities route handler (MOD-10)', async () => {
    // GET
    const getRes = await getFacilitiesRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data.facilities.length).toBeGreaterThanOrEqual(6);
    expect(getData.data.bookings.length).toBeGreaterThanOrEqual(3);

    // POST: BOOK facility
    const postReq = new Request('http://localhost:3000/api/v1/admin/facilities', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'BOOK',
        facilityCode: 'AUD-MAIN-01',
        requestedBy: 'Sara Hailu',
        department: 'Science Faculty',
        purpose: 'Biology Olympiad Briefing',
        eventDate: '2026-12-05',
        timeSlot: '02:00 PM - 04:00 PM',
      }),
    });
    const postRes = await postFacilityRoute(postReq);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.bookingCode).toMatch(/^BKG-2026-\d{3}$/);
    expect(postData.data.status).toBe('PENDING_APPROVAL');
  });

  it('processes GET and POST on /api/v1/admin/calendar route handler (MOD-01)', async () => {
    // GET
    const getRes = await getCalendarRoute();
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data).toHaveLength(2);

    // POST: configure term
    const postReq = new Request('http://localhost:3000/api/v1/admin/calendar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        termCode: 'TERM-2017-SUMMER',
        termName: 'Summer Remedial & Enrichment Session',
        startDate: '2026-07-05',
        endDate: '2026-08-15',
      }),
    });
    const postRes = await postCalendarRoute(postReq);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.termCode).toBe('TERM-2017-SUMMER');
    expect(postData.data.academicYearEthiopic).toBe('2017 E.C.');
  });
});
