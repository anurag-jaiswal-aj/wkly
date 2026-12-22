import { useAuth } from '@/hooks/useAuth'
import PublicAuthLayout from '@/components/PublicAuthLayout'
import { ButtonLink } from '@/components/landing/ui'

export default function NotFound() {
  const { user } = useAuth()

  return (
    <PublicAuthLayout
      title="Page not found"
      subtitle="The page you are looking for doesn't exist or has been moved."
    >
      <div className="text-center space-y-5">
        <div className="w-12 h-12 rounded-landing-control bg-landing-inset text-landing-text-primary mx-auto flex items-center justify-center font-landing-mono font-semibold text-base border border-landing-border-subtle">
          404
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <ButtonLink
            to={user ? '/planner' : '/'}
            variant="primary"
            size="md"
            className="w-full sm:w-auto"
          >
            {user ? 'Return to Planner' : 'Return Home'}
          </ButtonLink>
          {!user && (
            <ButtonLink
              to="/login"
              variant="secondary"
              size="md"
              className="w-full sm:w-auto"
            >
              Sign In
            </ButtonLink>
          )}
        </div>
      </div>
    </PublicAuthLayout>
  )
}
