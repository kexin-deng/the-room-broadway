import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const developmentPreviewMeta =
  /<meta(?=[^>]*\bname=["']codex-preview["'])(?=[^>]*\bcontent=["']development["'])[^>]*>/i;
const templateRoot = new URL("../", import.meta.url);

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request("http://localhost/", {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the Lyceum room app", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.doesNotMatch(html, developmentPreviewMeta);
  assert.match(html, /<title>The Room \| Lyceum Theatre<\/title>/i);
  assert.match(html, /Broadway occupancy archive/);
  assert.match(html, /Lyceum Theatre/);
  assert.match(html, /week-scrubber/);
  assert.match(html, /The Play That Goes Wrong/);
  assert.doesNotMatch(html, /react-loading-skeleton|SkeletonPreview|codex-preview/);
});

test("keeps the room data and app shell wired to real sources", async () => {
  const [css, page, layout, packageJson, data] = await Promise.all([
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../app/data/lyceum-room.json", import.meta.url), "utf8"),
  ]);

  const room = JSON.parse(data);

  assert.equal(room.metadata.theatre, "Lyceum Theatre");
  assert.equal(room.metadata.extracted_seat_count, 917);
  assert.equal(room.weeks.length, 1813);
  assert.equal(room.metadata.active_weeks, 810);
  assert.equal(room.metadata.dark_weeks, 1003);
  assert.ok(Math.abs(room.metadata.capacity_delta_pct) < 0.05);
  assert.match(room.metadata.source_pdf, /Lyceum_BE_MORE_CHILL\.pdf$/);
  assert.match(room.notes.join(" "), /overhangs/);

  assert.match(page, /export const metadata:\s*Metadata/);
  assert.match(page, /import Room from "\.\/Room"/);
  assert.match(page, /<Room \/>/);
  assert.match(layout, /title:\s*"The Room \| Lyceum Theatre"/);
  assert.match(css, /\.seat-map/);
  assert.match(css, /\.week-ticks/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  assert.doesNotMatch(page, /codex-preview|SkeletonPreview|_sites-preview/);
  assert.doesNotMatch(layout, /codex-preview|_sites-preview|themeColor|\bViewport\b/);

  await assert.rejects(
    access(new URL("app/_sites-preview", templateRoot)),
  );
});
