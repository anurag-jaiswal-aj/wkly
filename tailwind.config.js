/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Grayscale-only palette
        black: '#000000',
        white: '#FFFFFF',
        gray: {
          50: '#FAFAFA',
          100: '#F5F5F5',
          200: '#EEEEEE',
          300: '#DDDDDD',
          400: '#737373',
          500: '#6B7280',
          600: '#666666',
          700: '#333333',
          800: '#222222',
          900: '#111111',
          950: '#090A0C',
        },
        // Landing-specific semantic tokens (scoped via CSS variables)
        landing: {
          canvas: 'var(--landing-canvas)',
          card: 'var(--landing-card)',
          elevated: 'var(--landing-elevated)',
          inset: 'var(--landing-inset)',
          overlay: 'var(--landing-overlay)',
          'text-primary': 'var(--landing-text-primary)',
          'text-secondary': 'var(--landing-text-secondary)',
          'text-tertiary': 'var(--landing-text-tertiary)',
          'text-muted': 'var(--landing-text-muted)',
          'text-inverse': 'var(--landing-text-inverse)',
          'border-subtle': 'var(--landing-border-subtle)',
          'border-default': 'var(--landing-border-default)',
          'border-strong': 'var(--landing-border-strong)',
          'border-highlight': 'var(--landing-border-highlight)',
          accent: {
            DEFAULT: 'var(--landing-accent)',
            hover: 'var(--landing-accent-hover)',
            muted: 'var(--landing-accent-muted)',
            text: 'var(--landing-accent-text)',
            border: 'var(--landing-accent-border)',
          },
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        mono: ['JetBrains Mono', 'SF Mono', 'Monaco', 'Consolas', 'monospace'],
        'landing-sans': ['Geist', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        'landing-mono': ['JetBrains Mono', 'SF Mono', 'Monaco', 'Consolas', 'monospace'],
      },
      borderRadius: {
        'landing-window': '16px',
        'landing-card': '12px',
        'landing-control': '8px',
        'landing-badge': '6px',
      },
      boxShadow: {
        'landing-sm': 'var(--landing-shadow-sm)',
        'landing-card': 'var(--landing-shadow-card)',
        'landing-elevated': 'var(--landing-shadow-elevated)',
        'landing-key': 'var(--landing-shadow-key)',
      },
      animation: {
        'fade-in': 'fadeIn 0.2s ease-in-out',
        'slide-up': 'slideUp 0.3s ease-out',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { transform: 'translateY(10px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
      },
    },
  },
  plugins: [],
}
