import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createApp } from "./app.ts";

const dist = mkdtempSync(join(tmpdir(), "handout-loud-"));
mkdirSync(join(dist, "assets"));
for (const name of ["index", "about", "app"])
  writeFileSync(join(dist, `${name}.html`), `<meta property="og:image" content="/social.jpg"><div id="root">${name}</div>`);
writeFileSync(join(dist, "assets/page-abc123.js"), "1;".repeat(2000));
writeFileSync(join(dist, "robots.txt"), "User-agent: *");
after(() => rmSync(dist, { recursive: true }));

const app = createApp(dist, "https://example.org/");

test("every address opens its own page, and the preview picture has its full address", async () => {
  for (const [path, name] of [
    ["/", "index"],
    ["/about", "about"],
    ["/worksheet", "app"],
  ]) {
    const answer = await app.request(path);
    assert.equal(answer.status, 200);
    assert.equal(answer.headers.get("cache-control"), "no-cache");
    assert.equal(
      await answer.text(),
      `<meta property="og:image" content="https://example.org/social.jpg"><div id="root">${name}</div>`,
    );
  }
});

test("an address that does not exist shows the page with a 404 status", async () => {
  for (const path of ["/nope", "/assets/gone-abc123.js", "/..%2f..%2fpackage.json"]) {
    const answer = await app.request(path);
    assert.equal(answer.status, 404, path);
    assert.equal(answer.headers.get("cache-control"), "no-cache", path);
    assert.match(await answer.text(), /id="root">app</);
  }
});

test("files with a hash in their name are kept for a year, others are checked each time", async () => {
  const hashed = await app.request("/assets/page-abc123.js", { headers: { "Accept-Encoding": "gzip" } });
  assert.equal(hashed.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(hashed.headers.get("content-encoding"), "gzip");
  assert.match(hashed.headers.get("content-type")!, /javascript/);
  assert.equal((await app.request("/robots.txt")).headers.get("cache-control"), "no-cache");
});

test("every answer carries strict headers with nothing remote in them", async () => {
  for (const path of ["/", "/nope", "/robots.txt", "/health"]) {
    const { headers } = await app.request(path);
    const policy = headers.get("content-security-policy")!;
    assert.match(policy, /default-src 'none'/);
    assert.match(policy, /frame-ancestors 'none'/);
    assert.match(policy, /base-uri 'none'/);
    assert.match(policy, /form-action 'none'/);
    assert.match(policy, /script-src 'self' 'sha256-[\w+/]+='(;|$)/);
    assert.doesNotMatch(policy, /https?:|\*|unsafe-eval/);
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("referrer-policy"), "no-referrer");
    assert.match(headers.get("permissions-policy")!, /microphone=\(\)/);
  }
});

test("/health answers for the host", async () => {
  const answer = await app.request("/health");
  assert.equal(answer.status, 200);
  assert.deepEqual(await answer.json(), { ok: true });
});

test("the settings for a plain file host send the same headers as this server", async () => {
  const sent = Object.fromEntries((await app.request("/")).headers);
  for (const own of ["cache-control", "content-type", "vary"]) delete sent[own]; // about one file, not about safety
  const settings = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
  const written = Object.fromEntries(settings.headers[0].headers.map(({ key, value }: Record<string, string>) => [key, value]));
  assert.deepEqual(written, sent);
  assert.equal(written["cross-origin-opener-policy"], "same-origin"); // a page opened from here gets no hold on this one
});
