import { forwardRef, HTMLAttributes, ReactNode } from 'react'

export type BadgeVariant =
  | 'default'
  | 'secondary'
  | 'outline'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'

export type BadgeSize = 'sm' | 'md'

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant
  size?: BadgeSize
  dot?: boolean
  pulse?: boolean
  leftIcon?: ReactNode
}

const variantStyles: Record<BadgeVariant, string> = {
  default:
    'bg-landing-inset text-landing-text-primary border border-landing-border-default',
  secondary:
    'bg-landing-card text-landing-text-secondary border border-landing-border-subtle',
  outline:
    'bg-transparent text-landing-text-secondary border border-landing-border-strong',
  success:
    'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/50',
  warning:
    'bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/50',
  danger:
    'bg-rose-50 text-rose-900 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/50',
  info:
    'bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800/50',
}

const dotColors: Record<BadgeVariant, string> = {
  default: 'bg-neutral-500 dark:bg-neutral-400',
  secondary: 'bg-neutral-400 dark:bg-neutral-500',
  outline: 'bg-neutral-400 dark:bg-neutral-500',
  success: 'bg-emerald-500 dark:bg-emerald-400',
  warning: 'bg-amber-500 dark:bg-amber-400',
  danger: 'bg-rose-500 dark:bg-rose-400',
  info: 'bg-sky-500 dark:bg-sky-400',
}

const sizeStyles: Record<BadgeSize, string> = {
  sm: 'px-2 py-0.5 text-[11px] gap-1.5',
  md: 'px-2.5 py-1 text-xs gap-1.5',
}

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(
  (
    {
      variant = 'default',
      size = 'sm',
      dot = false,
      pulse = false,
      leftIcon,
      className = '',
      children,
      ...rest
    },
    ref
  ) => {
    return (
      <span
        ref={ref}
        className={`inline-flex items-center font-medium rounded-landing-badge tracking-tight border select-none transition-colors ${sizeStyles[size]} ${variantStyles[variant]} ${className}`.trim()}
        {...rest}
      >
        {dot && (
          <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
            {pulse && (
              <span
                className={`animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full opacity-75 ${dotColors[variant]}`}
              />
            )}
            <span
              className={`relative inline-flex rounded-full h-1.5 w-1.5 ${dotColors[variant]}`}
            />
          </span>
        )}
        {!dot && leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>}
        <span>{children}</span>
      </span>
    )
  }
)

Badge.displayName = 'Badge'
