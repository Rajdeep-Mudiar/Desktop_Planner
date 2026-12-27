/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'var(--bg-canvas)',
        'canvas-alt': 'var(--bg-canvas-alt)',
        surface: 'var(--bg-surface)',
        'surface-soft': 'var(--bg-surface-soft)',
        sidebar: 'var(--bg-sidebar)',
        'sidebar-deep': 'var(--bg-sidebar-deep)',
        ink: {
          DEFAULT: 'var(--ink-primary)',
          secondary: 'var(--ink-secondary)',
          muted: 'var(--ink-muted)',
          sidebar: 'var(--ink-on-sidebar)',
        },
        lavender: {
          tint: '#EFEAFD',
          mid: '#DDD3FB',
          DEFAULT: '#6B52D6',
          dark: '#4832A8',
          soft: '#C4B6EC',
        },
        peach: {
          tint: '#FCEBE3',
          mid: '#F9D5C4',
          DEFAULT: '#E07A57',
          dark: '#8F3F24',
        },
        mint: {
          tint: '#E6F6EC',
          mid: '#C7ECD5',
          DEFAULT: '#3DA56D',
          dark: '#1F6B43',
        },
        butter: {
          tint: '#FEF3D4',
          mid: '#FCE29F',
          DEFAULT: '#D89614',
          dark: '#7A5205',
        },
        blush: {
          tint: '#FCE8F0',
          mid: '#F7CEE0',
          DEFAULT: '#D85A8B',
          dark: '#8D2E55',
        },
        sky: {
          tint: '#E8F2FE',
          mid: '#C9E0FC',
          DEFAULT: '#3B82D6',
          dark: '#1E5394',
        },
      },
      fontFamily: {
        sans: ['"Nunito"', '"Plus Jakarta Sans"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', '"Nunito"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', '"Cascadia Code"', 'Consolas', 'monospace'],
      },
      borderRadius: {
        card: '20px',
        hero: '24px',
        squircle: '14px',
      },
      boxShadow: {
        clay: 'var(--shadow-clay-card)',
        'clay-tinted': 'var(--shadow-clay-tinted)',
        'clay-hover': 'var(--shadow-clay-hover)',
        'clay-icon': 'var(--shadow-clay-icon)',
        'clay-inset': 'var(--shadow-clay-inset)',
        'clay-btn': 'var(--shadow-clay-btn)',
      },
    },
  },
  plugins: [],
};
