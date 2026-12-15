import { forwardRef, HTMLAttributes, KeyboardEvent } from 'react'

export type CardVariant = 'default' | 'elevated' | 'interactive' | 'inset'

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: CardVariant
}

const variantStyles: Record<CardVariant, string> = {
  default:
    'bg-landing-card border border-landing-border-subtle shadow-landing-card rounded-landing-card text-landing-text-primary',
  elevated:
    'bg-landing-elevated border border-landing-border-default shadow-landing-elevated rounded-landing-card text-landing-text-primary',
  interactive:
    'bg-landing-card border border-landing-border-subtle shadow-landing-card rounded-landing-card text-landing-text-primary hover:border-landing-border-strong hover:shadow-landing-elevated transition-all duration-200 cursor-pointer active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-landing-canvas',
  inset:
    'bg-landing-inset border border-landing-border-subtle rounded-landing-control text-landing-text-primary',
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  (
    {
      variant = 'default',
      className = '',
      tabIndex,
      role,
      onKeyDown,
      onClick,
      children,
      ...rest
    },
    ref
  ) => {
    const isInteractive = variant === 'interactive'
    const computedTabIndex = tabIndex !== undefined ? tabIndex : isInteractive ? 0 : undefined
    const computedRole = role !== undefined ? role : isInteractive ? 'button' : undefined

    const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
      if (isInteractive && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault()
        onClick?.(e as unknown as React.MouseEvent<HTMLDivElement>)
      }
      onKeyDown?.(e)
    }

    return (
      <div
        ref={ref}
        tabIndex={computedTabIndex}
        role={computedRole}
        onKeyDown={handleKeyDown}
        onClick={onClick}
        className={`${variantStyles[variant]} ${className}`.trim()}
        {...rest}
      >
        {children}
      </div>
    )
  }
)

Card.displayName = 'Card'

export const CardHeader = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ className = '', children, ...rest }, ref) => {
    return (
      <div ref={ref} className={`p-5 pb-2 flex flex-col space-y-1.5 ${className}`.trim()} {...rest}>
        {children}
      </div>
    )
  }
)

CardHeader.displayName = 'CardHeader'

export const CardTitle = forwardRef<HTMLHeadingElement, HTMLAttributes<HTMLHeadingElement>>(
  ({ className = '', children, ...rest }, ref) => {
    return (
      <h3
        ref={ref}
        className={`landing-heading-md font-semibold text-landing-text-primary tracking-tight ${className}`.trim()}
        {...rest}
      >
        {children}
      </h3>
    )
  }
)

CardTitle.displayName = 'CardTitle'

export const CardDescription = forwardRef<HTMLParagraphElement, HTMLAttributes<HTMLParagraphElement>>(
  ({ className = '', children, ...rest }, ref) => {
    return (
      <p
        ref={ref}
        className={`landing-body-subtle text-landing-text-secondary ${className}`.trim()}
        {...rest}
      >
        {children}
      </p>
    )
  }
)

CardDescription.displayName = 'CardDescription'

export const CardContent = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ className = '', children, ...rest }, ref) => {
    return (
      <div ref={ref} className={`p-5 pt-2 ${className}`.trim()} {...rest}>
        {children}
      </div>
    )
  }
)

CardContent.displayName = 'CardContent'

export const CardFooter = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(
  ({ className = '', children, ...rest }, ref) => {
    return (
      <div
        ref={ref}
        className={`p-5 pt-0 flex items-center justify-between ${className}`.trim()}
        {...rest}
      >
        {children}
      </div>
    )
  }
)

CardFooter.displayName = 'CardFooter'
