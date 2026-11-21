import { describe, it, expect } from 'vitest';
import { IT_SUPPORT_NAV_ITEMS } from '../src/components/layout/authenticated-layout';
import {
  IT_SUPPORT_PROFILE,
  INITIAL_SUPPORT_TICKETS,
  INITIAL_WORKSTATIONS,
  INITIAL_ACCESS_POINTS,
  INITIAL_PASSWORD_RESETS,
  INITIAL_HARDWARE_PERIPHERALS,
  INITIAL_SOFTWARE_LICENSES,
} from '../src/lib/itsupport-data';
import { GET as getTickets, POST as postTickets } from '../src/app/api/v1/itsupport/tickets/route';
import { GET as getPasswords, POST as postPasswords } from '../src/app/api/v1/itsupport/passwords/route';
import { GET as getWorkstations, POST as postWorkstations } from '../src/app/api/v1/itsupport/workstations/route';

describe('ACT-14: IT Support Officer Specification & Operational Infrastructure', () => {
  it('defines the official 10 dedicated IT Support navigation items in IT_SUPPORT_NAV_ITEMS', () => {
    expect(IT_SUPPORT_NAV_ITEMS).toHaveLength(10);

    const expectedRoutes = [
      '/it-support',
      '/it-support/tickets',
      '/it-support/workstations',
      '/it-support/network',
      '/it-support/passwords',
      '/it-support/hardware',
      '/it-support/software',
      '/it-support/telemetry',
      '/it-support/keleme',
      '/it-support/profile',
    ];

    const actualRoutes = IT_SUPPORT_NAV_ITEMS.map((item) => item.href);
    expect(actualRoutes).toEqual(expectedRoutes);

    // Verify icons and badges
    IT_SUPPORT_NAV_ITEMS.forEach((item) => {
      expect(item.label).toBeDefined();
      expect(item.icon).toBeDefined();
    });
  });

  it('verifies IT Support Officer Henok Alemayehu Tadesse operational credentials and clearance', () => {
    expect(IT_SUPPORT_PROFILE.actorCode).toBe('ACT-14');
    expect(IT_SUPPORT_PROFILE.fullName).toBe('Henok Alemayehu Tadesse');
    expect(IT_SUPPORT_PROFILE.username).toBe('itsupport.henok');
    expect(IT_SUPPORT_PROFILE.institutionalEmail).toBe('itsupport@mafed.edu.et');
    expect(IT_SUPPORT_PROFILE.staffId).toBe('STF-IT-001');
    expect(IT_SUPPORT_PROFILE.clearanceLevel).toBe('LEVEL_2_OPERATIONAL_SUPPORT');
    expect(IT_SUPPORT_PROFILE.mfaEnrolled).toBe(true);
    expect(IT_SUPPORT_PROFILE.assignedKits.length).toBeGreaterThanOrEqual(3);
    expect(IT_SUPPORT_PROFILE.certifications.length).toBeGreaterThanOrEqual(3);
  });

  it('validates helpdesk tickets lifecycle and MOD-15 triage queue', () => {
    expect(INITIAL_SUPPORT_TICKETS.length).toBeGreaterThanOrEqual(5);

    INITIAL_SUPPORT_TICKETS.forEach((t) => {
      expect(t.id).toMatch(/^TCK-2026-\d{3}$/);
      expect(t.subject.length).toBeGreaterThan(5);
      expect(t.requesterName.length).toBeGreaterThan(2);
      expect(t.location.length).toBeGreaterThan(2);
      expect(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'WAITING_ON_USER']).toContain(t.status);
      expect(['HARDWARE', 'PASSWORD_RESET', 'NETWORK', 'SOFTWARE', 'AUDIO_VISUAL']).toContain(t.category);
      expect(['HIGH', 'MEDIUM', 'LOW', 'CRITICAL']).toContain(t.priority);
    });
  });

  it('enforces supervised credential and MFA reset workflow under SC-05 with physical ID verification', () => {
    expect(INITIAL_PASSWORD_RESETS.length).toBeGreaterThanOrEqual(2);

    INITIAL_PASSWORD_RESETS.forEach((r) => {
      expect(r.requestId).toMatch(/^RST-2026-\d{3}$/);
      expect(r.requesterStaffId).toMatch(/^STF-[A-Z]+-\d{3}$/);
      expect(r.inPersonVerified).toBe(true);
      expect(r.verifierTechnician).toContain('Henok Alemayehu Tadesse');
    });

    const pending = INITIAL_PASSWORD_RESETS.find((r) => r.status === 'PENDING_PHYSICAL_VERIFICATION');
    expect(pending).toBeDefined();

    const completed = INITIAL_PASSWORD_RESETS.find((r) => r.status === 'COMPLETED');
    expect(completed).toBeDefined();
    expect(completed?.temporaryOtp).toMatch(/^MF-\d{6}$/);
  });

  it('validates campus workstation fleet inventory and telemetry', () => {
    expect(INITIAL_WORKSTATIONS.length).toBeGreaterThanOrEqual(5);

    INITIAL_WORKSTATIONS.forEach((w) => {
      expect(w.assetTag).toMatch(/^AST-[A-Z0-9]+-\d{3}$/);
      expect(w.deviceName.length).toBeGreaterThan(3);
      expect(w.ipAddress).toMatch(/^10\.0\.\d+\.\d+$/);
      expect(w.macAddress).toMatch(/^([0-9A-Fa-f]{2}[:-]){5}([0-9A-Fa-f]{2})$/);
      expect(w.ramGb).toBeGreaterThanOrEqual(8);
      expect(w.diskFreeGb).toBeGreaterThan(50);
      expect(w.lastPingMs).toBeGreaterThan(0);
      expect(['ONLINE', 'OFFLINE', 'MAINTENANCE_REQUIRED', 'PROVISIONING']).toContain(w.status);
    });
  });

  it('validates campus wireless access points and Ethio Telecom dedicated fiber uplink', () => {
    expect(INITIAL_ACCESS_POINTS.length).toBeGreaterThanOrEqual(4);

    INITIAL_ACCESS_POINTS.forEach((ap) => {
      expect(ap.apId).toMatch(/^AP-[A-Z0-9-]+$/);
      expect(ap.ipAddress).toMatch(/^10\.0\.10\.\d+$/);
      expect(ap.connectedClients).toBeGreaterThanOrEqual(0);
      expect(ap.signalQualityPercent).toBeGreaterThanOrEqual(80);
      expect(ap.status).toBe('ONLINE');
    });
  });

  it('validates audio-visual and peripheral asset management', () => {
    expect(INITIAL_HARDWARE_PERIPHERALS.length).toBeGreaterThanOrEqual(4);

    INITIAL_HARDWARE_PERIPHERALS.forEach((p) => {
      expect(p.assetId.length).toBeGreaterThan(3);
      expect(p.model.length).toBeGreaterThan(3);
      expect(p.serialNumber.length).toBeGreaterThan(3);
      expect(['OPERATIONAL', 'NEEDS_CALIBRATION', 'UNDER_REPAIR', 'DECOMMISSIONED']).toContain(p.status);
    });

    expect(INITIAL_SOFTWARE_LICENSES.length).toBeGreaterThanOrEqual(3);
    INITIAL_SOFTWARE_LICENSES.forEach((l) => {
      expect(l.licenseId.length).toBeGreaterThan(3);
      expect(l.totalSeats).toBeGreaterThanOrEqual(l.assignedSeats);
      expect(l.complianceStatus).toBe('COMPLIANT');
    });
  });

  it('processes GET and POST on /api/v1/itsupport/tickets route handler', async () => {
    // Test GET
    const getRes = await getTickets();
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data.length).toBeGreaterThanOrEqual(5);

    // Test POST create ticket
    const postReq = new Request('http://localhost:3000/api/v1/itsupport/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: 'Interactive Board Screen Stylus Unresponsive in Room 10-C',
        requesterName: 'Dawit Wolde',
        requesterRole: 'Teacher',
        location: 'Block A, Room 10-C',
        category: 'AUDIO_VISUAL',
        priority: 'HIGH',
      }),
    });

    const postRes = await postTickets(postReq);
    expect(postRes.status).toBe(200);
    const postData = await postRes.json();
    expect(postData.success).toBe(true);
    expect(postData.data.id).toMatch(/^TCK-2026-\d+/);
    expect(postData.data.status).toBe('OPEN');

    // Test POST resolve ticket
    const resolveReq = new Request('http://localhost:3000/api/v1/itsupport/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'RESOLVE',
        ticketId: 'TCK-2026-081',
        resolutionNotes: 'HDMI connection restored and secured.',
      }),
    });
    const resolveRes = await postTickets(resolveReq);
    expect(resolveRes.status).toBe(200);
    const resolveData = await resolveRes.json();
    expect(resolveData.success).toBe(true);
    expect(resolveData.data.status).toBe('RESOLVED');
  });

  it('processes GET and POST on /api/v1/itsupport/passwords route handler under SC-05', async () => {
    // Test GET
    const getRes = await getPasswords();
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data.length).toBeGreaterThanOrEqual(2);

    // Test POST physical verification and OTP issuance
    const verifyReq = new Request('http://localhost:3000/api/v1/itsupport/passwords', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requestId: 'RST-2026-041',
        verifierTechnician: 'Henok Alemayehu Tadesse (STF-IT-001)',
      }),
    });

    const verifyRes = await postPasswords(verifyReq);
    expect(verifyRes.status).toBe(200);
    const verifyData = await verifyRes.json();
    expect(verifyData.success).toBe(true);
    expect(verifyData.data.status).toBe('APPROVED_OTP_DISPATCHED');
    expect(verifyData.data.temporaryOtp).toMatch(/^MF-\d{6}$/);
    expect(verifyData.data.inPersonVerified).toBe(true);
  });

  it('processes GET and POST on /api/v1/itsupport/workstations route handler', async () => {
    // Test GET
    const getRes = await getWorkstations();
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.success).toBe(true);
    expect(getData.data.length).toBeGreaterThanOrEqual(5);

    // Test POST ping
    const pingReq = new Request('http://localhost:3000/api/v1/itsupport/workstations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'PING',
        workstationId: 'ws-lab1-01',
      }),
    });

    const pingRes = await postWorkstations(pingReq);
    expect(pingRes.status).toBe(200);
    const pingData = await pingRes.json();
    expect(pingData.success).toBe(true);
    expect(pingData.data.lastPingMs).toBeGreaterThan(0);
    expect(pingData.data.status).toBe('ONLINE');
  });
});
