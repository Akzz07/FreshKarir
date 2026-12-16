import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        teal: {
          primary: '#0F8B76',
          soft: '#E3F4F0',
          softest: '#DDF3EE',
          dark: '#0B5F52',
        },
        forest: {
          dark: '#0B3D36',
          deep: '#062622',
        },
        app: {
          bg: '#F6F8F7',
          surface: '#FFFFFF',
          border: '#E3EAE8',
          borderMuted: '#DCE4E2',
          text: '#0F172A',
          muted: '#64748B',
        },
      },
      fontFamily: {
        sans: ['var(--font-sans)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'Menlo', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 3px rgba(15, 23, 42, 0.05), 0 1px 2px rgba(15, 23, 42, 0.03)',
        floating: '0 12px 32px -8px rgba(11, 61, 54, 0.15), 0 4px 12px -2px rgba(11, 61, 54, 0.08)',
      },
      borderRadius: {
        pill: '999px',
      },
    },
  },
  plugins: [],
};

export default config;
