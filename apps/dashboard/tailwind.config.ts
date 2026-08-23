import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        bg: {
          base: "#09090B",
          surface: "#0F0F12",
          elevated: "#16161A",
          overlay: "rgba(9,9,11,0.8)",
        },
        border: {
          DEFAULT: "rgba(255,255,255,0.06)",
          hover: "rgba(255,255,255,0.14)",
          active: "rgba(255,255,255,0.20)",
          accent: "rgba(139,92,246,0.4)",
        },
        fg: {
          primary: "#F4F4F5",
          secondary: "#A1A1AA",
          muted: "#71717A",
          faint: "#52525B",
        },
        accent: {
          DEFAULT: "#8B5CF6",
          hover: "#7C3AED",
          muted: "rgba(139,92,246,0.12)",
          foreground: "#E0E0FF",
        },
        status: {
          success: "#10B981",
          warning: "#D97706",
          error: "#F43F5E",
          info: "#06B6D4",
          live: "#A3E635",
        },
        band: {
          critical: "#F43F5E",
          hot: "#D97706",
          review: "#8B5CF6",
          store: "#71717A",
        },
      },
      fontFamily: {
        sans: [
          "Geist",
          "-apple-system",
          "BlinkMacSystemFont",
          "SF Pro Display",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "Geist Mono",
          "SF Mono",
          "JetBrains Mono",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
      },
      borderRadius: {
        card: "10px",
        ui: "6px",
        pill: "9999px",
      },
      boxShadow: {
        "glow-accent": "0 0 20px rgba(139,92,246,0.08), 0 0 60px rgba(139,92,246,0.04)",
        "glow-live": "0 0 8px rgba(163,230,53,0.4)",
        "card-hover": "0 4px 12px rgba(0,0,0,0.25)",
        "modal": "0 8px 24px rgba(0,0,0,0.4)",
      },
      keyframes: {
        shimmer: {
          "0%": { backgroundPosition: "200% 0" },
          "100%": { backgroundPosition: "-200% 0" },
        },
        fadeSlideIn: {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "pulse-glow": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.5" },
        },
      },
      animation: {
        shimmer: "shimmer 1.5s infinite",
        "fade-slide-in": "fadeSlideIn 300ms cubic-bezier(0.2, 0, 0, 1) both",
        "pulse-glow": "pulse-glow 2s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
export default config;
