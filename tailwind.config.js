/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: {
          base: 'var(--tq-bg-base)',
          surface: 'var(--tq-bg-surface)',
          elevated: 'var(--tq-bg-elevated)',
        },
        accent: {
          purple: 'var(--tq-accent-purple)',
          'purple-hover': 'var(--tq-accent-purple-hover)',
          green: 'var(--tq-accent-green)',
          'green-muted': 'var(--tq-accent-green-muted)',
        },
        text: {
          primary: 'var(--tq-text-primary)',
          secondary: 'var(--tq-text-secondary)',
          muted: 'var(--tq-text-muted)',
        },
        border: {
          subtle: 'var(--tq-border-subtle)',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};
