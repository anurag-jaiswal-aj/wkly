import LandingNav from '@/components/landing/LandingNav'
import LandingHero from '@/components/landing/LandingHero'
import LandingPreview from '@/components/landing/LandingPreview'
import LandingBento from '@/components/landing/LandingBento'
import LandingWorkflow from '@/components/landing/LandingWorkflow'
import LandingPricing from '@/components/landing/LandingPricing'
import LandingFooter from '@/components/landing/LandingFooter'

export default function Landing() {
  return (
    <div className="landing-page min-h-screen flex flex-col bg-landing-canvas text-landing-text-primary font-landing-sans antialiased transition-colors overflow-x-hidden selection:bg-black selection:text-white dark:selection:bg-white dark:selection:text-black">
      <a
        href="#main-content"
        className="skip-link sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:px-4 focus:py-2 focus:bg-black dark:focus:bg-white focus:text-white dark:focus:text-black focus:rounded-lg focus:shadow-lg focus:ring-2 focus:ring-black dark:focus:ring-white focus:text-sm focus:font-medium"
      >
        Skip to main content
      </a>
      <LandingNav />
      <main id="main-content" tabIndex={-1} className="flex-1 flex flex-col overflow-x-hidden outline-none">
        <LandingHero />
        <LandingPreview />
        <LandingBento />
        <LandingWorkflow />
        <LandingPricing />
      </main>
      <LandingFooter />
    </div>
  )
}
