/**
 * MAFED Academy SMIS — Sample Operational Data Definitions
 * Seeds realistic 2026/2027 campaigns, fee versions, and operational records.
 */

export const SEED_ACADEMIC_YEAR = {
  code: '2026-2027',
  name: 'Academic Year 2026/2027 (2019 E.C.)',
  startDate: new Date('2026-09-01'),
  endDate: new Date('2027-06-30'),
  isCurrent: true,
  status: 'Active',
};

export const SEED_TERMS = [
  { name: 'Semester 1', sequenceNo: 1, startDate: new Date('2026-09-01'), endDate: new Date('2027-01-31') },
  { name: 'Semester 2', sequenceNo: 2, startDate: new Date('2027-02-01'), endDate: new Date('2027-06-30') },
];

export const SEED_CAMPAIGN = {
  name: 'Academic Year 2026/2027 Regular Admission Campaign',
  opensAt: new Date('2026-05-01T08:00:00Z'),
  closesAt: new Date('2026-08-15T18:00:00Z'),
  allowGrade9Transfer: false, // TBD-01: G9 transfer blocked by default
  applicationFeeRequired: true, // TBD-03: Mandatory app fee
  status: 'Active',
};

export const SEED_FEE_VERSION = {
  name: 'Approved Fee Schedule 2026/2027 (ETB)',
  currency: 'ETB',
  periodCount: 10, // BR-026 10 periods
  status: 'Active',
  effectiveFrom: new Date('2026-09-01'),
  items: [
    { category: 'Application', amountEtb: 500.00, isRecurringPeriodized: false },
    { category: 'Enrollment', amountEtb: 3000.00, isRecurringPeriodized: false },
    { category: 'Educational', amountEtb: 3500.00, isRecurringPeriodized: true }, // Monthly tuition: 3,500 ETB
    { category: 'Reinforcement', amountEtb: 500.00, isRecurringPeriodized: true }, // Tutorial/Reinforcement
  ],
};
