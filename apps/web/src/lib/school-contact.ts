/**
 * The school's public contact identity, in one place for the whole web app. Set NEXT_PUBLIC_SCHOOL_EMAIL to
 * change it (keep it equal to the API's SMTP_FROM_EMAIL); personal addresses of users never come from here.
 */
export const SCHOOL_NAME = 'Mafed Academy';
export const SCHOOL_EMAIL = (process.env.NEXT_PUBLIC_SCHOOL_EMAIL || '').trim() || 'mafedacademyteam@gmail.com';
export const SCHOOL_EMAIL_MAILTO = `mailto:${SCHOOL_EMAIL}`;
export const SCHOOL_ADDRESS = 'Bole Bulbula, Addis Ababa, Ethiopia';
export const SCHOOL_PHONE = '+251 912 344 908';
export const SCHOOL_PHONE_TEL = `tel:${SCHOOL_PHONE.replace(/\s/g, '')}`;
