/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#14211b",
        mist: "#5d6b64",
        paper: "#f3f6f4",
        brand: {
          50: "rgb(var(--brand-50, 232 246 240) / <alpha-value>)",
          100: "rgb(var(--brand-100, 201 234 220) / <alpha-value>)",
          600: "rgb(var(--brand-600, 13 122 85) / <alpha-value>)",
          700: "rgb(var(--brand-700, 11 98 68) / <alpha-value>)",
          800: "rgb(var(--brand-800, 8 72 51) / <alpha-value>)",
        },
        ambercta: "#e39b12",
      },
      boxShadow: {
        card: "0 1px 2px rgba(20,33,27,.06), 0 10px 30px rgba(20,33,27,.05)",
      },
      fontFamily: {
        sans: ["Noto Sans", "Segoe UI", "sans-serif"],
      },
    },
  },
  plugins: [],
};

