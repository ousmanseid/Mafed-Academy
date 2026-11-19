/**
 * MAFED Academy SMIS — Deterministic Ethiopian Personas & Synthetic Seed Dictionary
 * Policy D-62: Realistic Ethiopian synthetic personas for staging and development.
 * Never commit real personal data (SC-30).
 */

export interface SeedPersona {
  code: string;
  firstName: string;
  middleName: string;
  lastName: string;
  gender: 'MALE' | 'FEMALE';
  dateOfBirth: string;
  phone: string;
  email: string;
  addressSubcity: string;
  roleCode: string;
  username: string;
}

export const ETHIOPIAN_FIRST_NAMES_MALE = [
  'Abebe', 'Dawit', 'Samuel', 'Biruk', 'Eyob', 'Fikru', 'Habtamu', 'Kaleb', 'Nebiyou', 'Tariku',
  'Yared', 'Zenebe', 'Yohannes', 'Mulugeta', 'Tewodros', 'Ermias', 'Robel', 'Henok', 'Girma', 'Kassahun'
];

export const ETHIOPIAN_FIRST_NAMES_FEMALE = [
  'Meseret', 'Hanna', 'Almaz', 'Bethlehem', 'Chaltu', 'Genet', 'Lemlem', 'Meron', 'Rahel', 'Selam',
  'Tigist', 'Frehiwot', 'Hiwot', 'Kalkidan', 'Marta', 'Ruth', 'Samrawit', 'Tsion', 'Wubet', 'Yemisrach'
];

export const ETHIOPIAN_PATRONYMIC_NAMES = [
  'Bekele', 'Tadesse', 'Alemu', 'Kebede', 'Haile', 'Desta', 'Worku', 'Mekonnen', 'Tesfaye', 'Berhanu',
  'Girma', 'Kassa', 'Molla', 'Mengistu', 'Abebe', 'Feyissa', 'Negash', 'Seyoum', 'Wondimu', 'Assefa'
];

export const ADDIS_ABABA_SUBCITIES = [
  'Bole', 'Kirkos', 'Yeka', 'Arada', 'Gulele', 'Lideta', 'Nifas Silk-Lafto', 'Kolfe Keranio', 'Akaky Kaliti'
];

