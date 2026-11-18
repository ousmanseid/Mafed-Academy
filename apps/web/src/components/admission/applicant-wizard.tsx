'use client';

import React, { useState } from 'react';
import { Check, ChevronRight, ChevronLeft, User, GraduationCap, UploadCloud, CreditCard, ShieldCheck } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Heading, Text } from '../ui/typography';
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from '../ui/card';
import { Button } from '../ui/button';

export interface WizardStep {
  step: number;
  id: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const WIZARD_STEPS: WizardStep[] = [
  {
    step: 1,
    id: 'personal',
    title: 'Guardian & Student Details',
    description: 'Personal identification and contact',
    icon: User,
  },
  {
    step: 2,
    id: 'academic',
    title: 'Stream & Grade Selection',
    description: 'Target grade and science stream',
    icon: GraduationCap,
  },
  {
    step: 3,
    id: 'documents',
    title: 'Document Uploads',
    description: 'Transcripts & birth certificate',
    icon: UploadCloud,
  },
  {
    step: 4,
    id: 'payment',
    title: 'Admission Fee Order',
    description: 'Prospective ETB fee & gateway',
    icon: CreditCard,
  },
  {
    step: 5,
    id: 'review',
    title: 'Submission & Confirmation',
    description: 'Final review and declaration',
    icon: ShieldCheck,
  },
];

export interface ApplicantWizardProps {
  currentStep: number;
  onStepChange?: (step: number) => void;
  children: React.ReactNode;
}

export const ApplicantWizard: React.FC<ApplicantWizardProps> = ({
  currentStep,
  onStepChange,
  children,
}) => {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Wizard Header */}
      <div className="text-center space-y-2">
        <span className="text-xs font-bold uppercase tracking-wider text-stitch-gold-700">
          Official Admissions Portal • WF-01 & ACT-13
        </span>
        <Heading level="h2">5-Step New Student Registration</Heading>
        <Text variant="muted" className="max-w-2xl mx-auto">
          Complete the 5 steps below to register for the 2026/2027 academic year. You will receive an
          idempotent tracking code upon submission.
        </Text>
      </div>

      {/* Stepper Navigation Progress Bar */}
      <div className="bg-white border border-stitch-border rounded-2xl p-4 sm:p-6 shadow-stitch-card">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          {WIZARD_STEPS.map((stepItem) => {
            const isCompleted = stepItem.step < currentStep;
            const isActive = stepItem.step === currentStep;
            const isUpcoming = stepItem.step > currentStep;
            const IconComponent = stepItem.icon;

            return (
              <button
                key={stepItem.step}
                type="button"
                onClick={() => isCompleted && onStepChange && onStepChange(stepItem.step)}
                disabled={isUpcoming}
                className={cn(
                  'flex items-center gap-3 p-2.5 rounded-xl text-left transition-all',
                  isActive && 'bg-stitch-primary-50/80 border border-stitch-primary-200',
                  isCompleted && 'hover:bg-slate-50 cursor-pointer',
                  isUpcoming && 'opacity-60 cursor-not-allowed'
                )}
              >
                <div
                  className={cn(
                    'w-9 h-9 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold transition-colors',
                    isCompleted && 'bg-stitch-primary text-white',
                    isActive && 'bg-stitch-gold text-slate-900 shadow-stitch-gold ring-2 ring-stitch-gold ring-offset-2',
                    isUpcoming && 'bg-slate-100 text-slate-500 border border-slate-200'
                  )}
                >
                  {isCompleted ? <Check className="w-5 h-5 stroke-[2.5]" /> : <IconComponent className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-stitch-slate-muted">
                    Step 0{stepItem.step}
                  </div>
                  <div
                    className={cn(
                      'text-xs font-bold truncate leading-tight',
                      isActive ? 'text-stitch-primary' : 'text-stitch-slate-dark'
                    )}
                  >
                    {stepItem.title.split(' ')[0]}...
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Linear Progress Bar */}
        <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mt-4">
          <div
            className="bg-stitch-gold h-full transition-all duration-300"
            style={{ width: `${((currentStep - 1) / (WIZARD_STEPS.length - 1)) * 100}%` }}
          />
        </div>
      </div>

      {/* Main Step Content Container */}
      <div className="transition-opacity duration-200">{children}</div>
    </div>
  );
};
