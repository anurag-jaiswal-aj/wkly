import React, { forwardRef } from 'react'

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  size?: 'sm' | 'md' | 'lg'
  'aria-label': string
}

const SIZE_MAP = {
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-11 h-11',
}

/**
 * Accessible square icon button with >= 32px target and consistent focus ring.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { size = 'md', className = '', type = 'button', children, ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center rounded-landing-control text-landing-text-secondary hover:text-landing-text-primary hover:bg-landing-inset transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-black dark:focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-landing-canvas disabled:opacity-50 disabled:cursor-not-allowed ${SIZE_MAP[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
})
