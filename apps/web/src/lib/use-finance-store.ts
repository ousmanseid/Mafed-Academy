'use client';

// Finance workspace shell state. Business records (invoices, obligations, payments, receipts, refunds)
// are never cached in the browser: each finance page loads them from /api/v1/finance/* on demand.

import { useState, useCallback } from 'react';
import { createSharedRoleStore } from './shared-role-store';
import { AccountantProfile } from './finance-data';
import { extractApiError } from './api-error';

const EMPTY_ACCOUNTANT_PROFILE: AccountantProfile = {
  id: '',
  fullName: '',
  staffId: '',
  roleTitle: '',
  email: '',
  phone: '',
  officeLocation: '',
  tenureStartYear: '',
  department: '',
  fiscalYear: '',
  authorityStatement: '',
};

function useFinanceStoreState() {
  const [profile, setProfile] = useState<AccountantProfile>(EMPTY_ACCOUNTANT_PROFILE);

  /**
   * Update Accountant profile info
   */
  const updateProfile = useCallback(async (patch: Partial<AccountantProfile>) => {
    const response = await fetch('/api/v1/hr/profile', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        phone: patch.phone,
        officeLocation: patch.officeLocation,
      }),
    });
    if (!response.ok) {
      throw new Error(await extractApiError(response, 'Failed to update staff profile.'));
    }
    setProfile((prev) => ({ ...prev, ...patch }));
  }, []);

  return {
    profile,
    updateProfile,
  };
}

const sharedFinanceStore = createSharedRoleStore(useFinanceStoreState, () => undefined);

export const FinanceStoreProvider = sharedFinanceStore.Provider;
export const useFinanceStore = sharedFinanceStore.useStore;
