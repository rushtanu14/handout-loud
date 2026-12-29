import { serveStatic } from "@hono/node-server/serve-static";
import { type Context, Hono } from "hono";
import { compress } from "hono/compress";
import { secureHeaders } from "hono/secure-headers";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { POLICY } from "./policy.ts";

/** Serves the built page and nothing else. No worksheet ever reaches this server. */
export function createApp(dist: string, publicUrl = "") {
  const page = (file: string, status: 200 | 404 = 200) => {
    // Sites that show link previews need the picture's full address.
    const html = readFileSync(join(dist, file), "utf8").replaceAll(
      '"/social.jpg"',
      `"${publicUrl.replace(/\/+$/, "")}/social.jpg"`,
    );
    return (c: Context) => {
      c.header("Cache-Control", "no-cache");
      return c.html(html, status);
    };
  };

  const app = new Hono();
  app.use(compress());
  app.use(
    secureHeaders({
      permissionsPolicy: {
        camera: [],
        microphone: [],
        geolocation: [],
        displayCapture: [],
        payment: [],
        usb: [],
        serial: [],
        hid: [],
        bluetooth: [],
      },
      strictTransportSecurity: "max-age=31536000",
      xFrameOptions: "DENY",
      crossOriginResourcePolicy: false, // other sites show /social.jpg
    }),
  );

  app.use(async (c, next) => {
    await next();
    c.header("Content-Security-Policy", `${POLICY}; frame-ancestors 'none'`);
  });

  app.get("/health", (c) => c.json({ ok: true }));
  // Two pages come with their words in them. The others are filled in by the script.
  app.get("/", page("index.html"));
  app.get("/about", page("about.html"));
  app.get("/worksheet", page("app.html"));
  app.use("/assets/*", async (c, next) => {
    await next();
    if (c.res.ok) c.header("Cache-Control", "public, max-age=31536000, immutable"); // these names change with their contents
  });
  app.use(serveStatic({ root: dist, onFound: (_, c) => c.header("Cache-Control", "no-cache") }));
  app.notFound(page("app.html", 404));
  return app;
}
