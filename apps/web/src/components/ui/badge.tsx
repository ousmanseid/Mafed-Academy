import React from 'react';
import { cn } from '../../lib/utils';

export type BadgeVariant =
  | 'primary'
  | 'gold'
  | 'active'
  | 'pending'
  | 'verified'
  | 'warning'
  | 'error'
  | 'quarantine'
  | 'neutral';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: 'sm' | 'md';
  dot?: boolean;
}

const variantStyles: Record<BadgeVariant, { container: string; dot: string }> = {
  primary: {
    container: 'bg-stitch-primary-50 text-stitch-primary-800 border-stitch-primary-200',
    dot: 'bg-stitch-primary',
  },
  gold: {
    container: 'bg-stitch-gold-50 text-stitch-gold-800 border-stitch-gold-200',
    dot: 'bg-stitch-gold',
  },
  active: {
    container: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
  },
  pending: {
    container: 'bg-amber-50 text-amber-800 border-amber-200',
    dot: 'bg-amber-500',
  },
  verified: {
    container: 'bg-sky-50 text-sky-800 border-sky-200',
    dot: 'bg-sky-500',
  },
  warning: {
    container: 'bg-amber-50 text-amber-800 border-amber-300',
    dot: 'bg-amber-600',
  },
  error: {
    container: 'bg-red-50 text-red-800 border-red-200',
    dot: 'bg-red-500',
  },
  quarantine: {
    container: 'bg-rose-100 text-rose-900 border-rose-300',
    dot: 'bg-rose-700 animate-pulse',
  },
  neutral: {
    container: 'bg-slate-100 text-slate-700 border-slate-200',
    dot: 'bg-slate-400',
  },
};

const sizeStyles = {
  sm: 'px-2 py-0.5 text-xs',
  md: 'px-2.5 py-1 text-xs sm:text-sm',
};

export const Badge: React.FC<BadgeProps> = ({
  variant = 'neutral',
  size = 'sm',
  dot = false,
  className,
  children,
  ...props
}) => {
  const styles = variantStyles[variant] || variantStyles.neutral;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 font-medium rounded-full border select-none transition-colors',
        sizeStyles[size],
        styles.container,
        className
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn('w-1.5 h-1.5 rounded-full shrink-0', styles.dot)}
          aria-hidden="true"
        />
      )}
      <span>{children}</span>
    </span>
  );
};

export interface StatusIndicatorProps extends Omit<BadgeProps, 'variant'> {
  status: string;
}

export const StatusIndicator: React.FC<StatusIndicatorProps> = ({
  status,
  dot = true,
  ...props
}) => {
  const normalized = status.toLowerCase();

  let variant: BadgeVariant = 'neutral';
  if (['active', 'approved', 'verified', 'published', 'paid', 'enrolled', 'success'].includes(normalized)) {
    variant = 'active';
  } else if (['pending', 'in_progress', 'draft', 'submitted', 'review'].includes(normalized)) {
    variant = 'pending';
  } else if (['warning', 'attention', 'disputed'].includes(normalized)) {
    variant = 'warning';
  } else if (['rejected', 'failed', 'cancelled', 'expired', 'error'].includes(normalized)) {
    variant = 'error';
  } else if (['quarantined', 'quarantine', 'suspended'].includes(normalized)) {
    variant = 'quarantine';
  }

  return (
    <Badge variant={variant} dot={dot} {...props}>
      {status}
    </Badge>
  );
};
