import { forwardRef, ButtonHTMLAttributes, AnchorHTMLAttributes, ReactNode, MouseEvent } from 'react'
import { Link as RouterLink } from 'react-router-dom'

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'danger' | 'outline'
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg'

export interface ButtonBaseProps {
  variant?: ButtonVariant
  size?: ButtonSize
  isLoading?: boolean
  leftIcon?: ReactNode
  rightIcon?: ReactNode
}

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    ButtonBaseProps {
  href?: undefined
  to?: undefined
}

export interface ButtonLinkProps
  extends AnchorHTMLAttributes<HTMLAnchorElement>,
    ButtonBaseProps {
  to?: string
  href?: string
  disabled?: boolean
}

const baseStyles =
  'inline-flex items-center justify-center whitespace-nowrap font-medium transition-all duration-150 select-none outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-landing-canvas disabled:opacity-50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:active:scale-100'

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-black dark:bg-white text-white dark:text-black hover:bg-neutral-800 dark:hover:bg-neutral-200 active:scale-[0.98] shadow-landing-sm',
  secondary:
    'bg-landing-card border border-landing-border-strong text-landing-text-primary hover:bg-landing-inset hover:border-landing-border-highlight active:scale-[0.98] shadow-landing-sm',
  tertiary:
    'bg-transparent text-landing-text-secondary hover:text-landing-text-primary hover:bg-landing-inset active:scale-[0.98]',
  ghost:
    'bg-transparent text-landing-text-secondary hover:text-landing-text-primary hover:bg-black/5 dark:hover:bg-white/5 active:scale-[0.98]',
  danger:
    'bg-rose-600 text-white hover:bg-rose-700 active:scale-[0.98] shadow-landing-sm focus-visible:ring-rose-500',
  outline:
    'bg-transparent border border-landing-border-strong text-landing-text-primary hover:bg-landing-inset hover:border-landing-border-highlight active:scale-[0.98]',
}

const sizeStyles: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-xs gap-1.5 rounded-landing-badge',
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-landing-control',
  md: 'h-10 px-4 text-sm gap-2 rounded-landing-control',
  lg: 'h-11 px-5 text-base gap-2.5 rounded-landing-control',
}

function LoadingSpinner({ size }: { size: ButtonSize }) {
  const iconSize = size === 'xs' || size === 'sm' ? 14 : 16
  return (
    <svg
      className="animate-spin text-current"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      width={iconSize}
      height={iconSize}
      role="status"
      aria-label="Loading"
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
      />
    </svg>
  )
}

function getButtonClasses(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  className = ''
): string {
  return `${baseStyles} ${variantStyles[variant]} ${sizeStyles[size]} ${className}`.trim()
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      isLoading = false,
      leftIcon,
      rightIcon,
      className = '',
      disabled,
      children,
      type = 'button',
      ...rest
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isLoading}
        aria-busy={isLoading || undefined}
        className={getButtonClasses(variant, size, className)}
        {...rest}
      >
        {isLoading && <LoadingSpinner size={size} />}
        {!isLoading && leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>}
        <span>{children}</span>
        {!isLoading && rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
      </button>
    )
  }
)

Button.displayName = 'Button'

export const ButtonLink = forwardRef<HTMLAnchorElement, ButtonLinkProps>(
  (
    {
      to,
      href,
      variant = 'primary',
      size = 'md',
      isLoading = false,
      disabled = false,
      leftIcon,
      rightIcon,
      className = '',
      children,
      onClick,
      ...rest
    },
    ref
  ) => {
    const isDisabled = disabled || isLoading
    const linkClasses = `${getButtonClasses(variant, size, className)} ${
      isDisabled ? 'opacity-50 pointer-events-none cursor-not-allowed' : ''
    }`.trim()

    const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
      if (isDisabled) {
        e.preventDefault()
        e.stopPropagation()
        return
      }
      onClick?.(e)
    }

    const content = (
      <>
        {isLoading && <LoadingSpinner size={size} />}
        {!isLoading && leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>}
        <span>{children}</span>
        {!isLoading && rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
      </>
    )

    if (to) {
      return (
        <RouterLink
          ref={ref}
          to={to}
          aria-busy={isLoading || undefined}
          aria-disabled={isDisabled || undefined}
          tabIndex={isDisabled ? -1 : undefined}
          className={linkClasses}
          onClick={handleClick}
          {...rest}
        >
          {content}
        </RouterLink>
      )
    }

    return (
      <a
        ref={ref}
        href={href || '#'}
        aria-busy={isLoading || undefined}
        aria-disabled={isDisabled || undefined}
        tabIndex={isDisabled ? -1 : undefined}
        className={linkClasses}
        onClick={handleClick}
        {...rest}
      >
        {content}
      </a>
    )
  }
)

ButtonLink.displayName = 'ButtonLink'
