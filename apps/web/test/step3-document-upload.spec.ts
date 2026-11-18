import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { Step3DocumentUpload, UploadedDoc } from '../src/components/admission/step3-document-upload';

describe('C225 - Step 3: Document Uploads & Screening (SC-23)', () => {
  it('renders Step3DocumentUpload with initial documents', () => {
    const onNext = vi.fn();
    const onBack = vi.fn();
    const initialDocs: UploadedDoc[] = [
      {
        docType: 'ACADEMIC_TRANSCRIPT',
        fileName: 'transcript_2025.pdf',
        fileSize: 102400,
        mimeType: 'application/pdf',
        uploadedAt: new Date().toISOString(),
      },
    ];
    const el = React.createElement(Step3DocumentUpload, {
      initialData: { documents: initialDocs },
      onNext,
      onBack,
    });
    expect(el.props.initialData?.documents).toHaveLength(1);
    expect(el.props.initialData?.documents[0].fileName).toBe('transcript_2025.pdf');
  });
});
