import { describe, it, expect } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { REQUIRED_ACTORS_KEY, REQUIRE_ACTIVE_APPOINTMENT_KEY } from '../../src/auth/decorators/auth.decorators.js';
import { SmisAuthzGuard } from '../../src/auth/guards/smis-authz.guard.js';
import { HrController } from '../../src/staff/hr.controller.js';
import { AcademicOperationsController } from '../../src/academic-ops/academic-ops.controller.js';
import { DirectorOpsController } from '../../src/director-ops/director-ops.controller.js';
import { ItSupportController } from '../../src/it-support/it-support.controller.js';
import { KelemeController } from '../../src/keleme/keleme.controller.js';

describe('Stage 6 Consolidated Security & RBAC Regression Suite (Halid Scope)', () => {
  it('enforces SmisAuthzGuard across all Halid authenticated controllers and Keleme doc governance', () => {
    for (const Ctrl of [
      HrController,
      AcademicOperationsController,
      DirectorOpsController,
      ItSupportController,
    ]) {
      const guards = Reflect.getMetadata(GUARDS_METADATA, Ctrl) || [];
      expect(guards).toContain(SmisAuthzGuard);
    }

    for (const methodName of [
      'listAllDocumentsForGovernance',
      'createDocument',
      'approveDocument',
      'retireDocument',
    ]) {
      const methodGuards =
        Reflect.getMetadata(GUARDS_METADATA, (KelemeController.prototype as any)[methodName]) || [];
      expect(methodGuards).toContain(SmisAuthzGuard);
    }
  });

  it('enforces BR-021 & WF-13 exclusive Director/HR workflow authority boundaries', () => {
    const dirActors = Reflect.getMetadata(REQUIRED_ACTORS_KEY, DirectorOpsController);
    expect(dirActors).toEqual([ActorCode.ACT_03]);

    const hrOverviewActors = Reflect.getMetadata(
      REQUIRED_ACTORS_KEY,
      HrController.prototype.getOverview,
    );
    expect(hrOverviewActors).toContain(ActorCode.ACT_06);
    expect(hrOverviewActors).not.toContain(ActorCode.ACT_08);

    const hrDirectorDecisionActors = Reflect.getMetadata(
      REQUIRED_ACTORS_KEY,
      HrController.prototype.directorDecision,
    );
    expect(hrDirectorDecisionActors).toContain(ActorCode.ACT_03);
    expect(hrDirectorDecisionActors).not.toContain(ActorCode.ACT_06);
  });

  it('enforces integrated Dept Head (ACT-09) & Head of Grade (ACT-10) endpoints & appointment boundaries inside AcademicOperationsController', () => {
    const deptActors = Reflect.getMetadata(
      REQUIRED_ACTORS_KEY,
      AcademicOperationsController.prototype.getDeptOverview,
    );
    expect(deptActors).toEqual([ActorCode.ACT_09]);
    expect(
      Reflect.getMetadata(REQUIRE_ACTIVE_APPOINTMENT_KEY, AcademicOperationsController.prototype.getDeptOverview),
    ).toBe('DepartmentHead');

    const gradeActors = Reflect.getMetadata(
      REQUIRED_ACTORS_KEY,
      AcademicOperationsController.prototype.getGradeOverview,
    );
    expect(gradeActors).toEqual([ActorCode.ACT_10]);
    expect(
      Reflect.getMetadata(REQUIRE_ACTIVE_APPOINTMENT_KEY, AcademicOperationsController.prototype.getGradeOverview),
    ).toBe('HeadOfGrade');

    const teacherActors = Reflect.getMetadata(
      REQUIRED_ACTORS_KEY,
      AcademicOperationsController.prototype.getTeacherOverview,
    );
    expect(teacherActors).toEqual(expect.arrayContaining([ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10]));
  });

  it('enforces strict ACT-14 IT Support scoping on recovery & infrastructure routes', () => {
    const recoveryActors = Reflect.getMetadata(
      REQUIRED_ACTORS_KEY,
      ItSupportController.prototype.issueRecovery,
    );
    expect(recoveryActors).toContain(ActorCode.ACT_14);
    expect(recoveryActors).not.toContain(ActorCode.ACT_08);
    expect(recoveryActors).not.toContain(ActorCode.ACT_06);
  });
});
