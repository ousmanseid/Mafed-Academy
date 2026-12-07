import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { ActorCode } from '@mafed/shared';
import { REQUIRED_ACTORS_KEY } from '../../src/auth/decorators/auth.decorators.js';
import { RegistrarWorkflowController } from '../../src/portals/enrollment-workflow.controller.js';

const actorsOf = (handler: keyof RegistrarWorkflowController): string[] =>
  Reflect.getMetadata(REQUIRED_ACTORS_KEY, RegistrarWorkflowController.prototype[handler] as object) ?? [];

describe('GET /registrar/students (whole-school roster with contact PII)', () => {
  it('is limited to the registrar office and leadership', () => {
    expect([...actorsOf('listStudents')].sort()).toEqual(
      [ActorCode.ACT_01, ActorCode.ACT_02, ActorCode.ACT_03, ActorCode.ACT_04].sort(),
    );
  });

  it('is not readable by teachers, department heads or heads of grade', () => {
    for (const teaching of [ActorCode.ACT_08, ActorCode.ACT_09, ActorCode.ACT_10]) {
      expect(actorsOf('listStudents')).not.toContain(teaching);
    }
  });

  it('matches the registrar enrollment queue it shares a service call with', () => {
    expect([...actorsOf('listStudents')].sort()).toEqual([...actorsOf('getEnrollments')].sort());
  });
});
