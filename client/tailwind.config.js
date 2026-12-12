import animate from 'tailwindcss-animate';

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
        canvas: 'rgb(var(--color-bg-canvas) / <alpha-value>)',
        sidebar: 'rgb(var(--color-bg-sidebar) / <alpha-value>)',
        surface: {
          DEFAULT: 'rgb(var(--color-bg-surface) / <alpha-value>)',
          elevated: 'rgb(var(--color-bg-elevated) / <alpha-value>)',
          hover: 'rgb(var(--color-bg-hover) / <alpha-value>)',
        },
        content: {
          DEFAULT: 'rgb(var(--color-text-primary) / <alpha-value>)',
          muted: 'rgb(var(--color-text-secondary) / <alpha-value>)',
          faint: 'rgb(var(--color-text-faint) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--color-brand-primary) / <alpha-value>)',
          hover: 'rgb(var(--color-brand-hover) / <alpha-value>)',
          strong: 'rgb(var(--color-brand-strong) / <alpha-value>)',
          contrast: 'rgb(var(--color-brand-ink) / <alpha-value>)',
        },
        positive: 'rgb(var(--color-accent-green) / <alpha-value>)',
        negative: 'rgb(var(--color-accent-red) / <alpha-value>)',
        line: 'rgb(var(--color-border-subtle) / <alpha-value>)',
        brand: {
          50: '#fffdf5',
          100: '#fff4cc',
          200: '#ffe799',
          300: '#ffdc66',
          400: '#ffd13f',
          500: '#ffc72c',
          600: '#8a5e15',
          700: '#6f4a10',
          800: '#56390d',
          900: '#3b280c',
          950: '#211706',
          DEFAULT: '#ffc72c',
          hover: '#e5ad00',
          ink: '#1b2a4a',
        },
        success: {
          500: '#10b981',
        },
        warning: {
          500: '#f59e0b',
        },
        danger: {
          500: '#ef4444',
        },
        // shadcn/ui semantic tokens, mapped onto the existing palette (see index.css).
        // `accent` is intentionally NOT redefined: the existing accent keys are kept.
        background: 'rgb(var(--background) / <alpha-value>)',
        foreground: 'rgb(var(--foreground) / <alpha-value>)',
        card: {
          DEFAULT: 'rgb(var(--card) / <alpha-value>)',
          foreground: 'rgb(var(--card-foreground) / <alpha-value>)',
        },
        popover: {
          DEFAULT: 'rgb(var(--popover) / <alpha-value>)',
          foreground: 'rgb(var(--popover-foreground) / <alpha-value>)',
        },
        primary: {
          DEFAULT: 'rgb(var(--primary) / <alpha-value>)',
          hover: 'rgb(var(--primary-hover) / <alpha-value>)',
          foreground: 'rgb(var(--primary-foreground) / <alpha-value>)',
        },
        secondary: {
          DEFAULT: 'rgb(var(--secondary) / <alpha-value>)',
          foreground: 'rgb(var(--secondary-foreground) / <alpha-value>)',
        },
        muted: {
          DEFAULT: 'rgb(var(--muted) / <alpha-value>)',
          foreground: 'rgb(var(--muted-foreground) / <alpha-value>)',
        },
        destructive: {
          DEFAULT: 'rgb(var(--destructive) / <alpha-value>)',
          foreground: 'rgb(var(--destructive-foreground) / <alpha-value>)',
        },
        border: 'rgb(var(--border) / <alpha-value>)',
        input: 'rgb(var(--input) / <alpha-value>)',
        ring: 'rgb(var(--ring) / <alpha-value>)',
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgb(0 0 0 / 0.05)',
        '2xs': '0 1px rgb(0 0 0 / 0.05)',
      },
      fontFamily: {
        sans: ['var(--app-font-family)', 'Inter', 'Be Vietnam Pro', 'system-ui', 'sans-serif'],
        brand: ['Inter', 'Be Vietnam Pro', 'system-ui', 'sans-serif'],
      }
    },
  },
  plugins: [animate],
}
