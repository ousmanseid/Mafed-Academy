'use client';

import { useReportWebVitals } from 'next/web-vitals';
import { createMetricDeduper, pageForMetric, sendMetric, shouldReport } from '@/lib/web-vitals-report';

const SAMPLE_RATE = Number(process.env.NEXT_PUBLIC_WEB_VITALS_SAMPLE_RATE ?? '1');
// Module scope: one per document load (survives client-side navigation and re-renders).
const firstReport = createMetricDeduper();
const LOAD_PATH = typeof window === 'undefined' ? '/' : window.location.pathname;

/** Reports real-user page performance to the API's monitoring endpoint. Renders nothing. */
export function WebVitalsReporter() {
  useReportWebVitals((metric) => {
    if (!firstReport(metric)) return;
    if (!shouldReport(metric, Number.isFinite(SAMPLE_RATE) ? SAMPLE_RATE : 1)) return;
    const current = typeof window === 'undefined' ? '/' : window.location.pathname;
    sendMetric(metric, pageForMetric(metric.name, LOAD_PATH, current));
  });
  return null;
}
