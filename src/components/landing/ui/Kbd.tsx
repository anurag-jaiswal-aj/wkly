import { forwardRef, HTMLAttributes, Children, Fragment, ReactNode } from 'react'

export interface KbdProps extends HTMLAttributes<HTMLElement> {
  size?: 'sm' | 'md'
}

const keyLabelMap: Record<string, string> = {
  '⌘': 'Command',
  '⌃': 'Control',
  '⌥': 'Option',
  '⇧': 'Shift',
  '↵': 'Enter',
  '⎋': 'Escape',
  '⌫': 'Backspace',
  '⇥': 'Tab',
}

const sizeStyles = {
  sm: 'min-w-[20px] h-5 px-1.5 text-[11px]',
  md: 'min-w-[24px] h-6 px-2 text-xs',
}

export const Kbd = forwardRef<HTMLElement, KbdProps>(
  ({ size = 'sm', className = '', children, 'aria-label': ariaLabel, ...rest }, ref) => {
    const computedAriaLabel =
      ariaLabel || (typeof children === 'string' && keyLabelMap[children] ? keyLabelMap[children] : undefined)

    return (
      <kbd
        ref={ref}
        aria-label={computedAriaLabel}
        className={`inline-flex items-center justify-center font-landing-mono font-medium rounded-landing-badge bg-landing-inset dark:bg-landing-card border border-landing-border-strong text-landing-text-primary shadow-landing-key select-none transition-colors ${sizeStyles[size]} ${className}`.trim()}
        {...rest}
      >
        {children}
      </kbd>
    )
  }
)

Kbd.displayName = 'Kbd'

export interface KbdGroupProps extends HTMLAttributes<HTMLSpanElement> {
  separator?: ReactNode
}

export const KbdGroup = forwardRef<HTMLSpanElement, KbdGroupProps>(
  ({ separator = '', className = '', children, ...rest }, ref) => {
    const childArray = Children.toArray(children)

    return (
      <span
        ref={ref}
        className={`inline-flex items-center gap-1 text-landing-text-tertiary ${className}`.trim()}
        {...rest}
      >
        {childArray.map((child, index) => (
          <Fragment key={index}>
            {child}
            {separator && index < childArray.length - 1 && (
              <span className="text-xs text-landing-text-muted select-none" aria-hidden="true">
                {separator}
              </span>
            )}
          </Fragment>
        ))}
      </span>
    )
  }
)

KbdGroup.displayName = 'KbdGroup'
