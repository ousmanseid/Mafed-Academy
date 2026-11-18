/**
 * MAFED Academy SMIS — Ethiopian Calendar & Date Converter
 * Requirements:
 * - D-49: Dual Gregorian & Ethiopic calendar presentation for parents and students.
 * - TC-093: Localisation precision in Africa/Addis_Ababa (UTC+3).
 */

export interface EthiopicDate {
  year: number;
  month: number; // 1 to 13
  day: number; // 1 to 30 (1 to 5 or 6 for month 13 Pagume)
  monthNameEn: string;
  monthNameAm: string;
}

export const ETHIOPIC_MONTHS = [
  { no: 1, en: 'Meskerem', am: 'መስከረም' },
  { no: 2, en: 'Tikimt', am: 'ጥቅምት' },
  { no: 3, en: 'Hidar', am: 'ኅዳር' },
  { no: 4, en: 'Tahsas', am: 'ታኅሣሥ' },
  { no: 5, en: 'Tir', am: 'ጥር' },
  { no: 6, en: 'Yakatit', am: 'የካቲት' },
  { no: 7, en: 'Megabit', am: 'መጋቢት' },
  { no: 8, en: 'Miyazya', am: 'ሚያዝያ' },
  { no: 9, en: 'Ginbot', am: 'ግንቦት' },
  { no: 10, en: 'Sene', am: 'ሰኔ' },
  { no: 11, en: 'Hamle', am: 'ሐምሌ' },
  { no: 12, en: 'Nehase', am: 'ነሐሴ' },
  { no: 13, en: 'Pagume', am: 'ጳጉሜ' },
] as const;

// Julian Day Number (JDN) based astronomical calendar conversion algorithm
function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  );
}

function jdnToGregorian(jdn: number): { year: number; month: number; day: number } {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);

  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = 100 * b + d - 4800 + Math.floor(m / 10);

  return { year, month, day };
}

// Ethiopic epoch JDN: August 29, 8 CE (Gregorian) = JDN 1723856
const ETHIOPIC_EPOCH_JDN = 1723856;

function jdnToEthiopic(jdn: number): EthiopicDate {
  const r = (jdn - ETHIOPIC_EPOCH_JDN) % 1461;
  const n = (r % 365) + 365 * Math.floor(r / 1460);

  const year = 4 * Math.floor((jdn - ETHIOPIC_EPOCH_JDN) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460);
  const month = Math.floor(n / 30) + 1;
  const day = (n % 30) + 1;

  const monthInfo = ETHIOPIC_MONTHS[month - 1] || ETHIOPIC_MONTHS[12]!;

  return {
    year,
    month,
    day,
    monthNameEn: monthInfo.en,
    monthNameAm: monthInfo.am,
  };
}

function ethiopicToJdn(year: number, month: number, day: number): number {
  return ETHIOPIC_EPOCH_JDN + 365 * (year - 1) + Math.floor(year / 4) + 30 * (month - 1) + day - 1;
}

export class EthiopianCalendar {
  public static fromGregorianDate(date: Date): EthiopicDate {
    // Offset for Africa/Addis_Ababa (UTC+3)
    const utcMs = date.getTime();
    const eatMs = utcMs + 3 * 60 * 60 * 1000;
    const eatDate = new Date(eatMs);

    const year = eatDate.getUTCFullYear();
    const month = eatDate.getUTCMonth() + 1;
    const day = eatDate.getUTCDate();

    const jdn = gregorianToJdn(year, month, day);
    return jdnToEthiopic(jdn);
  }

  public static toGregorianDate(year: number, month: number, day: number): Date {
    const jdn = ethiopicToJdn(year, month, day);
    const { year: gYear, month: gMonth, day: gDay } = jdnToGregorian(jdn);
    // Return Date object set to UTC midnight
    return new Date(Date.UTC(gYear, gMonth - 1, gDay, 0, 0, 0));
  }

  public static formatDual(date: Date, options?: { locale?: 'en' | 'am' }): string {
    const ethiopic = this.fromGregorianDate(date);
    const gYear = date.getUTCFullYear();
    const gMonth = (date.getUTCMonth() + 1).toString().padStart(2, '0');
    const gDay = date.getUTCDate().toString().padStart(2, '0');
    const gStr = `${gYear}-${gMonth}-${gDay}`;

    const monthStr = options?.locale === 'am' ? ethiopic.monthNameAm : ethiopic.monthNameEn;
    const ethStr = `${monthStr} ${ethiopic.day}, ${ethiopic.year}`;

    return `${gStr} (${ethStr})`;
  }
}
