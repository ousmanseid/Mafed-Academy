'use client';

import React from 'react';
import {
  Step4DocumentUpload,
  Step4DocumentUploadProps,
  Step4Data,
  UploadedDoc,
  AllowedDocType,
} from './step4-document-upload';

export type { UploadedDoc, AllowedDocType };
export type Step3Data = Step4Data;
export type Step3DocumentUploadProps = Step4DocumentUploadProps;

/**
 * Step3DocumentUpload: Preserved for legacy import compatibility, aliasing to the
 * modern Step4DocumentUpload with Grade 8 Ministry Result requirement and passport removed.
 */
export const Step3DocumentUpload: React.FC<Step3DocumentUploadProps> = (props) => {
  return <Step4DocumentUpload {...props} />;
};
