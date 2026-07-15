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

test("server-renders the Broadway atlas", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.doesNotMatch(html, developmentPreviewMeta);
  assert.match(html, /<title>The Room \| Broadway Theatre Archive<\/title>/i);
  assert.match(html, /The room changes names\. The seats remain\./);
  assert.match(html, /Open Broadway map/);
  assert.match(html, /Broadway theatre archive/);
  assert.match(html, /view-window/);
  assert.match(html, /Lyceum Theatre/);
  assert.match(html, /Find the entrance, then enter the room\./);
  assert.match(html, /Open Google Street View/);
  assert.match(html, /1940s\.NYC/);
  assert.match(html, /What was on that week\?/);
  assert.match(html, /Building history/);
  assert.match(html, /week-scrubber/);
  assert.doesNotMatch(html, /react-loading-skeleton|SkeletonPreview|codex-preview/);
});

test("keeps all current Broadway rooms and sources wired", async () => {
  const [css, page, layout, room, soundtrackData, atlasData, manifest] = await Promise.all([
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/Room.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/data/show-songs.json", import.meta.url), "utf8"),
    readFile(new URL("../app/data/broadway-atlas.json", import.meta.url), "utf8"),
    readFile(new URL("../data/seating_manifest.json", import.meta.url), "utf8"),
  ]);

  const soundtrack = JSON.parse(soundtrackData);
  const atlas = JSON.parse(atlasData);
  const seatingManifest = JSON.parse(manifest);
  const lyceum = atlas.buildings.find((building) => building.building_id === "lyceum");
  const lyric = atlas.buildings.find((building) => building.building_id === "lyric");
  const circle = atlas.buildings.find((building) => building.building_id === "circle-in-the-square");

  assert.equal(atlas.metadata.building_count, 41);
  assert.equal(atlas.buildings.length, 41);
  assert.equal(seatingManifest.length, 41);
  assert.equal(soundtrack.Wicked.song, "Defying Gravity");
  assert.equal(soundtrack.Wicked.videoId, "Yf9Bt5WFZKs");
  assert.equal(soundtrack["The Phantom of the Opera"].song, "The Music of the Night");
  assert.ok(soundtrack["The Phantom of the Opera"].videoId);
  assert.ok(atlas.metadata.ready_count >= 15);
  assert.equal(lyceum.current_name, "Lyceum Theatre");
  assert.ok(lyceum.weeks.length >= 1800);
  assert.ok(lyceum.name_history.length >= 1);
  assert.deepEqual(lyric.aliases, [
    "Ford Center for the Performing Arts",
    "Hilton Theatre",
    "Foxwoods Theatre",
    "Lyric Theatre",
  ]);
  assert.equal(circle.status, "excluded");
  assert.match(circle.reason, /Thrust stage/);

  assert.match(page, /<Room \/>/);
  assert.match(layout, /title:\s*"The Room \| Broadway Theatre Archive"/);
  assert.match(css, /\.theatre-picker/);
  assert.match(css, /\.broadway-map-overlay/);
  assert.match(css, /\.broadway-map-image/);
  assert.match(css, /\.map-building-node/);
  assert.match(css, /\.heatmap-cell/);
  assert.match(css, /\.play-legend/);
  assert.match(css, /\.view-panel/);
  assert.match(css, /overflow:\s*hidden/);
  assert.match(css, /\.history-section/);
  assert.match(css, /\.street-layout/);
  assert.match(css, /\.show-layout/);
  assert.match(css, /\.player-frame/);
  assert.match(css, /\.seat-map/);
  assert.match(css, /\.week-ticks/);
  assert.match(room, /youtube-nocookie\.com\/embed/);
  assert.match(room, /seat lighting timeline/);
  assert.match(room, /Choose a theatre/);
  assert.match(room, /broadway-district-map-illustrated\.png/);
  assert.match(room, /broadway-district-map\.png/);
  assert.match(room, /map-view-toggle/);
  assert.match(room, /mapSlots/);
  assert.match(room, /Attendance heatmap/);
  assert.match(room, /Productions/);
  assert.match(room, /playStats/);

  await assert.rejects(access(new URL("app/_sites-preview", templateRoot)));
});
