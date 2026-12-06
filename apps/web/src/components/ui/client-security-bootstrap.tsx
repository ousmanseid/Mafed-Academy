'use client';

import { useEffect } from 'react';
import { installCsrfFetchInterceptor } from '@/lib/client-fetch-security';

if (typeof window !== 'undefined') {
  installCsrfFetchInterceptor();
}

export function ClientSecurityBootstrap() {
  useEffect(() => {
    installCsrfFetchInterceptor();
  }, []);

  return null;
}
