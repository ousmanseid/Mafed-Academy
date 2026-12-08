import React from 'react';
import { AlertCircle, Lock, Inbox, AlertTriangle } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  hoverable?: boolean;
  state?: 'empty' | 'loading' | 'error' | 'unauthorized' | 'partial' | 'success';
  errorMessage?: string;
  emptyTitle?: string;
  emptyDescription?: string;
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(
  (
    {
      className,
      hoverable = false,
      state = 'success',
      errorMessage,
      emptyTitle = 'No records found',
      emptyDescription = 'There is currently no data to display in this section.',
      children,
      ...props
    },
    ref
  ) => {
    return (
      <div
        ref={ref}
        data-state={state}
        className={cn(
          'rounded-xl border border-stitch-border bg-white text-stitch-slate-dark shadow-stitch-card transition-all duration-200 overflow-hidden',
          hoverable && 'ui-card-interactive hover:shadow-stitch-hover hover:border-stitch-border-strong',
          state === 'error' && 'border-red-300 bg-red-50/20',
          className
        )}
        {...props}
      >
        {state === 'loading' ? (
          <div className="p-6 space-y-4 animate-pulse">
            <div className="h-6 bg-slate-200 rounded w-1/3" />
            <div className="h-4 bg-slate-100 rounded w-3/4" />
            <div className="h-24 bg-slate-100 rounded w-full" />
          </div>
        ) : state === 'empty' ? (
          <div className="p-8 text-center flex flex-col items-center justify-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-stitch-slate-muted mb-1">
              <Inbox className="w-6 h-6" />
            </div>
            <h4 className="text-base font-semibold text-stitch-primary">{emptyTitle}</h4>
            <p className="text-sm text-stitch-slate-muted max-w-sm">{emptyDescription}</p>
          </div>
        ) : state === 'error' ? (
          <div className="p-6 flex items-start space-x-3 text-red-700">
            <AlertCircle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />
            <div>
              <h4 className="text-sm font-semibold">Error Loading Content</h4>
              <p className="text-xs text-red-600 mt-1">
                {errorMessage || 'An error occurred while loading this panel. Please refresh or try again.'}
              </p>
            </div>
          </div>
        ) : state === 'unauthorized' ? (
          <div className="p-8 text-center flex flex-col items-center justify-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-amber-50 flex items-center justify-center text-amber-600 mb-1">
              <Lock className="w-6 h-6" />
            </div>
            <h4 className="text-base font-semibold text-stitch-primary">Access Restricted</h4>
            <p className="text-sm text-stitch-slate-muted max-w-sm">
              You do not have institutional authorization to inspect this record.
            </p>
          </div>
        ) : state === 'partial' ? (
          <div>
            <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex items-center space-x-2 text-amber-800 text-xs font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>Partial data displayed — some background records may still be reconciling.</span>
            </div>
            {children}
          </div>
        ) : (
          children
        )}
      </div>
    );
  }
);
Card.displayName = 'Card';

export interface CardHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  action?: React.ReactNode;
}

export const CardHeader = React.forwardRef<HTMLDivElement, CardHeaderProps>(
  ({ className, action, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('flex items-start justify-between p-6 pb-4 border-b border-slate-100', className)}
      {...props}
    >
      <div className="space-y-1">{children}</div>
      {action && <div className="shrink-0 ml-4">{action}</div>}
    </div>
  )
);
CardHeader.displayName = 'CardHeader';

export const CardTitle = React.forwardRef<HTMLHeadingElement, React.HTMLAttributes<HTMLHeadingElement>>(
  ({ className, children, ...props }, ref) => (
    <h3
      ref={ref}
      className={cn('text-lg font-bold text-stitch-primary font-heading leading-tight', className)}
      {...props}
    >
      {children}
    </h3>
  )
);
CardTitle.displayName = 'CardTitle';

export const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, children, ...props }, ref) => (
  <p ref={ref} className={cn('text-sm text-stitch-slate-muted', className)} {...props}>
    {children}
  </p>
));
CardDescription.displayName = 'CardDescription';

export const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...props }, ref) => (
    <div ref={ref} className={cn('p-6 pt-4', className)} {...props}>
      {children}
    </div>
  )
);
CardContent.displayName = 'CardContent';

export const CardFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className, children, ...props }, ref) => (
    <div
      ref={ref}
      className={cn('flex items-center justify-between p-6 pt-3 border-t border-slate-100 bg-slate-50/50', className)}
      {...props}
    >
      {children}
    </div>
  )
);
CardFooter.displayName = 'CardFooter';
