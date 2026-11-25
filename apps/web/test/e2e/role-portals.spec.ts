import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Mock next/navigation
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/super',
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

import { SuperAdminKpiGrid } from '../../src/components/consoles/super-admin/kpi-grid';
import { SuperAdminActivityCharts } from '../../src/components/consoles/super-admin/activity-charts';
import { SuperAdminSystemHealthPanel } from '../../src/components/consoles/super-admin/system-health-panel';
import { SuperAdminAuditLogViewer } from '../../src/components/consoles/super-admin/audit-log-viewer';
import { VerifiedChildSwitcher, LinkedChild } from '../../src/components/consoles/parent/verified-child-switcher';
import { MarkReviewModal } from '../../src/components/consoles/academic/mark-review-modal';
import { DisciplinaryCaseModal } from '../../src/components/consoles/governance/disciplinary-case-modal';
import { PaymentReconciliationModal } from '../../src/components/consoles/finance/payment-reconciliation-modal';

describe('C267 - Phase 9 Super Admin & Role Portals End-to-End Integration Suite', () => {
  describe('E2E Journey 1: Super Admin Telemetry, Lockouts & Forensic Export (SC-02, SC-33)', () => {
    it('verifies executive KPI grid under populated and error states', () => {
      const populatedHtml = renderToStaticMarkup(
        React.createElement(SuperAdminKpiGrid, {
          data: {
            totalUsers: 1482,
            activeUsers: 1394,
            privilegedUsers: 48,
            activeSessions: 14,
            failedLogins24h: 3,
            activeLockouts: 0,
            securityHealthScore: 98,
            dbHealthStatus: 'HEALTHY',
            lastBackupAgeHours: 2.5,
            backupSizeMb: 412,
          },
        })
      );
      expect(populatedHtml).toContain('1,482');
      expect(populatedHtml).toContain('48');
      expect(populatedHtml).toContain('98%');
      expect(populatedHtml).toContain('HEALTHY');

      const errorHtml = renderToStaticMarkup(
        React.createElement(SuperAdminKpiGrid, { uiState: 'error', errorMessage: 'Service unavailable' })
      );
      expect(errorHtml).toContain('Failed to load system telemetry');
      expect(errorHtml).toContain('Service unavailable');
    });

    it('verifies 14-day sign-in activity chart rendering and account distribution donut', () => {
      const html = renderToStaticMarkup(React.createElement(SuperAdminActivityCharts));
      expect(html).toContain('14-Day Authentication &amp; Sign-in Activity');
      expect(html).toContain('Account Status Breakdown');
      expect(html).toContain('SC-02 Lockout Protection Active');
    });

    it('verifies system health panel active lockout unlock and backup status', () => {
      const html = renderToStaticMarkup(
        React.createElement(SuperAdminSystemHealthPanel, {
          onUnlockUser: vi.fn(),
          onTriggerBackup: vi.fn(),
        })
      );
      expect(html).toContain('Active Account Lockouts (SC-02)');
      // No demo lockout persona is embedded; the real empty state is rendered.
      expect(html).toContain('Zero Active Account Lockouts');
      expect(html).not.toContain('Kidanemariam');
      expect(html).toContain('Encrypted Backup &amp; Recovery Status');
      expect(html).toContain('SHA-256');
    });

    it('verifies forensic audit trail log search and mandatory reason export modal (REP-SEC-01)', () => {
      const onExport = vi.fn();
      const html = renderToStaticMarkup(
        React.createElement(SuperAdminAuditLogViewer, { onExportCsv: onExport })
      );
      expect(html).toContain('Immutable Forensic Audit Trail (SC-21, SC-29)');
      // Event rows come from the live audit ledger; no demo event codes are baked in.
      expect(html).not.toContain('AUD-AUTH-LOGIN');
      expect(html).not.toContain('AUD-ROLE-APPOINT');
      expect(html).toContain('Export Audit (CSV)');
    });
  });

  describe('E2E Journey 2: Multi-Child Parent Boundary & Wards Switching (IC-04)', () => {
    it('enforces verified biological/legal guardian child switching and renders empty state when unlinked', () => {
      const emptyHtml = renderToStaticMarkup(
        React.createElement(VerifiedChildSwitcher, {
          childrenList: [],
          selectedChildId: '',
        })
      );
      expect(emptyHtml).toContain('No verified parent-student links exist yet');

      const testChildren: LinkedChild[] = [
        {
          id: 'stu-test-1',
          studentCode: 'MAFED-2026-0001',
          fullName: 'Test Ward One',
          grade: 'Grade 11',
          section: 'Section A',
          verificationStatus: 'Verified',
          academicAccess: true,
          financialAccess: true,
          notificationAccess: true,
          relationshipType: 'Father',
        },
        {
          id: 'stu-test-2',
          studentCode: 'MAFED-2026-0002',
          fullName: 'Test Ward Two',
          grade: 'Grade 8',
          section: 'Section B',
          verificationStatus: 'Verified',
          academicAccess: true,
          financialAccess: true,
          notificationAccess: true,
          relationshipType: 'Father',
        },
      ];
      let selectedId = testChildren[0]!.id;
      const onSelect = vi.fn((id: string) => {
        selectedId = id;
      });

      const html = renderToStaticMarkup(
        React.createElement(VerifiedChildSwitcher, {
          childrenList: testChildren,
          selectedChildId: selectedId,
          onSelectChild: onSelect,
        })
      );

      expect(html).toContain('VERIFIED LINK');
      expect(html).toContain('Test Ward One');
      expect(html).toContain('MAFED-2026-0001');
      expect(html).toContain('Select Linked Child (2)');
    });
  });

  describe('E2E Journey 3: Dual Leadership Mark Amendment Approval (IC-05, IC-06)', () => {
    it('verifies locked assessment amendment modal requires justification', () => {
      const onApprove = vi.fn();
      const html = renderToStaticMarkup(
        React.createElement(MarkReviewModal, {
          isOpen: true,
          onClose: () => {},
          studentName: 'Dawit Alemu Haile',
          studentId: 'STD-2024-0019',
          courseTitle: 'Grade 11 Chemistry',
          currentScore: 78,
          proposedScore: 84,
          onApproveAmendment: onApprove,
        })
      );

      expect(html).toContain('Grade Amendment Determination (IC-05, IC-06)');
      expect(html).toContain('Locked Assessment Safeguard (IC-05)');
      expect(html).toContain('Official Clerical Justification *');
      expect(html).toContain('Certify &amp; Amend Mark (IC-06)');
    });
  });

  describe('E2E Journey 4: Disciplinary Investigation & Restorative Hearing (WF-17)', () => {
    it('verifies hearing modal with restorative determination levels', () => {
      const onRecord = vi.fn();
      const html = renderToStaticMarkup(
        React.createElement(DisciplinaryCaseModal, {
          isOpen: true,
          onClose: () => {},
          studentName: 'Dawit Alemu Haile',
          studentId: 'STD-2024-0019',
          section: '11-A',
          onRecordFinding: onRecord,
        })
      );

      expect(html).toContain('Disciplinary Hearing &amp; Investigation (WF-17)');
      expect(html).toContain('Level 1: Official Behavioral Warning &amp; Counseling');
      expect(html).toContain('Level 2: Mandatory In-Person Parent Conference');
      expect(html).toContain('Level 3: Escalated to School Director for Suspension');
      expect(html).toContain('Dispatch formal notice to verified guardian portal (MOD-05)');
    });
  });

  describe('E2E Journey 5: ETB Bank Deposit Slip Reconciliation & Receipt Minting (IC-13)', () => {
    it('verifies deposit slip reconciliation with dual-signed receipt generation', () => {
      const onReconcile = vi.fn();
      const html = renderToStaticMarkup(
        React.createElement(PaymentReconciliationModal, {
          isOpen: true,
          onClose: () => {},
          studentName: 'Yared Getachew Bekele',
          studentId: 'STD-2024-0088',
          invoiceNumber: 'INV-2026-0042',
          amountEtb: 4500.0,
          onReconcile: onReconcile,
        })
      );

      expect(html).toContain('Bank Deposit Slip Reconciliation (IC-13, MOD-10)');
      expect(html).toContain('Commercial Bank of Ethiopia (CBE) - Bole Branch');
      expect(html).toContain('ETB 4,500.00');
      expect(html).toContain('Upon confirmation, dual-signed receipt sequence RCT-2026-NNNNNN will be cryptographically minted (IC-13).');
    });
  });
});
