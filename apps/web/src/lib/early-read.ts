/**
 * Reads started by the page's own HTML, before any of its code has arrived.
 *
 * A signed-in page used to ask who is signed in only after its code was downloaded and started: on a phone that is a
 * full extra wait before anything can be shown. A one-line script in the HTML now sends that request (and the page's
 * first data request) at once, and the code picks the answers up here. Nothing is decided in the script: the server
 * authorises every read by the session cookie as always, and an answer is used once and only for a few seconds.
 */
type EarlyReads = { at: number; reads: Record<string, Promise<Response>> };
const MAX_AGE_MS = 10_000;

const holder = () => window as Window & { __mafedEarly?: EarlyReads };

/** The script for `urls`; with `signedInOnly` it does nothing in a browser where nobody is signed in. */
export function earlyReadScript(urls: string[], signedInOnly: boolean): string {
  const guard = signedInOnly ? "if(!localStorage.getItem('mafed_user_session'))return;" : '';
  const list = JSON.stringify(urls).replace(/</g, '\\u003c');
  return `(function(){try{${guard}var r={};${list}.forEach(function(u){var p=fetch(u,{credentials:'include',cache:'no-store'});p.catch(function(){});r[u]=p});window.__mafedEarly={at:Date.now(),reads:r}}catch(e){}})()`;
}

/** The answer to `url` that is already on its way, once; undefined when there is none and it must be asked for. */
export function takeEarlyRead(url: string): Promise<Response> | undefined {
  if (typeof window === 'undefined') return undefined;
  const early = holder().__mafedEarly;
  const read = early?.reads[url];
  if (!early || !read) return undefined;
  delete early.reads[url];
  return Date.now() - early.at <= MAX_AGE_MS ? read : undefined;
}

/** Forgets every answer on its way: after signing in, signing out or saving something. */
export function dropEarlyReads(): void {
  if (typeof window !== 'undefined') delete holder().__mafedEarly;
}
