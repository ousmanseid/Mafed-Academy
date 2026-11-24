import { describe, it, expect, beforeEach } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { workflowEngine } from '../src/lib/server/workflow-engine';

describe('Super Admin & Actor Management E2E Integration Suite', () => {
  beforeEach(() => {
    workflowEngine.ensureFreshState();
  });

  it('1. Verifies the permanent Super Admin account exists in the database and is protected', () => {
    const superAdmin = workflowEngine.getActorById('act-super-admin-01');
    expect(superAdmin).toBeDefined();
    expect(superAdmin?.username).toBe('superadmin');
    expect(superAdmin?.email).toBe('superadmin@mafed.edu.et');
    expect(superAdmin?.actorCode).toBe(ActorCode.ACT_01);
    expect(superAdmin?.roleTitle).toBe('Super Administrator');
    expect(superAdmin?.isProtected).toBe(true);
    expect(superAdmin?.status).toBe('ACTIVE');

    // Attempting to delete Super Admin must throw an error
    expect(() => workflowEngine.deleteActor('act-super-admin-01')).toThrow(
      /protected and cannot be deleted/
    );

    // Attempting to deactivate Super Admin must throw an error
    expect(() => workflowEngine.updateActor('act-super-admin-01', { status: 'INACTIVE' })).toThrow(
      /cannot be deactivated/
    );
  });

  it('2. Authenticates Super Admin and routes to /admin/super', () => {
    const auth = workflowEngine.authenticate('superadmin', 'Mafed@SuperAdmin2026!');
    expect(auth.success).toBe(true);
    expect(auth.user).toBeDefined();
    expect(auth.user?.username).toBe('superadmin');
    expect(auth.user?.actorCode).toBe(ActorCode.ACT_01);
    expect(auth.user?.dashboardUrl).toBe('/admin/super');
  });

  it('3. Super Admin creates institutional staff actors with distinct roles', () => {
    // Create Chief Registrar
    const regResult = workflowEngine.createActor({
      actorCode: ActorCode.ACT_04,
      roleTitle: 'Chief Registrar',
      fullName: 'E2E Test Registrar',
      username: 'e2e.registrar',
      email: 'registrar.e2e@mafed.edu.et',
      phone: '+251911111111',
      department: 'Office of the Registrar',
      password: 'Mafed@Registrar2026!',
      createdBy: 'System Super Administrator (ACT-01)',
    });
    expect(regResult.actor).toBeDefined();
    expect(regResult.actor.username).toBe('e2e.registrar');
    expect(regResult.actor.status).toBe('ACTIVE');

    // Create Finance Officer
    const finResult = workflowEngine.createActor({
      actorCode: ActorCode.ACT_07,
      roleTitle: 'Finance Officer',
      fullName: 'E2E Test Finance',
      username: 'e2e.finance',
      email: 'finance.e2e@mafed.edu.et',
      phone: '+251922222222',
      department: 'Finance & Treasury',
      password: 'Mafed@Finance2026!',
      createdBy: 'System Super Administrator (ACT-01)',
    });
    expect(finResult.actor).toBeDefined();
    expect(finResult.actor.username).toBe('e2e.finance');
    expect(finResult.actor.status).toBe('ACTIVE');

    // Create Subject Teacher
    const teachResult = workflowEngine.createActor({
      actorCode: ActorCode.ACT_08,
      roleTitle: 'Subject Teacher',
      fullName: 'E2E Test Teacher',
      username: 'e2e.teacher',
      email: 'teacher.e2e@mafed.edu.et',
      phone: '+251933333333',
      department: 'Mathematics Faculty',
      password: 'Mafed@Teacher2026!',
      createdBy: 'System Super Administrator (ACT-01)',
    });
    expect(teachResult.actor).toBeDefined();
    expect(teachResult.actor.username).toBe('e2e.teacher');

    // Create Department Head
    const deptResult = workflowEngine.createActor({
      actorCode: ActorCode.ACT_09,
      roleTitle: 'Department Head',
      fullName: 'E2E Test DeptHead',
      username: 'e2e.depthead',
      email: 'depthead.e2e@mafed.edu.et',
      phone: '+251944444444',
      department: 'Sciences Department',
      password: 'Mafed@DeptHead2026!',
      createdBy: 'System Super Administrator (ACT-01)',
    });
    expect(deptResult.actor).toBeDefined();
    expect(deptResult.actor.username).toBe('e2e.depthead');
  });

  it('4. Authenticates all newly created actors into their respective role dashboards', () => {
    // Registrar
    const regAuth = workflowEngine.authenticate('e2e.registrar', 'Mafed@Registrar2026!');
    expect(regAuth.success).toBe(true);
    expect(regAuth.user?.actorCode).toBe(ActorCode.ACT_04);
    expect(regAuth.user?.dashboardUrl).toBe('/registrar');

    // Finance Officer
    const finAuth = workflowEngine.authenticate('e2e.finance', 'Mafed@Finance2026!');
    expect(finAuth.success).toBe(true);
    expect(finAuth.user?.actorCode).toBe(ActorCode.ACT_07);
    expect(finAuth.user?.dashboardUrl).toBe('/finance');

    // Teacher
    const teachAuth = workflowEngine.authenticate('e2e.teacher', 'Mafed@Teacher2026!');
    expect(teachAuth.success).toBe(true);
    expect(teachAuth.user?.actorCode).toBe(ActorCode.ACT_08);
    expect(teachAuth.user?.dashboardUrl).toBe('/teacher');

    // Department Head
    const deptAuth = workflowEngine.authenticate('e2e.depthead', 'Mafed@DeptHead2026!');
    expect(deptAuth.success).toBe(true);
    expect(deptAuth.user?.actorCode).toBe(ActorCode.ACT_09);
    expect(deptAuth.user?.dashboardUrl).toBe('/department-head');
  });

  it('5. Enforces account deactivation and reactivation access controls', () => {
    const teacher = workflowEngine.getActorById('e2e.teacher');
    expect(teacher).toBeDefined();

    // Deactivate teacher
    workflowEngine.updateActor(teacher!.id, { status: 'INACTIVE' });
    const inactiveAuth = workflowEngine.authenticate('e2e.teacher', 'Mafed@Teacher2026!');
    expect(inactiveAuth.success).toBe(false);
    expect(inactiveAuth.error).toContain('deactivated');

    // Reactivate teacher
    workflowEngine.updateActor(teacher!.id, { status: 'ACTIVE' });
    const activeAuth = workflowEngine.authenticate('e2e.teacher', 'Mafed@Teacher2026!');
    expect(activeAuth.success).toBe(true);
    expect(activeAuth.user?.username).toBe('e2e.teacher');
  });

  it('6. Super Admin resets actor password and verifies new credential login', () => {
    const fin = workflowEngine.getActorById('e2e.finance');
    expect(fin).toBeDefined();

    // Reset password to a new value
    const resetResult = workflowEngine.resetActorPassword(fin!.id, 'Mafed@NewFinance2026Pass!');
    expect(resetResult.temporaryPassword).toBe('Mafed@NewFinance2026Pass!');

    // Old password must fail
    const oldAuth = workflowEngine.authenticate('e2e.finance', 'Mafed@Finance2026!');
    expect(oldAuth.success).toBe(false);

    // New password must succeed
    const newAuth = workflowEngine.authenticate('e2e.finance', 'Mafed@NewFinance2026Pass!');
    expect(newAuth.success).toBe(true);
    expect(newAuth.user?.username).toBe('e2e.finance');
  });

  it('7. Deletes an actor account and confirms audit logging', () => {
    const dept = workflowEngine.getActorById('e2e.depthead');
    expect(dept).toBeDefined();

    workflowEngine.deleteActor(dept!.id, 'Super Administrator');
    const lookup = workflowEngine.getActorById('e2e.depthead');
    expect(lookup).toBeUndefined();

    // Login must fail
    const deletedAuth = workflowEngine.authenticate('e2e.depthead', 'Mafed@DeptHead2026!');
    expect(deletedAuth.success).toBe(false);

    // Audit log must reflect deletion
    const auditLogs = workflowEngine.getAuditLogs({ action: 'SUPER_ADMIN_DELETE_ACTOR' });
    expect(auditLogs.length).toBeGreaterThanOrEqual(1);
  });

  it('8. Verifies student authentication operates in parallel with staff actors', () => {
    // Register student Anwar
    const studentReg = workflowEngine.registrarDirectRegisterStudent({
      category: 'BRAND_NEW',
      studentFullName: 'Anwar Seid Unique',
      gender: 'MALE',
      dateOfBirth: '2010-01-01',
      guardianFullName: 'Guardian Anwar',
      guardianPhone: '+251911999888',
      guardianEmail: 'anwar.unique@example.com',
      academicYear: '2017 E.C. (2026/2027)',
      targetGrade: 'Grade 10',
      targetSection: 'Section 10-A',
      paymentOption: 'PAID',
      registrarName: 'Meseret Berhanu Kassa (ACT-04)',
    });

    const anwarAuth = workflowEngine.authenticate(studentReg.accountUsername, studentReg.temporaryPassword);
    expect(anwarAuth.success).toBe(true);
    expect(anwarAuth.user?.actorCode).toBe(ActorCode.ACT_11);
    expect(anwarAuth.user?.dashboardUrl).toBe('/student');
  });

  it('9. Rejects duplicate actor registration attempts', () => {
    expect(() =>
      workflowEngine.createActor({
        actorCode: ActorCode.ACT_04,
        roleTitle: 'Registrar Duplicate',
        fullName: 'Duplicate Registrar',
        username: 'superadmin', // duplicate username
        email: 'unique@mafed.edu.et',
        phone: '+251900000000',
      })
    ).toThrow(/already exists/);
  });
});
