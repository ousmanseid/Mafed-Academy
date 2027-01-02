import { loadWords, withCorrections, type Language, type Words } from '../languages';
import { getBackendApiBaseUrl } from './api-proxy';

const KEEP_MS = 60_000;
const RETRY_MS = 10_000;
const WAIT_MS = 900;
const kept = new Map<Language, { words: Words; until: number }>();
const asking = new Map<Language, Promise<Words>>();

/**
 * The words of a language with the school's corrections, for the server-drawn pages. Asked again
 * after a minute, so a correction is seen by then; without an answer of the API the words known so far are used.
 */
export async function readWords(language: Language): Promise<Words | null> {
  const file = await loadWords(language);
  if (!file) return null;
  const have = kept.get(language);
  if (have && have.until > Date.now()) return have.words;
  let question = asking.get(language);
  if (!question) {
    question = ask(language, file, have?.words).finally(() => asking.delete(language));
    asking.set(language, question);
  }
  return question;
}

async function ask(language: Language, file: Words, before: Words | undefined): Promise<Words> {
  let words = before ?? file;
  let keep = RETRY_MS;
  try {
    const res = await fetch(`${getBackendApiBaseUrl()}/translations/${language}`, { cache: 'no-store', signal: AbortSignal.timeout(WAIT_MS) });
    if (res.ok) {
      words = withCorrections(file, (await res.json())?.corrections);
      keep = KEEP_MS;
    }
  } catch {
    // The file is complete by itself.
  }
  kept.set(language, { words, until: Date.now() + keep });
  return words;
}
