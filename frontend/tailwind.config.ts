import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      boxShadow: {
        card: '0 1px 2px 0 rgb(24 24 27 / 0.04)',
        'card-hover': '0 4px 12px -2px rgb(24 24 27 / 0.08)',
        modal: '0 20px 45px -12px rgb(9 9 11 / 0.22)',
      },
      keyframes: {
        'ui-fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'ui-scale-in': {
          '0%': { opacity: '0', transform: 'scale(0.96) translateY(4px)' },
          '100%': { opacity: '1', transform: 'scale(1) translateY(0)' },
        },
        'ui-slide-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'ui-fade-in': 'ui-fade-in 150ms ease-out forwards',
        'ui-scale-in': 'ui-scale-in 180ms cubic-bezier(0.16, 1, 0.3, 1) forwards',
        'ui-slide-up': 'ui-slide-up 200ms cubic-bezier(0.16, 1, 0.3, 1) forwards',
      },
    },
  },
  plugins: [],
};

export default config;
