import { SCHOOL_NAME, SCHOOL_PHONE } from './school-contact';

/** The school's round ink stamp: crest, name and phone number. Drawn in `assets/mafed-stamp.html`. */
export const SCHOOL_STAMP_SRC = '/images/mafed-stamp.png';
export const SCHOOL_STAMP_ALT = `Stamp of ${SCHOOL_NAME}, phone ${SCHOOL_PHONE}`;
/** Strong enough to be clear, light enough to read the writing under it. */
export const SCHOOL_STAMP_OPACITY = 0.34;

/** The stamp inside a file that is opened without the website. */
export async function schoolStampDataUrl(): Promise<string> {
  const res = await fetch(SCHOOL_STAMP_SRC);
  if (!res.ok) throw new Error('The stamp could not be read.');
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('The stamp could not be read.'));
    reader.readAsDataURL(blob);
  });
}
