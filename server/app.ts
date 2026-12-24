import { serveStatic } from "@hono/node-server/serve-static";
import { type Context, Hono } from "hono";
import { compress } from "hono/compress";
import { secureHeaders } from "hono/secure-headers";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { POLICY } from "./policy.ts";

/** Serves the built page and nothing else. No worksheet ever reaches this server. */
export function createApp(dist: string, publicUrl = "") {
  // Sites that show link previews need the picture's full address.
  const html = readFileSync(join(dist, "index.html"), "utf8").replaceAll('"/social.png"', `"${publicUrl}/social.png"`);
  const page = (status: 200 | 404) => (c: Context) => {
    c.header("Cache-Control", "no-cache");
    return c.html(html, status);
  };

  const app = new Hono();
  app.use(compress());
  app.use(
    secureHeaders({
      permissionsPolicy: { camera: [], microphone: [], geolocation: [], displayCapture: [], payment: [], usb: [], serial: [], hid: [], bluetooth: [] },
      strictTransportSecurity: "max-age=31536000",
      xFrameOptions: "DENY",
      crossOriginResourcePolicy: false, // other sites show /social.png
    }),
  );

  app.use(async (c, next) => {
    await next();
    c.header("Content-Security-Policy", `${POLICY}; frame-ancestors 'none'`);
  });

  app.get("/health", (c) => c.json({ ok: true }));
  for (const path of ["/", "/worksheet"]) app.get(path, page(200));
  app.use("/assets/*", async (c, next) => {
    await next();
    if (c.res.ok) c.header("Cache-Control", "public, max-age=31536000, immutable"); // these names change with their contents
  });
  app.use(serveStatic({ root: dist, onFound: (_, c) => c.header("Cache-Control", "no-cache") }));
  app.notFound(page(404));
  return app;
}
