import React, { forwardRef } from 'react'

export type CheckboxSize = 'sm' | 'md'
export type CheckboxIndicator = 'check' | 'dot'

export interface CheckboxProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'checked' | 'onChange' | 'role'> {
  /** Controlled checked state. */
  checked: boolean
  /** Called with the next checked boolean when toggled. */
  onCheckedChange: (checked: boolean) => void
  /** Visual box size: sm = 16px (32px hit target), md = 20px (32px hit target). */
  size?: CheckboxSize
  /** Checked indicator style (default: monochrome SVG checkmark). */
  indicator?: CheckboxIndicator
  /** Stop click event bubbling (useful inside clickable task cards). */
  stopPropagation?: boolean
}

const SIZE_CLASSES: Record<CheckboxSize, string> = {
  sm: 'w-4 h-4 after:-inset-2',
  md: 'w-5 h-5 after:-inset-1.5',
}

/**
 * Shared monochrome Checkbox primitive rendered as `<button type="button" role="checkbox">`
 * to match Wkly's keyboard (Enter/Space) and ARIA contract across task cards, modals, and lists.
 * Expands the effective interaction target via `after:-inset-*` (>= 32x32px).
 */
export const Checkbox = forwardRef<HTMLButtonElement, CheckboxProps>(function Checkbox(
  {
    checked,
    onCheckedChange,
    size = 'md',
    indicator = 'check',
    stopPropagation = false,
    disabled = false,
    className = '',
    onClick,
    ...rest
  },
  ref
) {
  const isCheck = indicator === 'check'
  const checkedSurface =
    checked && isCheck
      ? 'bg-black dark:bg-white border-black dark:border-white text-white dark:text-black'
      : checked
      ? 'border-black dark:border-white bg-transparent'
      : 'border-landing-border-strong bg-transparent hover:border-black dark:hover:border-white'

  return (
    <button
      ref={ref}
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={(e) => {
        if (stopPropagation) {
          e.stopPropagation()
        }
        onClick?.(e)
        if (!e.defaultPrevented && !disabled) {
          onCheckedChange(!checked)
        }
      }}
      className={`relative inline-flex items-center justify-center rounded border-2 flex-shrink-0 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-landing-canvas disabled:opacity-50 disabled:cursor-not-allowed after:absolute after:content-[''] ${SIZE_CLASSES[size]} ${checkedSurface} ${className}`.trim()}
      {...rest}
    >
      {checked && isCheck && (
        <svg
          className={size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20 6L9 17l-5-5" />
        </svg>
      )}
      {checked && !isCheck && (
        <span
          className={`${size === 'sm' ? 'w-2 h-2' : 'w-2.5 h-2.5'} bg-black dark:bg-white rounded-sm`}
          aria-hidden="true"
        />
      )}
    </button>
  )
})
