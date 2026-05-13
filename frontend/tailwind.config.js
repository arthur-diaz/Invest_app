/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        dark: {
          bg: "#0a0a0f",
          surface: "#12121a",
          elevated: "#1a1a26",
          border: "#2a2a3d",
          text: "#e8e8f0",
          muted: "#8888aa",
        },
        accent: "#4f7fff",
        positive: "#22c55e",
        negative: "#ef4444",
        warning: "#f59e0b",
      },
      fontFamily: {
        sans: ["Inter", "sans-serif"],
        display: ["DM Sans", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"],
      },
    },
  },
  plugins: [],
};
