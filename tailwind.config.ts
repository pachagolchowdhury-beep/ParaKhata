import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        ink: "#17222B",
        paper: "#EAEFEE",
        rule: "#C7D2D0",
        due: "#B3261E",
        paid: "#1F7A53",
        stamp: "#2E4A9E",
        turmeric: "#C98A0B",
      },
      fontFamily: {
        serif: ['"Source Serif 4"', "Charter", "Georgia", "serif"],
        sans: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
export default config;
