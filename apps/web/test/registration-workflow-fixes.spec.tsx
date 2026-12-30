import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot, type Root } from 'react-dom/client';

// The admission status is open; the hook's own fetch is covered elsewhere.
vi.mock('@/lib/admissions', () => ({
  useAdmissionStatus: () => ({ isOpen: true, isLoading: false, campaign: null, latestCampaign: null, message: '', refresh: vi.fn() }),
}));

import ApplyPage from '../src/app/(public)/admissions/apply/page';
import {
  ADMISSION_DRAFT_KEY,
  ADMISSION_DRAFT_MAX_AGE_MS,
  clearAdmissionDraft,
  loadAdmissionDraft,
  saveAdmissionDraft,
} from '../src/lib/admission-draft';
import { AdmissionFeeScheduleTable } from '../src/components/admission/admission-fee-schedule-table';
import { feesDroppedByReplacing } from '../src/components/finance/tariff-board';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const memoryStorage = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    raw: m,
  };
};

const STEP1 = {
  studentFullName: 'Selam Tesfaye Alemu',
  gender: 'FEMALE',
  dateOfBirth: '2011-03-15',
  studentPhone: '+251911234567',
  studentEmail: 'selam@example.com',
  targetGrade: 'GRADE_9',
  academicYear: '2026/2027',
};

describe('admission application draft (reload never drops the applicant back on an empty Step 1)', () => {
  it('saves and restores the step and every completed step', () => {
    const store = memoryStorage();
    expect(saveAdmissionDraft({ currentStep: 3, step1: STEP1, step2: { guardianFullName: 'Tesfaye Alemu' }, step3: {}, step4: { documents: [] } }, store)).toBe(true);
    const d = loadAdmissionDraft<any, any, any, any>(store)!;
    expect(d.currentStep).toBe(3);
    expect(d.step1.studentFullName).toBe('Selam Tesfaye Alemu');
    expect(d.step2.guardianFullName).toBe('Tesfaye Alemu');
  });

  it('keeps uploaded files by server id only, never their contents', () => {
    const store = memoryStorage();
    saveAdmissionDraft(
      {
        currentStep: 5,
        step1: STEP1,
        step2: { guardianIdDocument: { documentFileId: 'f-guardian', fileName: 'id.png', fileDataUrl: 'data:image/png;base64,AAAA' } },
        step3: {},
        step4: { documents: [{ docType: 'GRADE_8_MINISTRY_RESULT', documentFileId: 'f-g8', fileDataUrl: 'data:application/pdf;base64,AAAA' }] },
      },
      store,
    );
    const raw = store.raw.get(ADMISSION_DRAFT_KEY)!;
    expect(raw).not.toContain('base64');
    const d = loadAdmissionDraft<any, any, any, any>(store)!;
    expect(d.step2.guardianIdDocument.documentFileId).toBe('f-guardian');
    expect(d.step4.documents[0].documentFileId).toBe('f-g8');
  });

  it('when storage is full, drops only the files the server does not hold', () => {
    const store = memoryStorage();
    const setItem = vi.fn((k: string, v: string) => {
      if (v.includes('base64')) throw new DOMException('full', 'QuotaExceededError');
      store.raw.set(k, v);
    });
    const ok = saveAdmissionDraft(
      {
        currentStep: 4,
        step1: STEP1,
        step2: {},
        step3: {},
        step4: {
          documents: [
            { docType: 'BIRTH_CERTIFICATE', fileDataUrl: 'data:application/pdf;base64,AAAA' },
            { docType: 'GRADE_8_MINISTRY_RESULT', documentFileId: 'f-g8' },
          ],
        },
      },
      { ...store, setItem },
    );
    expect(ok).toBe(true);
    const d = loadAdmissionDraft<any, any, any, any>(store)!;
    expect(d.step4.documents.map((x: any) => x.docType)).toEqual(['GRADE_8_MINISTRY_RESULT']);
  });

  it('discards stale or malformed drafts', () => {
    const store = memoryStorage();
    saveAdmissionDraft({ currentStep: 2, step1: STEP1, step2: {}, step3: {}, step4: {} }, store);
    expect(loadAdmissionDraft(store, Date.now() + ADMISSION_DRAFT_MAX_AGE_MS + 1000)).toBeNull();
    expect(store.raw.has(ADMISSION_DRAFT_KEY)).toBe(false);
    store.setItem(ADMISSION_DRAFT_KEY, '{not json');
    expect(loadAdmissionDraft(store)).toBeNull();
    saveAdmissionDraft({ currentStep: 99, step1: STEP1, step2: {}, step3: {}, step4: {} }, store);
    expect(loadAdmissionDraft(store)!.currentStep).toBe(1);
    clearAdmissionDraft(store);
    expect(loadAdmissionDraft(store)).toBeNull();
  });
});

