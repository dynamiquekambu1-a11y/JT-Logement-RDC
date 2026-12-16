/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#1d4ed8', 50: '#eff4ff', 100: '#dbe6fe', 600: '#1d4ed8', 700: '#1e40af' },
        ink: { DEFAULT: '#101828', soft: '#667085', line: '#eaecf0', bg: '#f6f8fc' },
      },
      fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'] },
      boxShadow: { card: '0 1px 2px rgba(16,24,40,.06), 0 1px 3px rgba(16,24,40,.08)' },
    },
  },
  plugins: [],
}
