import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// Mock next/navigation
vi.mock('next/navigation', () => ({
  usePathname: () => '/dashboard',
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

// Import role console pages
import SuperAdminConsolePage from '../src/app/(authenticated)/admin/super/page';
import SchoolDirectorConsolePage from '../src/app/(authenticated)/director/page';
import AdministratorConsolePage from '../src/app/(authenticated)/admin/page';
import RegistrarConsolePage from '../src/app/(authenticated)/registrar/page';
import AdmissionOfficerConsolePage from '../src/app/(authenticated)/admissions/portal/page';
import HrOfficerConsolePage from '../src/app/(authenticated)/hr/page';
import FinanceOfficerConsolePage from '../src/app/(authenticated)/finance/page';
import TeacherPortalPage from '../src/app/(authenticated)/teacher/page';
import DepartmentHeadConsolePage from '../src/app/(authenticated)/teacher/department/page';
import HeadOfGradeConsolePage from '../src/app/(authenticated)/teacher/grade/page';
import StudentPortalPage from '../src/app/(authenticated)/student/page';
import ParentPortalPage from '../src/app/(authenticated)/parent/page';
import ItSupportConsolePage from '../src/app/(authenticated)/it-support/page';
import SchoolBoardConsolePage from '../src/app/(authenticated)/board/page';
import AuditorInspectorConsolePage from '../src/app/(authenticated)/auditor/page';
import DashboardPortalHubPage from '../src/app/(authenticated)/dashboard/page';
import ApplicantDashboardPage from '../src/app/(authenticated)/applicant/page';
import LoginPage from '../src/app/(public)/login/page';

// Import modals and subcomponents
import { SuperAdminKpiGrid } from '../src/components/consoles/super-admin/kpi-grid';
import { SuperAdminActivityCharts } from '../src/components/consoles/super-admin/activity-charts';
import { SuperAdminSystemHealthPanel } from '../src/components/consoles/super-admin/system-health-panel';
import { SuperAdminAuditLogViewer } from '../src/components/consoles/super-admin/audit-log-viewer';
import { VerifiedChildSwitcher } from '../src/components/consoles/parent/verified-child-switcher';
import { MarkReviewModal } from '../src/components/consoles/academic/mark-review-modal';
import { DisciplinaryCaseModal } from '../src/components/consoles/governance/disciplinary-case-modal';
import { PaymentReconciliationModal } from '../src/components/consoles/finance/payment-reconciliation-modal';

describe('C266 - Institutional Role Consoles & Interactive Modals Suite (ACT-01..16)', () => {
  describe('Executive Leadership & Operations Consoles', () => {
    it('renders Super Admin Console with telemetry KPIs and audit log viewer', () => {
      const html = renderToStaticMarkup(React.createElement(SuperAdminConsolePage));
      expect(html).toContain('Welcome back');
      // Visible text never shows raw actor codes (attribute values such as <option value> may).
      expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/ACT-\d{2}/);
      expect(html).toContain('Create User');
      expect(html).not.toContain('Create New Actor');
    });

    it('renders School Director Executive Console with appeals docket', () => {
      const html = renderToStaticMarkup(React.createElement(SchoolDirectorConsolePage));
      expect(html).toContain('Welcome back');
      // Visible text never shows raw actor codes (attribute values such as <option value> may).
      expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/ACT-\d{2}/);
      expect(html).toContain('Executive Appeals &amp; Governance Docket');
    });

    it('renders Administrator Console with facility scheduling and announcements', () => {
      const html = renderToStaticMarkup(React.createElement(AdministratorConsolePage));
      expect(html).toContain('Welcome back');
      // Visible text never shows raw actor codes (attribute values such as <option value> may).
      expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/ACT-\d{2}/);
      expect(html).toContain('Active Institutional Announcements');
      // The local-only announcement form was removed from the dashboard; publishing lives in /admin/announcements.
      expect(html).not.toContain('Publish Noticeboard Announcement');
    });

    it('renders Registrar Official Docket with student roster and ID cards', () => {
      const html = renderToStaticMarkup(React.createElement(RegistrarConsolePage));
      expect(html).toContain('Welcome back');
      // Visible text never shows raw actor codes (attribute values such as <option value> may).
      expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/ACT-\d{2}/);
      expect(html).toContain('Official Student Registration Roster');
    });

    it('renders Admissions Officer Portal with applicant screening docket', () => {
      const html = renderToStaticMarkup(React.createElement(AdmissionOfficerConsolePage));
      expect(html).toContain('Welcome back');
      // Visible text never shows raw actor codes (attribute values such as <option value> may).
      expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/ACT-\d{2}/);
      expect(html).toContain('Applicant Name');
    });

    it('renders HR Officer Console with faculty directory and leave queue', () => {
      const html = renderToStaticMarkup(React.createElement(HrOfficerConsolePage));
      expect(html).toContain('Welcome back');
      // Visible text never shows raw actor codes (attribute values such as <option value> may).
      expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/ACT-\d{2}/);
      expect(html).toContain('Faculty &amp; Staff Leave Requests');
    });

    it('renders Finance & Bursar Console with ETB payment vouchers', () => {
      const html = renderToStaticMarkup(React.createElement(FinanceOfficerConsolePage));
      expect(html).toContain('Welcome back');
      // Visible text never shows raw actor codes (attribute values such as <option value> may).
      expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/ACT-\d{2}/);
      expect(html).toContain('Reconciled ETB Payment Vouchers');
    });
  });

  describe('Academic & Appointed Role Consoles', () => {
    it('renders Teacher Classroom Workspace with classroom sections & schedule', () => {
      const html = renderToStaticMarkup(React.createElement(TeacherPortalPage));
      expect(html).toContain('Welcome back');
      // Visible text never shows raw actor codes (attribute values such as <option value> may).
      expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/ACT-\d{2}/);
      expect(html).toContain('Active Class Assignments (BR-017)');
    });

    it('renders integrated Department Head Workspace with mark batch moderation', () => {
      const html = renderToStaticMarkup(React.createElement(DepartmentHeadConsolePage));
      expect(html).toContain('Welcome back');
      // Visible text never shows raw actor codes (attribute values such as <option value> may).
      expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/ACT-\d{2}/);
      expect(html).toContain('Moderation Docket');
    });

    it('renders integrated Head of Grade Workspace with pastoral care & cohort metrics', () => {
      const html = renderToStaticMarkup(React.createElement(HeadOfGradeConsolePage));
      expect(html).toContain('Welcome back');
      // Visible text never shows raw actor codes (attribute values such as <option value> may).
      expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/ACT-\d{2}/);
      expect(html).toContain('Tier 2 Mark Approvals');
    });

    it('renders Student Learning Portal with report card and ID link', () => {
      const html = renderToStaticMarkup(React.createElement(StudentPortalPage));
      // SSR renders the empty authenticated state; no demo persona is embedded.
      expect(html).toContain('Welcome back');
      // Visible text never shows raw actor codes (attribute values such as <option value> may).
      expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/ACT-\d{2}/);
      expect(html).toContain('Student Self-Service Portals');
      expect(html).not.toContain('Kaleb');
    });

    it('renders Parent & Guardian Portal with verified child switcher', () => {
      const html = renderToStaticMarkup(React.createElement(ParentPortalPage));
      expect(html).toContain('Welcome back');
      // Visible text never shows raw actor codes (attribute values such as <option value> may).
      expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/ACT-\d{2}/);
      expect(html).toContain('Select Linked Child Dashboard');
    });

    it('renders IT Support Workspace with device telemetry and helpdesk queue', () => {
      const html = renderToStaticMarkup(React.createElement(ItSupportConsolePage));
      expect(html).toContain('Welcome back');
      // Visible text never shows raw actor codes (attribute values such as <option value> may).
      expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/ACT-\d{2}/);
      expect(html).toContain('IT Helpdesk &amp; Incident Queue');
    });

    it('exposes the School Board Executive Review console component', () => {
      // ZERO-MOCK: the board page renders quarterly figures only when the
      // authoritative API supplies them; SSR without live data is intentionally empty.
      expect(SchoolBoardConsolePage).toBeTypeOf('function');
    });

    it('renders Auditor & Inspector Console with statutory compliance checklist', () => {
      const html = renderToStaticMarkup(React.createElement(AuditorInspectorConsolePage));
      expect(html).toContain('Querying PostgreSQL immutable audit log and financial controls');
    });

    it('renders Public Applicant Portal with application tracker and uploads', () => {
      const html = renderToStaticMarkup(React.createElement(ApplicantDashboardPage));
      // No demo dossier is baked into the page; SSR shows the real loading state.
      expect(html).toContain('Loading official applicant dossier');
      expect(html).not.toContain('Robel Ermias Desta');
      expect(html).not.toContain('APP-2026-0842');
    });

    it('renders Unified Role Portal Hub and Sign-in page', () => {
      const hubHtml = renderToStaticMarkup(React.createElement(DashboardPortalHubPage));
      expect(hubHtml).toContain('Directing you to your authorized institutional workspace...');

      const loginHtml = renderToStaticMarkup(React.createElement(LoginPage));
      expect(loginHtml).toContain('MAFED ACADEMY');
      expect(loginHtml).toContain('Forgot Password?');
      expect(loginHtml).toContain('Show password');
      expect(loginHtml).not.toContain('Sign In to Workspace');
      expect(loginHtml).not.toContain('PostgreSQL');
      expect(loginHtml).not.toContain('HttpOnly');
      expect(loginHtml).not.toContain('Bole Bulbula');
      expect(loginHtml).not.toContain('Demonstration Role Switcher');
    });
  });

  describe('Interactive Modal Dialogs & Drawers', () => {
    it('renders MarkReviewModal for dual sign-off grade amendment', () => {
      const html = renderToStaticMarkup(
        React.createElement(MarkReviewModal, {
          isOpen: true,
          onClose: () => {},
          studentName: 'Dawit Alemu',
          studentId: 'STD-2024-0019',
          courseTitle: 'Grade 11 Chemistry',
          currentScore: 78,
          proposedScore: 84,
          onApproveAmendment: () => {},
        })
      );
      expect(html).toContain('Grade Amendment Determination (IC-05, IC-06)');
      expect(html).toContain('Dawit Alemu');
      expect(html).toContain('Locked Assessment Safeguard');
    });

    it('renders DisciplinaryCaseModal for pastoral inquiry', () => {
      const html = renderToStaticMarkup(
        React.createElement(DisciplinaryCaseModal, {
          isOpen: true,
          onClose: () => {},
          studentName: 'Yared Getachew',
          studentId: 'STD-2024-0088',
          section: '11-C',
          onRecordFinding: () => {},
        })
      );
      expect(html).toContain('Disciplinary Hearing &amp; Investigation (WF-17)');
      expect(html).toContain('Yared Getachew');
      expect(html).toContain('Disciplinary Determination Level');
    });

    it('renders PaymentReconciliationModal for bank slip processing', () => {
      const html = renderToStaticMarkup(
        React.createElement(PaymentReconciliationModal, {
          isOpen: true,
          onClose: () => {},
          studentName: 'Selamawit Tadesse',
          studentId: 'STD-2024-0042',
          invoiceNumber: 'INV-2026-0091',
          amountEtb: 4500.0,
          onReconcile: () => {},
        })
      );
      expect(html).toContain('Bank Deposit Slip Reconciliation (IC-13, MOD-10)');
      expect(html).toContain('Commercial Bank of Ethiopia (CBE)');
      expect(html).toContain('4,500.00');
    });
  });
});
