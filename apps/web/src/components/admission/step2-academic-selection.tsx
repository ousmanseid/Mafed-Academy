'use client';

import React from 'react';
import {
  Step3AcademicInfo,
  Step3AcademicInfoProps,
  Step3AcademicData,
} from './step3-academic-info';

export type Step2Data = Step3AcademicData;
export type Step2AcademicSelectionProps = Step3AcademicInfoProps;

/**
 * Step2AcademicSelection: Preserved for legacy import compatibility, aliasing to
 * the modern Step3AcademicInfo component.
 */
export const Step2AcademicSelection: React.FC<Step2AcademicSelectionProps> = (props) => {
  return <Step3AcademicInfo {...props} />;
};
