'use client';

import React from 'react';
import { KelemeLauncher } from '../keleme/keleme-launcher';

/**
 * Landing page Keleme: the same bottom-right floating chat panel as the dashboards,
 * in guest mode (live AI answers, nothing stored against an account). Its code is downloaded when it is opened.
 */
export const KelemeFloatingBot: React.FC = () => (
  <KelemeLauncher user={{ name: '' }} guest focus="Mafed Academy" />
);