describe('apply page', () => {
  it('server HTML has no form: a click before React is ready cannot submit natively and reload to Step 1', () => {
    const html = renderToStaticMarkup(React.createElement(ApplyPage));
    expect(html).not.toContain('<form');
    expect(html).not.toContain('Continue to Step 2');
    expect(html).toContain('Loading the admission application');
  });

  describe('in the browser', () => {
    let container: HTMLDivElement;
    let root: Root;
    const flush = async (rounds = 6) => {
      for (let i = 0; i < rounds; i++) await act(async () => await Promise.resolve());
    };
    beforeEach(() => {
      sessionStorage.clear();
      localStorage.clear();
      globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) }) as unknown as Response) as typeof fetch;
      container = document.createElement('div');
      document.body.appendChild(container);
      root = createRoot(container);
    });
    afterEach(() => {
      act(() => root.unmount());
      container.remove();
    });

    const render = async () => {
      // The steps are downloaded on demand; here they are already there, as on a page that has been open a moment.
      await Promise.all([
        import('@/components/admission/step1-personal-info'),
        import('@/components/admission/step2-guardian-info'),
      ]);
      await act(async () => root.render(React.createElement(ApplyPage)));
      await flush();
      await flush();
    };
    const clickButton = async (text: RegExp) => {
      const btn = [...container.querySelectorAll('button')].find((b) => text.test(b.textContent || ''));
      expect(btn, `button ${text}`).toBeTruthy();
      await act(async () => btn!.dispatchEvent(new MouseEvent('click', { bubbles: true })));
      await flush();
    };

    it('a reload restores the saved step and the data entered in earlier steps', async () => {
      saveAdmissionDraft({
        currentStep: 2,
        step1: STEP1,
        step2: { guardianFullName: 'Tesfaye Alemu Bekele', guardianEmail: 'tesfaye@example.com', guardianRelationship: 'FATHER' },
        step3: {},
        step4: { documents: [] },
      });
      await render();
      expect(container.textContent).toContain('Step 2 of 5');
      const name = container.querySelector<HTMLInputElement>('input[placeholder="e.g. Dawit Mengistu Tesfaye"]');
      expect(name?.value).toBe('Tesfaye Alemu Bekele');
      // Back keeps Step 1 exactly as entered.
      await clickButton(/Back to Step 1/);
      expect(container.textContent).toContain('Step 1 of 5');
      const student = container.querySelector<HTMLInputElement>('input[placeholder="e.g. Hermela Dawit Mengistu"]');
      expect(student?.value).toBe('Selam Tesfaye Alemu');
      // The draft follows the navigation.
      expect(loadAdmissionDraft<any, any, any, any>()!.currentStep).toBe(1);
      expect(loadAdmissionDraft<any, any, any, any>()!.step2.guardianFullName).toBe('Tesfaye Alemu Bekele');
    });

    it('Next on a valid Step 1 moves to Step 2; invalid fields stay on Step 1 with messages beside them', async () => {
      await render();
      expect(container.textContent).toContain('Step 1 of 5');
      const form = container.querySelector('form')!;
      await act(async () => form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
      await flush();
      expect(container.textContent).toContain('Step 1 of 5');
      expect(container.textContent).toContain('Student full legal name is required');
      expect(container.textContent).toContain("The student's email address is required.");

      saveAdmissionDraft({ currentStep: 1, step1: STEP1, step2: {}, step3: {}, step4: { documents: [] } });
      act(() => root.unmount());
      root = createRoot(container);
      await render();
      const form2 = container.querySelector('form')!;
      await act(async () => form2.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
      await flush();
      expect(container.textContent).toContain('Step 2 of 5');
      expect(loadAdmissionDraft<any, any, any, any>()!.currentStep).toBe(2);
    });
  });
});

describe('published fees shown to applicants', () => {
  const schedule = {
    academicYear: { id: 'y', code: '2026-2027', name: '2026/2027' },
    grade: { id: 'g9', name: 'Grade 9', gradeNumber: 9 },
    tariff: { id: 't', name: 'School Fee', versionNo: 4, effectiveFrom: '2026-09-01' },
    fees: [
      { feeItemId: 'a', category: 'Application', name: 'Application fee', description: null, amountEtb: 400, stage: 'Application', recurring: false, periodCount: 10, appliesTo: 'All grades', dueDate: null },
      { feeItemId: 'r', category: 'Registration', name: 'Registration fee', description: null, amountEtb: 1500, stage: 'Application', recurring: false, periodCount: 10, appliesTo: 'Grade 9', dueDate: '2027-01-15' },
      { feeItemId: 't1', category: 'Tuition', name: 'Tuition fee', description: null, amountEtb: 5000, stage: 'AfterEnrollment', recurring: true, periodCount: 10, appliesTo: 'All grades', dueDate: null },
    ] as any,
  };

  it('lists name, grade, amount, academic year, when payable and status', () => {
    const html = renderToStaticMarkup(React.createElement(AdmissionFeeScheduleTable, { schedule, state: 'ready' }));
    expect(html).toContain('Grade 9');
    expect(html).toContain('2026/2027');
    expect(html).toContain('School Fee');
    expect(html).toContain('Registration fee');
    expect(html).toContain('1,500 ETB');
    expect(html).toContain('Deadline 2027-01-15');
    // The registration fee is paid before the application is submitted, and it is non-refundable.
    expect(html).toContain('Before you submit the application');
    expect(html).toContain('Non-refundable');
    expect(html).toContain('per month');
    expect(html).toContain('50,000 ETB for the year');
    expect(html).toContain('Not paid yet');
  });

  it('says plainly when Finance has not published fees (no invented amounts)', () => {
    const html = renderToStaticMarkup(
      React.createElement(AdmissionFeeScheduleTable, { schedule: { ...schedule, tariff: null, fees: [] }, state: 'ready' }),
    );
    expect(html).toContain('has not published the fees for Grade 9');
    expect(html).not.toContain('ETB');
  });
});

describe('Finance tariff replacement check', () => {
  it('lists the published fees a replacement tariff would drop', () => {
    const published = [
      { category: 'Tuition', description: null, gradeId: null, amountEtb: 5000 },
      { category: 'Registration', description: null, gradeId: 'g9', amountEtb: 1500 },
    ];
    expect(feesDroppedByReplacing(published, [{ category: 'Registration', description: null, gradeId: 'g9' }]).map((i) => i.category)).toEqual(['Tuition']);
    expect(feesDroppedByReplacing(published, published)).toEqual([]);
  });
});
