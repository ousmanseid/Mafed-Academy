import React from 'react';
import { cn } from '../../lib/utils';

export interface HeadingProps extends React.HTMLAttributes<HTMLHeadingElement> {
  level?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
  isAmharic?: boolean;
}

const headingStyles: Record<string, string> = {
  h1: 'text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-stitch-primary font-heading leading-tight',
  h2: 'text-2xl sm:text-3xl font-bold tracking-tight text-stitch-primary font-heading leading-snug',
  h3: 'text-xl sm:text-2xl font-semibold text-stitch-primary font-heading leading-snug',
  h4: 'text-lg sm:text-xl font-semibold text-stitch-primary font-heading',
  h5: 'text-base sm:text-lg font-medium text-stitch-primary',
  h6: 'text-sm sm:text-base font-medium text-stitch-slate-body uppercase tracking-wider',
};

export const Heading: React.FC<HeadingProps> = ({
  level = 'h2',
  isAmharic = false,
  className,
  children,
  ...props
}) => {
  const Component = level;
  return (
    <Component
      className={cn(
        headingStyles[level],
        isAmharic && 'font-ethiopic',
        className
      )}
      {...props}
    >
      {children}
    </Component>
  );
};

export interface TextProps extends React.HTMLAttributes<HTMLParagraphElement> {
  variant?: 'lead' | 'body' | 'muted' | 'small' | 'caption';
  isAmharic?: boolean;
  as?: 'p' | 'span' | 'div';
}

const textStyles: Record<string, string> = {
  lead: 'text-lg sm:text-xl text-stitch-slate-body leading-relaxed',
  body: 'text-base text-stitch-slate-body leading-normal',
  muted: 'text-sm text-stitch-slate-muted leading-relaxed',
  small: 'text-xs text-stitch-slate-muted',
  caption: 'text-xs font-semibold tracking-wider uppercase text-stitch-gold-700',
};

export const Text: React.FC<TextProps> = ({
  variant = 'body',
  isAmharic = false,
  as: Component = 'p',
  className,
  children,
  ...props
}) => {
  return (
    <Component
      className={cn(
        textStyles[variant],
        isAmharic && 'font-ethiopic',
        className
      )}
      {...props}
    >
      {children}
    </Component>
  );
};
