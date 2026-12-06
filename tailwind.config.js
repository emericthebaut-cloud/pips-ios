/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        surface: {
          50: '#f8fbff',
          100: '#eef5fb',
          200: '#dbeaf4',
          300: '#c0d9eb',
          400: '#7ba8c4',
          500: '#5a8fae',
          900: '#2c4a63',
        },
        brand: {
          50: '#eef7fc',
          100: '#d4ecf7',
          400: '#6db4d4',
          500: '#4d9dc3',
          600: '#3a86ad',
          700: '#2d6a8c',
        },
        accent: {
          pink: '#6db4d4',
          cyan: '#7fc1de',
          yellow: '#4d9dc3',
          green: '#7fc1de',
          coral: '#5a8fae',
          pepper: '#d62828',
          flash: '#ff6b35',
        },
        board: {
          wood: '#3a86ad',
          woodLight: '#4d9dc3',
          olive: '#7fc1de',
          oliveDark: '#4d9dc3',
          ivory: '#f8fbff',
          cream: '#eef5fb',
          terracotta: '#5a8fae',
          cocoa: '#2c4a63',
          checker: '#6db4d4',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Outfit', 'Inter', 'sans-serif'],
      },
      animation: {
        'slide-up': 'slideUp 0.4s cubic-bezier(0.16,1,0.3,1) both',
        'slide-down': 'slideDown 0.4s cubic-bezier(0.16,1,0.3,1) both',
        'slide-in-right': 'slideInRight 0.35s cubic-bezier(0.16,1,0.3,1) both',
        'slide-in-left': 'slideInLeft 0.35s cubic-bezier(0.16,1,0.3,1) both',
        'pop-in': 'popIn 0.35s cubic-bezier(0.34,1.56,0.64,1) both',
        'glow-pulse': 'glowPulse 2s ease-in-out infinite',
        'shimmer': 'shimmer 2.5s linear infinite',
        'flash-broadcast': 'flashBroadcast 1.5s ease-in-out infinite',
        'badge-glow': 'badgeGlow 2s ease-in-out infinite',
        'pulse-slow': 'pulseSlow 2s ease-in-out infinite',
      },
      keyframes: {
        slideUp: {
          '0%': { transform: 'translateY(24px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        slideDown: {
          '0%': { transform: 'translateY(-24px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        slideInRight: {
          '0%': { transform: 'translateX(100%)', opacity: '0' },
          '100%': { transform: 'translateX(0)', opacity: '1' },
        },
        slideInLeft: {
          '0%': { transform: 'translateX(-100%)', opacity: '0' },
          '100%': { transform: 'translateX(0)', opacity: '1' },
        },
        popIn: {
          '0%': { transform: 'scale(0.8)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        glowPulse: {
          '0%, 100%': { boxShadow: '0 0 8px rgba(58,134,173,0.16)' },
          '50%': { boxShadow: '0 0 20px rgba(58,134,173,0.3), 0 0 40px rgba(127,193,222,0.18)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        flashBroadcast: {
          '0%, 100%': { boxShadow: '0 0 8px rgba(77,157,195,0.3)' },
          '50%': { boxShadow: '0 0 24px rgba(77,157,195,0.6), 0 0 48px rgba(77,157,195,0.2)' },
        },
        badgeGlow: {
          '0%, 100%': { boxShadow: '0 0 6px rgba(127,193,222,0.3)' },
          '50%': { boxShadow: '0 0 14px rgba(127,193,222,0.5)' },
        },
        pulseSlow: {
          '0%, 100%': { transform: 'scale(1)', boxShadow: '0 0 8px rgba(255,107,53,0.4)' },
          '50%': { transform: 'scale(1.12)', boxShadow: '0 0 24px rgba(255,107,53,0.7), 0 0 48px rgba(255,107,53,0.3)' },
        },
      },
    },
  },
  plugins: [],
};
