import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { defineConfig, type Plugin, runnerImport } from "vite";
import { POLICY } from "./server/policy.ts";

const resolve = { alias: { "@": new URL("./web", import.meta.url).pathname } };

const policy: Plugin = {
  name: "policy-in-the-page",
  apply: "build", // while developing, Vite needs scripts of its own in the page
  transformIndexHtml: () => [
    { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: POLICY }, injectTo: "head-prepend" },
  ],
};

/**
 * Writes the start page and the page about its limits into files of their own, so both can be read before any script has run.
 * Every other address gets the empty app.html.
 */
const written: Plugin = {
  name: "pages-to-read-at-once",
  apply: "build",
  enforce: "post",
  async generateBundle(_, bundle) {
    const start = bundle["index.html"];
    const letters = Object.keys(bundle).find((name) => /-latin-wght-normal-.*woff2$/.test(name));
    if (start?.type !== "asset" || !letters) throw new Error("The build made no index.html, or no typeface for it.");
    // The typeface comes with the styles, so the first words are not drawn in another one and then again.
    const empty = String(start.source).replace(
      "<script",
      `<link rel="preload" as="font" type="font/woff2" crossorigin href="/${letters}">\n    <script`,
    );
    const bare = empty.replace(/<noscript>.*<\/noscript>/, ""); // these two say it themselves, or need no script
    const load = async <T>(path: string) => (await runnerImport<T>(path, { resolve, logLevel: "warn" })).module;
    const { FirstView } = await load<typeof import("./web/components/lamp/first-view.tsx")>(
      "./web/components/lamp/first-view.tsx",
    );
    const { About } = await load<typeof import("./web/pages/about.tsx")>("./web/pages/about.tsx");
    const fill = (page: ReactNode) => bare.replace('<div id="root"></div>', () => `<div id="root">${renderToString(page)}</div>`);
    start.source = fill(createElement(FirstView));
    this.emitFile({ type: "asset", fileName: "about.html", source: fill(createElement(About)) });
    this.emitFile({ type: "asset", fileName: "app.html", source: empty });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), policy, written],
  resolve,
  // The server only allows fonts from files.
  build: { target: "es2024", assetsInlineLimit: 0, license: { fileName: "licenses.txt" } },
});
