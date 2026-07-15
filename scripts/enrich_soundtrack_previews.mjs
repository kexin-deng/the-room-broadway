import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const soundtrackPath = resolve(root, "app/data/show-songs.json");
const delay = (milliseconds) => new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));

function normalize(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function includesTerm(haystack, needle) {
  return needle.length >= 4 && haystack.includes(needle);
}

function scoreCandidate(showTitle, song, candidate) {
  const show = normalize(showTitle);
  const track = normalize(song);
  const candidateTrack = normalize(candidate.trackName);
  const collection = normalize(candidate.collectionName);

  let score = 0;
  if (candidateTrack === track) score += 12;
  if (candidateTrack.startsWith(track) || track.startsWith(candidateTrack)) score += 6;
  if (includesTerm(collection, show)) score += 18;
  if (collection.includes("broadway") || collection.includes("original cast")) score += 3;
  if (candidate.previewUrl) score += 2;
  return score;
}

async function getCandidates(showTitle, song) {
  const query = encodeURIComponent(`${showTitle} ${song} original cast recording`);
  const response = await fetch(`https://itunes.apple.com/search?term=${query}&entity=song&limit=25&country=us`);
  if (!response.ok) {
    throw new Error(`Apple Music search failed with ${response.status}`);
  }
  const payload = await response.json();
  return (payload.results ?? [])
    .filter((candidate) => candidate.kind === "song" && candidate.previewUrl)
    .map((candidate) => ({ candidate, score: scoreCandidate(showTitle, song, candidate) }))
    .sort((left, right) => right.score - left.score);
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const refresh = process.argv.includes("--refresh");
  const soundtrack = JSON.parse(await readFile(soundtrackPath, "utf8"));
  const entries = Object.entries(soundtrack).filter(([, song]) => !song.videoId && !song.spotifyTrackId && (refresh || !song.applePreviewUrl));
  const accepted = [];
  const unresolved = [];

  for (const [showTitle, song] of entries) {
    try {
      const [best] = await getCandidates(showTitle, song.song);
      if (!best || best.score < 32) {
        unresolved.push({ showTitle, song: song.song, score: best?.score ?? 0 });
      } else {
        accepted.push({ showTitle, song, candidate: best.candidate, score: best.score });
      }
    } catch (error) {
      unresolved.push({ showTitle, song: song.song, error: error instanceof Error ? error.message : String(error) });
    }
    await delay(150);
  }

  if (!dryRun) {
    for (const { showTitle, song, candidate } of accepted) {
      soundtrack[showTitle] = {
        ...song,
        artist: candidate.artistName,
        album: candidate.collectionName,
        applePreviewUrl: candidate.previewUrl,
        appleTrackUrl: candidate.trackViewUrl,
        artworkUrl: candidate.artworkUrl100?.replace("/100x100bb.jpg", "/600x600bb.jpg"),
        trackSeconds: Math.round((candidate.trackTimeMillis ?? 0) / 1000) || undefined,
      };
      delete soundtrack[showTitle].previewSeconds;
    }
    await writeFile(soundtrackPath, `${JSON.stringify(soundtrack, null, 2)}\n`);
  }

  console.log(JSON.stringify({ checked: entries.length, accepted: accepted.map(({ showTitle, candidate, score }) => ({ showTitle, track: candidate.trackName, album: candidate.collectionName, score })), unresolved }, null, 2));
}

await main();
