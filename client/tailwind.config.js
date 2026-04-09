/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        page: '#0F1117',
        card: '#171B26',
        input: '#1E2333',
        accent: '#4F7FFF',
        success: '#2ECC8A',
        warning: '#F5A623',
        error: '#FF5C5C',
      },
      fontFamily: {
        sans: ['DM Sans', 'system-ui', 'sans-serif'],
        mono: ['DM Mono', 'monospace'],
      },
    },
  },
  plugins: [],
};
