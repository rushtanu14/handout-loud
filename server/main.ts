import { serve } from "@hono/node-server";
import { join } from "node:path";
import { createApp } from "./app.ts";

const app = createApp(join(import.meta.dirname, "../dist"), process.env.PUBLIC_URL);
const server = serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8788) }, ({ port }) => {
  console.log(`Handout Loud is running at http://localhost:${port}`);
});

// Finishes the answers it has started, then leaves. A second signal stops it at once.
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => server.close());
