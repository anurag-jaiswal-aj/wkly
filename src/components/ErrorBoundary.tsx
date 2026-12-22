import React, { Component, ReactNode } from 'react'
import { Button, Card } from './ui'

interface Props {
  children: ReactNode
  fallback?: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Error caught by boundary:', error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback
      }

      return (
        <div className="min-h-screen flex items-center justify-center p-4 bg-landing-canvas">
          <Card padding="none" className="max-w-md w-full p-6 sm:p-8 text-center">
            <span className="material-symbols-outlined text-6xl text-rose-600 dark:text-rose-500 mb-4" aria-hidden="true">
              error
            </span>
            <h1 className="text-2xl font-semibold tracking-tight text-landing-text-primary mb-2">Something went wrong</h1>
            <p className="text-sm text-landing-text-secondary mb-6">
              {this.state.error?.message || 'An unexpected error occurred'}
            </p>
            <Button
              variant="primary"
              size="md"
              onClick={() => window.location.reload()}
            >
              Reload Page
            </Button>
          </Card>
        </div>
      )
    }

    return this.props.children
  }
}
