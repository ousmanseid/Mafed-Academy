'use client';

import React from 'react';
import Image from 'next/image';
import {
  Check,
  User,
  Users,
  GraduationCap,
  FileCheck,
  ShieldCheck,
  Sparkles,
  School,
} from 'lucide-react';
import { cn } from '../../lib/utils';

export interface WizardStep {
  step: number;
  id: string;
  title: string;
  shortTitle: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const WIZARD_STEPS: WizardStep[] = [
  {
    step: 1,
    id: 'student',
    title: 'Student Information',
    shortTitle: 'Student Info',
    description: 'Personal identification & grade level',
    icon: User,
  },
  {
    step: 2,
    id: 'guardian',
    title: 'Parent / Guardian Details',
    shortTitle: 'Parent / Guardian',
    description: 'Contact details & legal identification',
    icon: Users,
  },
  {
    step: 3,
    id: 'academic',
    title: 'Academic Information',
    shortTitle: 'Academic History',
    description: 'Prior school standing & stream track',
    icon: GraduationCap,
  },
  {
    step: 4,
    id: 'documents',
    title: 'Required Document Upload',
    shortTitle: 'Document Upload',
    description: 'Grade 8 Ministry examination result',
    icon: FileCheck,
  },
  {
    step: 5,
    id: 'review',
    title: 'Review & Submit',
    shortTitle: 'Review & Submit',
    description: 'Executive summary & declaration',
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
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
      {/* Premium Private-School Admission Header */}
      <div className="text-center space-y-3">
        {/* School Crest / Logo */}
        <div className="inline-flex items-center justify-center p-2 rounded-2xl bg-white border border-slate-200/80 shadow-xs mb-1">
          <Image
            src="/images/mafed-crest.png"
            alt="MAFED Academy Crest"
            width={48}
            height={48}
            className="w-12 h-12 object-contain"
            priority
          />
        </div>

        {/* Official Admissions Badge */}
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#0B1843]/5 border border-[#0B1843]/15 text-[#0B1843] text-[11px] font-bold uppercase tracking-[0.2em]">
            <Sparkles className="w-3 h-3 text-[#B07D4F]" />
            Official Admissions Portal • 2026/2027 Academic Year (2017 E.C.)
          </span>
        </div>

        {/* Title */}
        <h1 className="text-3xl sm:text-4xl font-serif font-black text-[#0B1843] tracking-tight">
          New Student Online Admission
        </h1>

        {/* Welcoming Subtitle */}
        <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto font-normal leading-relaxed">
          Welcome to the MAFED Academy online admissions portal. Please complete the five guided steps
          below to submit your official application.
        </p>
      </div>

      {/* Stepper Navigation: Clean, Executive Multi-Step Progress Header */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3">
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
                  'flex items-center gap-2.5 p-2 sm:p-2.5 rounded-xl text-left transition-all',
                  isActive && 'bg-[#0B1843]/5 border border-[#0B1843]/25 shadow-xs',
                  isCompleted && 'hover:bg-slate-50 cursor-pointer border border-transparent',
                  isUpcoming && 'opacity-50 cursor-not-allowed border border-transparent'
                )}
                aria-current={isActive ? 'step' : undefined}
                aria-label={`Step ${stepItem.step}: ${stepItem.title}`}
              >
                {/* Step Number / Icon Badge */}
                <div
                  className={cn(
                    'w-8 h-8 rounded-lg flex items-center justify-center shrink-0 text-xs font-bold transition-all',
                    isCompleted && 'bg-[#0B1843] text-white shadow-xs',
                    isActive && 'bg-[#540518] text-white ring-2 ring-[#0B1843]/30 shadow-xs',
                    isUpcoming && 'bg-slate-100 text-slate-400 border border-slate-200'
                  )}
                >
                  {isCompleted ? (
                    <Check className="w-4 h-4 stroke-[2.5]" />
                  ) : (
                    <IconComponent className="w-4 h-4" />
                  )}
                </div>

                {/* Step Labels */}
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Step 0{stepItem.step}
                  </div>
                  <div
                    className={cn(
                      'text-xs font-bold truncate leading-tight',
                      isActive ? 'text-[#0B1843]' : isCompleted ? 'text-slate-800' : 'text-slate-500'
                    )}
                  >
                    {stepItem.shortTitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Progress Bar Indicator */}
        <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden mt-4">
          <div
            className="bg-gradient-to-r from-[#0B1843] via-[#B07D4F] to-[#0B1843] h-full transition-all duration-300 ease-out"
            style={{ width: `${((currentStep - 1) / (WIZARD_STEPS.length - 1)) * 100}%` }}
          />
        </div>
      </div>

      {/* Main Step Content Container */}
      <div className="transition-opacity duration-200">{children}</div>
    </div>
  );
};
