/** @type {import('tailwindcss').Config} */
export default {
  content: ['./koc/index.html', './koc/src/**/*.{js,jsx}'],
  // Disable preflight (CSS reset) so existing custom CSS is not affected
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: '#060e20',
          mid: '#0d1b36',
          card: '#111f3a',
        },
        gold: {
          DEFAULT: '#f59e0b',
          dark: '#d97706',
        },
        primary: '#3b82f6',
        glass: {
          bg: '#0a1628',
          panel: 'rgba(255,255,255,0.06)',
          border: 'rgba(255,255,255,0.12)',
          primary: '#f8fafc',
          secondary: '#cbd5e1',
          muted: '#94a3b8',
          cyan: '#22d3ee',
          purple: '#8b5cf6',
        },
      },
      boxShadow: {
        card: '0 4px 24px rgba(6,14,32,0.10), 0 1px 4px rgba(6,14,32,0.06)',
        lift: '0 12px 40px rgba(6,14,32,0.16), 0 2px 8px rgba(6,14,32,0.08)',
        glass: '0 18px 60px rgba(0,0,0,0.34), inset 0 1px 0 rgba(255,255,255,0.08)',
      },
    },
  },
  plugins: [],
};
