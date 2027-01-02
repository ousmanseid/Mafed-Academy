'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { apiErrorMessage } from '@/components/profile/profile-model';
import { LANGUAGES, loadWords, type Language, type Words } from '@/lib/languages';
import { toast } from '@/lib/toast';

const PAGE_SIZE = 20;
const CHOICES = LANGUAGES.filter(({ code }) => code !== 'en');
/** "~Grade {0#}" is how a pattern is kept; people read "Grade {0}". */
const readable = (english: string) => english.replace(/^~/, '').replace(/#\}/g, '}');

/** The school corrects the words of the student, parent and sign-in pages here. Nothing needs installing afterwards. */
export default function TranslationsPage() {
  const [language, setLanguage] = useState<Language>(CHOICES[0]!.code);
  const [words, setWords] = useState<Words>({});
  const [corrections, setCorrections] = useState<Words>({});
  const [search, setSearch] = useState('');
  const [onlyCorrected, setOnlyCorrected] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(null);
    Promise.all([loadWords(language), fetch(`/api/v1/translations/${language}`, { cache: 'no-store' })])
      .then(async ([file, res]) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(apiErrorMessage(body, 'The corrections could not be loaded.'));
        if (!current) return;
        setWords(file ?? {});
        setCorrections(body?.corrections ?? {});
      })
      .catch((err: Error) => current && setError(err.message || 'The corrections could not be loaded.'))
      .finally(() => current && setLoading(false));
    return () => { current = false; };
  }, [language]);

  const found = useMemo(() => {
    const wanted = search.trim().toLowerCase();
    return Object.keys(words).filter((english) =>
      (!onlyCorrected || corrections[english] !== undefined) &&
      (!wanted || [readable(english), words[english], corrections[english]].some((text) => text?.toLowerCase().includes(wanted))));
  }, [words, corrections, search, onlyCorrected]);
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const shownPage = Math.min(page, pages);

  const save = useCallback(async (english: string, text: string) => {
    const res = await fetch(`/api/v1/translations/${language}`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ english, text }),
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error(apiErrorMessage(body, 'The translation could not be saved.'));
    setCorrections((before) => {
      const { [english]: _, ...rest } = before;
      return text.trim() ? { ...rest, [english]: text } : rest;
    });
  }, [language]);

  const field = 'h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm';
  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-slate-900">Translations</h1>
        <p className="mt-1 text-sm text-slate-600">Words of the sign-in, student and parent pages. Families see a correction within a minute.</p>
      </div>
      <Card className="space-y-4 border-stitch-border bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Language" value={language} onChange={(e) => { setLanguage(e.target.value as Language); setPage(1); }} className={field}>
            {CHOICES.map(({ code, english, name }) => <option key={code} value={code}>{english === name ? name : `${english} (${name})`}</option>)}
          </select>
          <input type="search" aria-label="Search" placeholder="English or translated text" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className={`${field} min-w-0 flex-1 basis-56`} />
          <label className="flex min-h-10 items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={onlyCorrected} onChange={(e) => { setOnlyCorrected(e.target.checked); setPage(1); }} />
            Corrected only ({Object.keys(corrections).length})
          </label>
        </div>
        <p className="text-xs text-slate-600">Keep {'{0}'} and {'{1}'} in the text: Mafed fills in a name, a number or an amount there.</p>

        {error ? (
          <p role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"><AlertTriangle className="h-4 w-4 shrink-0" /> {error}</p>
        ) : loading ? (
          <p role="status" className="py-8 text-center text-sm text-slate-600">Loading…</p>
        ) : found.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-600">Nothing matches.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {found.slice((shownPage - 1) * PAGE_SIZE, shownPage * PAGE_SIZE).map((english) => (
              <Word key={`${language}:${english}`} english={english} language={language} original={words[english]!} correction={corrections[english]} onSave={save} />
            ))}
          </ul>
        )}
        {!error && !loading && pages > 1 && (
          <div className="flex items-center justify-between gap-3 text-sm">
            <span className="text-slate-600">{found.length} texts</span>
            <span className="flex items-center gap-3">
              <button type="button" disabled={shownPage <= 1} onClick={() => setPage(shownPage - 1)} className="min-h-10 font-bold disabled:opacity-40">Previous</button>
              Page {shownPage} of {pages}
              <button type="button" disabled={shownPage >= pages} onClick={() => setPage(shownPage + 1)} className="min-h-10 font-bold disabled:opacity-40">Next</button>
            </span>
          </div>
        )}
      </Card>
    </div>
  );
}

function Word({ english, language, original, correction, onSave }: { english: string; language: Language; original: string; correction?: string; onSave: (english: string, text: string) => Promise<void> }) {
  const shown = correction ?? original;
  const [text, setText] = useState(shown);
  const [busy, setBusy] = useState(false);
  const send = async (typed: string) => {
    // A space at the start or end belongs to the sentence the page puts together.
    const next = /^\s*/.exec(original)![0] + typed.trim() + /\s*$/.exec(original)![0];
    setBusy(true);
    try {
      await onSave(english, next === original ? '' : next);
      setText(next);
      toast.success(next === original ? 'The original text is back.' : 'Translation saved.');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <li data-testid="translation" className="grid gap-2 py-3 md:grid-cols-2 md:gap-4">
      <p className="text-sm text-slate-900">{readable(english)}</p>
      <div className="space-y-2">
        <textarea
          aria-label={`Translation of: ${readable(english)}`}
          lang={language}
          rows={shown.length > 70 ? 3 : 1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
        />
        {(text !== shown || correction !== undefined) && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {text !== shown && <Button type="button" disabled={busy || !text.trim()} onClick={() => void send(text)} className="bg-stitch-primary text-xs font-bold text-white">Save</Button>}
            {text !== shown && <button type="button" disabled={busy} onClick={() => setText(shown)} className="min-h-9 font-bold text-slate-700 underline">Cancel</button>}
            {correction !== undefined && text === shown && <span className="text-slate-600">Corrected. Original: {original}</span>}
            {correction !== undefined && text === shown && <button type="button" disabled={busy} onClick={() => void send(original)} className="min-h-9 font-bold text-slate-700 underline">Use the original</button>}
          </div>
        )}
      </div>
    </li>
  );
}
