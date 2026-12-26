'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FilterBar, inDateRange, matchesSearch, optionsFrom, useFilters, type FilterField } from '@/components/ui/filter-bar';
import { getReadableAdmissionStatus, normalizeApplicationRecord, type NormalizedApplicationRecord } from '@/lib/admissions-normalize';
import { expireClientCache, getCachedSnapshot, showThenRefresh } from '@/lib/client-cache';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { readable } from '@/lib/display-text';
import { documentState, documentStateLabel } from './document-check';
import { toast } from '@/lib/toast';

/**
 * The admissions application list with its filters, shared by every admissions page:
 *
 *   const list = useApplicationList();
 *   <ApplicationFilterBar list={list} />
 *   list.rows.map(...)          // matches the filters
 *   list.all                    // the newest applications, unfiltered (for figures)
 *
 * The server returns the newest 250 applications at most. While that is everything, the filters work on the
 * loaded rows; once there are more, search, status and pathway are answered by the server, so older
 * applications are found too.
 */
const LIST_URL = '/api/v1/admissions/applications';
const SERVER_LIMIT = 250;
const STATUSES = [
  'Submitted',
  'UnderReview',
  'NeedsCorrection',
  'ApprovedByAdmissions',
  'FinancePending',
  'FinanceRejected',
  'PaymentVerified',
  'Enrolled',
  'WaitingList',
  'Rejected',
];
const NO_FILTERS = { search: '', status: '', pathway: '', grade: '', documents: '', from: '', to: '' };
type FilterId = keyof typeof NO_FILTERS;
type Row = NormalizedApplicationRecord;

function rowsOf(body: { data?: unknown[] } | null | undefined): Row[] | null {
  return Array.isArray(body?.data) ? body.data.map(normalizeApplicationRecord) : null;
}

export function useApplicationList({ pathway }: { /** Fixed for the whole page, e.g. "Transfer". */ pathway?: string } = {}) {
  const baseUrl = pathway ? `${LIST_URL}?pathway=${pathway}` : LIST_URL;
  const [all, setAll] = useState<Row[]>(() => rowsOf(getCachedSnapshot<{ data?: unknown[] }>(baseUrl)) ?? []);
  const [isLoading, setIsLoading] = useState(() => !getCachedSnapshot(baseUrl));
  const [found, setFound] = useState<{ url: string; rows: Row[] } | null>(null);
  const filters = useFilters(NO_FILTERS);
  const f = filters.applied;

  const capped = all.length >= SERVER_LIMIT;
  const searchUrl = useMemo(() => {
    if (!capped) return null;
    const qs = new URLSearchParams();
    const wanted = { pathway: pathway || f.pathway, search: f.search.trim(), status: f.status };
    for (const [key, value] of Object.entries(wanted)) if (value) qs.set(key, value);
    const url = qs.size ? `${LIST_URL}?${qs}` : LIST_URL;
    return url === baseUrl ? null : url;
  }, [capped, pathway, f.pathway, f.search, f.status, baseUrl]);
  const searchUrlRef = useRef(searchUrl);
  searchUrlRef.current = searchUrl;

  const search = useCallback(async (url: string, force = false) => {
    const out = await showThenRefresh<{ data?: unknown[] }>(
      url,
      (body) => {
        const rows = rowsOf(body);
        if (rows && searchUrlRef.current === url) setFound({ url, rows });
      },
      { ttlMs: 15_000, force },
    );
    if (!out.ok && searchUrlRef.current === url) toast.error(out.error || 'The search failed. Try again.', { id: 'admissions-list' });
  }, []);

  /** `force` asks the server again; `silent` leaves the loading state alone. */
  const reload = useCallback(
    async (silent = false, force = false) => {
      if (!silent && (force || !getCachedSnapshot(baseUrl))) setIsLoading(true);
      if (force) expireClientCache(LIST_URL);
      try {
        const extra = searchUrlRef.current;
        const [out] = await Promise.all([
          showThenRefresh<{ data?: unknown[] }>(
            baseUrl,
            (body) => {
              const rows = rowsOf(body);
              if (rows) setAll(rows);
            },
            { ttlMs: 15_000, force },
          ),
          extra ? search(extra, force) : undefined,
        ]);
        if (!out.ok && !silent) toast.error(out.error || 'Applications could not be loaded. Try again.', { id: 'admissions-list' });
      } finally {
        setIsLoading(false);
      }
    },
    [baseUrl, search],
  );

  useEffect(() => {
    void reload();
  }, [reload]);
  useEffect(() => {
    if (searchUrl) void search(searchUrl);
  }, [searchUrl, search]);
  useRealtimeSync(['admissions', 'finance', 'registrar'], () => void reload(true, true));

  const searching = Boolean(searchUrl && found?.url !== searchUrl);
  const source = searchUrl && found?.url === searchUrl ? found.rows : all;
  const rows = useMemo(
    () =>
      source.filter(
        (a) =>
          (!pathway || a.pathway.toLowerCase() === pathway.toLowerCase()) &&
          (!f.pathway || a.pathway === f.pathway) &&
          (!f.status || a.status === f.status) &&
          (!f.grade || a.targetGrade === f.grade) &&
          (!f.documents || a.documents.some((d) => documentState(d) === f.documents)) &&
          inDateRange(a.submittedAt, f.from, f.to) &&
          matchesSearch(f.search, a.studentFullName, a.applicationNumber, a.email, a.phone, a.guardianFullName, a.guardianPhone, a.guardianEmail),
      ),
    [source, pathway, f],
  );

  return { all, rows, filters, capped, fixedPathway: pathway, isLoading: isLoading || searching, reload };
}

