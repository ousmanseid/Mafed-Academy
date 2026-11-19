import { describe, expect, it } from 'vitest';
import { AlumniService } from '../src/communications/alumni.service.js';

describe('Alumni Relations Service (Task 2)', () => {
  const service = new AlumniService();

  it('provides public approved alumni directory data and events', async () => {
    const data = await service.getPublicAlumniData();
    expect(data.statistics).toBeDefined();
    expect(data.statistics.totalGraduatingCohorts).toBe(10);
    expect(data.stories.length).toBeGreaterThan(0);
    expect(data.events.length).toBeGreaterThan(0);
  });

  it('successfully registers an alumnus and sets status to PENDING_APPROVAL', async () => {
    const result = await service.registerAlumni({
      fullName: 'Abebe Kebede',
      graduationYear: 2020,
      formerGradeOrClass: 'Class of 2020 (Natural Science)',
      currentProfession: 'Civil Engineer',
      email: 'abebe.k@example.com',
      phone: '+251912345678',
      currentLocation: 'Addis Ababa',
      story: 'Great foundation at Mafed Academy.',
      consent: true,
    });

    expect(result.success).toBe(true);
    expect(result.status).toBe('PENDING_APPROVAL');
    expect(result.registrationId).toBeDefined();
  });

  it('rejects registration if consent is false', async () => {
    await expect(
      service.registerAlumni({
        fullName: 'Test Alum',
        graduationYear: 2021,
        formerGradeOrClass: 'Class of 2021',
        email: 'test@example.com',
        phone: '+251912345678',
        consent: false,
      }),
    ).rejects.toThrow('Consent');
  });
});
