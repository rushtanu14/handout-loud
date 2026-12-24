import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { POLICY } from "./server/policy.ts";

const policy: Plugin = {
  name: "policy-in-the-page",
  apply: "build", // while developing, Vite needs scripts of its own in the page
  transformIndexHtml: () => [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: POLICY }, injectTo: "head-prepend" }],
};

export default defineConfig({
  plugins: [react(), tailwindcss(), policy],
  resolve: { alias: { "@": new URL("./web", import.meta.url).pathname } },
  build: { target: "es2024", assetsInlineLimit: 0 }, // the server only allows fonts from files
});