export type ApplicationList = ReturnType<typeof useApplicationList>;

export function ApplicationFilterBar({
  list,
  show = ['status', 'pathway', 'grade', 'from', 'to'],
  resultCount,
}: {
  list: ApplicationList;
  /** The filters beside the search box. */
  show?: Array<Exclude<FilterId, 'search'>>;
  resultCount?: number;
}) {
  const { all, filters, capped, fixedPathway } = list;
  const fields = useMemo(() => {
    const every: Array<FilterField<FilterId>> = [
      { id: 'search', type: 'search', label: 'Search', placeholder: 'Name, application number, e-mail or phone' },
      {
        id: 'status',
        type: 'select',
        label: 'Status',
        allLabel: 'All statuses',
        // Older applications may be in a status the newest ones do not show.
        options: capped
          ? STATUSES.map((s) => ({ value: s, label: getReadableAdmissionStatus(s) }))
          : optionsFrom(all, (a) => a.status, getReadableAdmissionStatus),
      },
      { id: 'pathway', type: 'select', label: 'Pathway', allLabel: 'All pathways', options: optionsFrom(all, (a) => a.pathway, readable) },
      { id: 'grade', type: 'select', label: 'Grade', allLabel: 'All grades', options: optionsFrom(all, (a) => a.targetGrade) },
      {
        id: 'documents',
        type: 'select',
        label: 'Document check',
        allLabel: 'All documents',
        options: optionsFrom(
          all.flatMap((a) => a.documents),
          documentState,
          documentStateLabel,
        ),
      },
      { id: 'from', type: 'date', label: 'Submitted from' },
      { id: 'to', type: 'date', label: 'Submitted to' },
    ];
    return every.filter((x) => x.id === 'search' || (show.includes(x.id) && !(x.id === 'pathway' && fixedPathway)));
  }, [all, capped, fixedPathway, show]);
  return (
    <div>
      <FilterBar filters={filters} fields={fields} resultCount={resultCount ?? list.rows.length} />
      {capped && (
        <p className="mt-1.5 text-[11px] text-slate-500">
          The newest {SERVER_LIMIT} matching applications are shown. Search or choose a status to reach older ones.
        </p>
      )}
    </div>
  );
}
