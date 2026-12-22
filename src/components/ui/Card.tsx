import React from 'react'

export type CardVariant = 'default' | 'inset' | 'elevated'
export type CardPadding = 'none' | 'sm' | 'md' | 'lg'

export interface CardProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section'
  variant?: CardVariant
  padding?: CardPadding
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: 'bg-landing-card border border-landing-border-default shadow-landing-card',
  inset: 'bg-landing-inset border border-landing-border-subtle',
  elevated: 'bg-landing-elevated border border-landing-border-strong shadow-landing-elevated',
}

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: '',
  sm: 'p-2.5',
  md: 'p-4',
  lg: 'p-6',
}

/**
 * Shared monochrome Card primitive aligned with the landing design system.
 */
export function Card({
  as = 'div',
  variant = 'default',
  padding = 'md',
  className = '',
  children,
  ...rest
}: CardProps) {
  const Component = as
  return (
    <Component
      className={`rounded-landing-card ${VARIANT_CLASSES[variant]} ${PADDING_CLASSES[padding]} ${className}`}
      {...rest}
    >
      {children}
    </Component>
  )
}
