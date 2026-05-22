import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "var(--ink)",
        paper: "var(--paper)",
        accent: "var(--accent)",
        warm: "var(--warm)",
        line: "var(--line)",
      },
      fontFamily: {
        sans: ["IBM Plex Sans JP", "Hiragino Sans", "sans-serif"],
        display: ["Avenir Next", "IBM Plex Sans JP", "sans-serif"],
      },
      boxShadow: {
        panel: "0 20px 60px rgba(17, 24, 39, 0.08)",
      },
    },
  },
  plugins: [],
} satisfies Config;
