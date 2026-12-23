import React from 'react';
import { Loader2, AlertCircle } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'gold' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const variantStyles: Record<string, string> = {
  primary:
    'bg-stitch-primary text-white hover:bg-stitch-primary-700 active:bg-stitch-primary-900 border border-transparent hover:shadow-md active:shadow-sm focus-visible:ring-2 focus-visible:ring-stitch-gold focus-visible:ring-offset-2',
  gold:
    'bg-stitch-gold text-slate-900 font-semibold hover:bg-stitch-gold-600 active:bg-stitch-gold-700 shadow-stitch-gold focus-visible:ring-2 focus-visible:ring-stitch-primary focus-visible:ring-offset-2',
  outline:
    'bg-transparent text-stitch-primary border-2 border-stitch-primary hover:bg-stitch-primary-50 hover:shadow-sm active:bg-stitch-primary-100 focus-visible:ring-2 focus-visible:ring-stitch-primary',
  ghost:
    'bg-transparent text-stitch-slate-body hover:bg-stitch-surface-muted hover:text-stitch-primary active:bg-slate-200',
  danger:
    'bg-red-600 text-white hover:bg-red-700 active:bg-red-800 hover:shadow-md active:shadow-sm focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2',
};

const sizeStyles: Record<string, string> = {
  sm: 'px-3 py-1.5 text-xs rounded-md font-medium gap-1.5',
  md: 'px-4 py-2.5 text-sm rounded-lg font-medium gap-2',
  lg: 'px-6 py-3.5 text-base rounded-lg font-semibold gap-2.5',
};

/** Icons passed among the children sit beside the text, spaced like `leftIcon`, instead of on a line above it. */
const contentStyle = 'inline-flex items-center gap-[inherit] [&>svg]:!m-0 [&>svg]:shrink-0';

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      isLoading = false,
      isError = false,
      errorMessage,
      disabled,
      children,
      leftIcon,
      rightIcon,
      type = 'button',
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || isLoading;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={isLoading}
        data-state={isLoading ? 'loading' : isError ? 'error' : isDisabled ? 'disabled' : 'default'}
        className={cn(
          'inline-flex items-center justify-center transition-all duration-200 select-none cursor-pointer',
          sizeStyles[size],
          variantStyles[variant],
          // Standard State 5: Disabled
          isDisabled && 'opacity-60 cursor-not-allowed hover:bg-opacity-60 pointer-events-none',
          // Standard State 6: Error state
          isError && 'border-2 border-red-500 bg-red-50 text-red-700 hover:bg-red-100 animate-pulse',
          className
        )}
        {...props}
      >
        {isLoading ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
            <span>Loading...</span>
          </>
        ) : isError ? (
          <>
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" aria-hidden="true" />
            <span>{errorMessage || children}</span>
          </>
        ) : (
          <>
            {leftIcon && <span className="shrink-0">{leftIcon}</span>}
            <span className={contentStyle}>{children}</span>
            {rightIcon && <span className="shrink-0">{rightIcon}</span>}
          </>
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';
