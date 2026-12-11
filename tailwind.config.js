/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '[data-theme="dark"], [data-theme="amoled"]'],
  theme: {
    extend: {
      colors: {
        fondo: 'var(--color-fondo)',
        superficie: 'var(--color-superficie)',
        texto: 'var(--color-texto)',
        suave: 'var(--color-texto-suave)',
        borde: 'var(--color-borde)',
        acento: 'var(--color-acento)',
      },
      fontFamily: {
        app: 'var(--fuente-app)',
      },
    },
  },
  plugins: [],
};