// 16 Authoritative Human Anchor Personas (ACT-01..ACT-15)
export const CORE_SEED_PERSONAS: SeedPersona[] = [
  {
    code: 'STAFF-001',
    firstName: 'Dawit',
    middleName: 'Tadesse',
    lastName: 'Bekele',
    gender: 'MALE',
    dateOfBirth: '1985-04-12',
    phone: '+251911223344',
    email: 'superadmin@mafed.edu.et',
    addressSubcity: 'Bole',
    roleCode: 'ACT-01',
    username: 'superadmin',
  },
  {
    code: 'STAFF-002',
    firstName: 'Almaz',
    middleName: 'Kebede',
    lastName: 'Alemu',
    gender: 'FEMALE',
    dateOfBirth: '1988-09-20',
    phone: '+251911334455',
    email: 'admin@mafed.edu.et',
    addressSubcity: 'Yeka',
    roleCode: 'ACT-02',
    username: 'admin.almaz',
  },
  {
    code: 'STAFF-003',
    firstName: 'Dr. Girma',
    middleName: 'Haile',
    lastName: 'Mekonnen',
    gender: 'MALE',
    dateOfBirth: '1975-01-15',
    phone: '+251911445566',
    email: 'director@mafed.edu.et',
    addressSubcity: 'Kirkos',
    roleCode: 'ACT-03',
    username: 'director.girma',
  },
  {
    code: 'STAFF-004',
    firstName: 'Meseret',
    middleName: 'Berhanu',
    lastName: 'Kassa',
    gender: 'FEMALE',
    dateOfBirth: '1982-06-18',
    phone: '+251911556677',
    email: 'registrar@mafed.edu.et',
    addressSubcity: 'Arada',
    roleCode: 'ACT-04',
    username: 'registrar.meseret',
  },
  {
    code: 'STAFF-005',
    firstName: 'Biruk',
    middleName: 'Worku',
    lastName: 'Tesfaye',
    gender: 'MALE',
    dateOfBirth: '1990-11-05',
    phone: '+251911667788',
    email: 'admissions@mafed.edu.et',
    addressSubcity: 'Bole',
    roleCode: 'ACT-05',
    username: 'admissions.biruk',
  },
  {
    code: 'STAFF-006',
    firstName: 'Selam',
    middleName: 'Desta',
    lastName: 'Girma',
    gender: 'FEMALE',
    dateOfBirth: '1987-03-25',
    phone: '+251911778899',
    email: 'hr@mafed.edu.et',
    addressSubcity: 'Yeka',
    roleCode: 'ACT-06',
    username: 'hr.selam',
  },
  {
    code: 'STAFF-007',
    firstName: 'Yared',
    middleName: 'Molla',
    lastName: 'Seyoum',
    gender: 'MALE',
    dateOfBirth: '1983-08-30',
    phone: '+251911889900',
    email: 'accountant@mafed.edu.et',
    addressSubcity: 'Kirkos',
    roleCode: 'ACT-07',
    username: 'accountant.yared',
  },
  {
    code: 'TEACH-001',
    firstName: 'Hanna',
    middleName: 'Girma',
    lastName: 'Wondimu',
    gender: 'FEMALE',
    dateOfBirth: '1992-02-14',
    phone: '+251922112233',
    email: 'hanna.girma@mafed.edu.et',
    addressSubcity: 'Gulele',
    roleCode: 'ACT-08',
    username: 'teacher.hanna',
  },
  {
    code: 'TEACH-002',
    firstName: 'Samuel',
    middleName: 'Assefa',
    lastName: 'Bekele',
    gender: 'MALE',
    dateOfBirth: '1986-10-10',
    phone: '+251922223344',
    email: 'samuel.assefa@mafed.edu.et',
    addressSubcity: 'Bole',
    roleCode: 'ACT-08', // Also Appointed Dept Head (ACT-09)
    username: 'teacher.samuel',
  },
  {
    code: 'TEACH-003',
    firstName: 'Bethlehem',
    middleName: 'Negash',
    lastName: 'Tadesse',
    gender: 'FEMALE',
    dateOfBirth: '1989-05-19',
    phone: '+251922334455',
    email: 'bethlehem.negash@mafed.edu.et',
    addressSubcity: 'Yeka',
    roleCode: 'ACT-08', // Also Appointed Head of Grade (ACT-10)
    username: 'teacher.bethlehem',
  },
  {
    code: 'STU-001',
    firstName: 'Kaleb',
    middleName: 'Fikru',
    lastName: 'Alemu',
    gender: 'MALE',
    dateOfBirth: '2009-07-22',
    phone: '+251933112233',
    email: 'kaleb.fikru@student.mafed.edu.et',
    addressSubcity: 'Bole',
    roleCode: 'ACT-11',
    username: 'student.kaleb',
  },
  {
    code: 'PRNT-001',
    firstName: 'Fikru',
    middleName: 'Alemu',
    lastName: 'Haile',
    gender: 'MALE',
    dateOfBirth: '1978-12-04',
    phone: '+251911998877',
    email: 'fikru.alemu@parent.mafed.edu.et',
    addressSubcity: 'Bole',
    roleCode: 'ACT-12',
    username: 'parent.fikru',
  },
  {
    code: 'STAFF-008',
    firstName: 'Henok',
    middleName: 'Mulugeta',
    lastName: 'Desta',
    gender: 'MALE',
    dateOfBirth: '1995-04-18',
    phone: '+251922445566',
    email: 'itsupport@mafed.edu.et',
    addressSubcity: 'Arada',
    roleCode: 'ACT-14',
    username: 'itsupport.henok',
  },
  {
    code: 'BOARD-001',
    firstName: 'Ato Kassahun',
    middleName: 'Tewodros',
    lastName: 'Mengistu',
    gender: 'MALE',
    dateOfBirth: '1965-08-08',
    phone: '+251911001122',
    email: 'board.kassahun@mafed.edu.et',
    addressSubcity: 'Kirkos',
    roleCode: 'ACT-15',
    username: 'board.kassahun',
  },
];
