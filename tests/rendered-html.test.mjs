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
  assert.match(html, /Theatre directory/);
  assert.match(html, /Open Street View/);
  assert.match(html, /Quick facts/);
  assert.match(html, /What was on that week\?/);
  assert.match(html, /Building history/);
  assert.match(html, /week-scrubber/);
  assert.doesNotMatch(html, /react-loading-skeleton|SkeletonPreview|codex-preview/);
});

test("keeps all current Broadway rooms and sources wired", async () => {
  const [css, page, layout, room, soundtrackData, atlasData, productionData, weeklyOverridesData, ibdbProductionMedia, ibdbTheatreMedia, productionFeaturedDetails, manifest] = await Promise.all([
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/Room.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/data/show-songs.json", import.meta.url), "utf8"),
    readFile(new URL("../app/data/broadway-atlas.json", import.meta.url), "utf8"),
    readFile(new URL("../app/data/broadway-productions.json", import.meta.url), "utf8"),
    readFile(new URL("../app/data/broadway-weekly-overrides.json", import.meta.url), "utf8"),
    readFile(new URL("../app/data/ibdb-production-media.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/data/ibdb-theatre-media.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/data/production-featured-details.ts", import.meta.url), "utf8"),
    readFile(new URL("../data/seating_manifest.json", import.meta.url), "utf8"),
  ]);

  const soundtrack = JSON.parse(soundtrackData);
  const atlas = JSON.parse(atlasData);
  const productions = JSON.parse(productionData);
  const weeklyOverrides = JSON.parse(weeklyOverridesData);
  const seatingManifest = JSON.parse(manifest);
  const lyceum = atlas.buildings.find((building) => building.building_id === "lyceum");
  const lyric = atlas.buildings.find((building) => building.building_id === "lyric");
  const circle = atlas.buildings.find((building) => building.building_id === "circle-in-the-square");

  assert.equal(atlas.metadata.building_count, 41);
  assert.equal(atlas.buildings.length, 41);
  assert.equal((ibdbTheatreMedia.match(/venueId: \d+/g) ?? []).length, 41);
  assert.ok(atlas.buildings.every((building) => ibdbTheatreMedia.includes(`\"${building.building_id}\"`) || ibdbTheatreMedia.includes(`${building.building_id}:`)));
  assert.equal(seatingManifest.length, 41);
  assert.equal(productions.metadata.theatre_count, 41);
  assert.ok(productions.metadata.production_count >= 1200);
  assert.equal(productions.theatre_production_ids.lyceum.length, 51);
  assert.match(ibdbProductionMedia, /studio-54--brief-encounter/);
  assert.match(ibdbProductionMedia, /brief-encounter-488164/);
  assert.ok(productions.productions.some((production) => production.theatre_id === "lyceum" && production.title === "As Is"));
  assert.equal(productions.theatre_production_ids["circle-in-the-square"].length, 47);
  assert.equal(weeklyOverrides["circle-in-the-square"].weeks.length, 1813);
  assert.equal(soundtrack.Wicked.song, "Defying Gravity");
  assert.equal(soundtrack.Wicked.videoId, "Yf9Bt5WFZKs");
  assert.equal(soundtrack["The Phantom of the Opera"].song, "The Music of the Night");
  assert.ok(soundtrack["The Phantom of the Opera"].videoId);
  assert.equal(soundtrack["Liza's at the Palace...."].song, "Maybe This Time");
  assert.equal(soundtrack["Liza's at the Palace...."].spotifyTrackId, "2Oam4p5G5GfyzLLBuMTJty");
  assert.ok(Object.values(soundtrack).filter((song) => song.applePreviewUrl).length >= 39);
  assert.ok(productions.productions.every((production) => Object.hasOwn(production.stats, "peak_gross")));
  assert.ok(productions.productions.every((production) => Object.hasOwn(production.stats, "peak_attendance")));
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
  assert.match(css, /\.occupancy-panel\.has-production/);
  assert.match(css, /\.view-panel/);
  assert.match(css, /overflow:\s*hidden/);
  assert.match(css, /\.history-section/);
  assert.match(css, /\.street-layout/);
  assert.match(css, /\.show-layout/);
  assert.match(css, /\.player-frame/);
  assert.match(css, /\.show-production-file/);
  assert.match(css, /\.show-sound/);
  assert.match(css, /\.audio-preview-player/);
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
  assert.match(room, /occupancy-panel\$\{selectedProduction/);
  assert.match(room, /Productions/);
  assert.match(room, /playStats/);
  assert.match(room, /ProductionDetail/);
  assert.match(room, /broadway-productions/);
  assert.match(room, /ibdb-theatre-media/);
  assert.match(room, /ibdb-production-media/);
  assert.match(room, /production-featured-details/);
  assert.match(room, /open\.spotify\.com\/embed\/track/);
  assert.match(room, /Official Apple Music preview/);
  assert.match(productionFeaturedDetails, /palace--liza-s-at-the-palace/);
  assert.match(productionFeaturedDetails, /2009 Tony Award/);
  assert.match(room, /Production image: IBDB record/);
  assert.doesNotMatch(room, /House image: IBDB theatre archive/);

  await assert.rejects(access(new URL("app/_sites-preview", templateRoot)));
});
