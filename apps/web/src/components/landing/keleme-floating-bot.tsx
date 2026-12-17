'use client';

import React from 'react';
import { KelemeDashboardAssistant } from '../keleme/keleme-dashboard-assistant';

/**
 * Landing page Keleme: the same bottom-right floating chat panel as the dashboards,
 * in guest mode (live AI answers, nothing stored against an account).
 */
export const KelemeFloatingBot: React.FC = () => (
  <KelemeDashboardAssistant user={{ name: '' }} guest focus="Mafed Academy" />
);
