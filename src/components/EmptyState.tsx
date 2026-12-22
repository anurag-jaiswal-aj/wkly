import { motion } from 'framer-motion'
import { memo } from 'react'
import { Button } from './ui'

interface EmptyStateProps {
  icon: string
  title: string
  description: string
  compact?: boolean
  action?: {
    label: string
    onClick: () => void
  }
}

const EmptyState = memo(function EmptyState({ icon, title, description, compact = false, action }: EmptyStateProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={`flex flex-col items-center justify-center text-center ${compact ? 'py-3 px-2' : 'py-6 px-4'}`}
    >
      <div className={`${compact ? 'mb-1.5' : 'mb-3'} text-landing-text-muted`}>
        <span
          className={`material-symbols-outlined overflow-hidden inline-flex items-center justify-center ${compact ? 'w-8 h-8' : 'w-16 h-16'}`}
          style={{ fontSize: compact ? '28px' : '64px' }}
          aria-hidden="true"
        >
          {icon}
        </span>
      </div>
      
      <h3 className={`${compact ? 'text-xs font-medium' : 'text-lg font-semibold tracking-tight'} mb-1 text-landing-text-primary`}>
        {title}
      </h3>
      
      <p className={`${compact ? 'text-[11px]' : 'text-sm'} text-landing-text-secondary max-w-sm mb-0`}>
        {description}
      </p>
      
      {action && (
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={action.onClick}
          className="mt-3"
        >
          {action.label}
        </Button>
      )}
    </motion.div>
  )
})

export default EmptyState
