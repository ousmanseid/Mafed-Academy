'use client';

// ZERO-MOCK: localStorage caches start empty; live data is hydrated from the API.

import { useState, useEffect, useCallback } from 'react';
import { createSharedRoleStore } from './shared-role-store';
import {
  AccountantProfile,
  FeeStructureItem,
  StudentInvoiceItem,
  PaymentTransactionItem,
  RefundAdjustmentItem,
  FinanceMetrics,
} from './finance-data';

const STORAGE_KEY = 'mafed_finance_store_v1';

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

const EMPTY_FINANCE_METRICS: FinanceMetrics = {
  totalFiscalTargetEtb: 0,
  totalCollectedEtb: 0,
  collectionRatePct: 0,
  telebirrTotalEtb: 0,
  cbeTotalEtb: 0,
  bankDepositTotalEtb: 0,
  outstandingReceivablesEtb: 0,
  reconciledReceiptsCount: 0,
};

interface FinanceStoreState {
  profile: AccountantProfile;
  feeStructures: FeeStructureItem[];
  invoices: StudentInvoiceItem[];
  transactions: PaymentTransactionItem[];
  refunds: RefundAdjustmentItem[];
  metrics: FinanceMetrics;
}

function useFinanceStoreState() {
  const [state, setState] = useState<FinanceStoreState>({
    profile: EMPTY_ACCOUNTANT_PROFILE,
    feeStructures: [],
    invoices: [],
    transactions: [],
    refunds: [],
    metrics: EMPTY_FINANCE_METRICS,
  });

  const [isLoaded, setIsLoaded] = useState(false);

  // Hydrate from localStorage on client mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        setState((prev) => ({
          ...prev,
          ...parsed,
        }));
      }
    } catch {
      // Keep empty cache state when storage is unavailable
    } finally {
      setIsLoaded(true);
    }
  }, []);

  // Persist to localStorage on change
  const persistState = useCallback((updater: (prev: FinanceStoreState) => FinanceStoreState) => {
    setState((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // quota exceeded or SSR
      }
      return next;
    });
  }, []);

  /**
   * Update Accountant profile info
   */
  const updateProfile = useCallback(
    async (patch: Partial<AccountantProfile>) => {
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
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || result?.message || 'Failed to update staff profile.');
      }
      persistState((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          ...patch,
        },
      }));
    },
    [persistState]
  );

  return {
    state,
    isLoaded,
    profile: state.profile,
    feeStructures: state.feeStructures,
    invoices: state.invoices,
    transactions: state.transactions,
    refunds: state.refunds,
    metrics: state.metrics,
    updateProfile,
  };
}

const sharedFinanceStore = createSharedRoleStore(useFinanceStoreState, () => undefined);

export const FinanceStoreProvider = sharedFinanceStore.Provider;
export const useFinanceStore = sharedFinanceStore.useStore;
