import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": new URL("./web", import.meta.url).pathname } },
  build: { target: "es2024", assetsInlineLimit: 0 }, // the server only allows fonts from files
});
