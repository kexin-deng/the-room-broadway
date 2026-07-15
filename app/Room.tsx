"use client";

import { type CSSProperties, useEffect, useState } from "react";
import rawAtlas from "./data/broadway-atlas.json";
import rawProductions from "./data/broadway-productions.json";
import rawWeeklyOverrides from "./data/broadway-weekly-overrides.json";
import showSongs from "./data/show-songs.json";

type Seat = {
  section: string;
  row: string;
  seat: string;
  segment: string;
  x: number;
  y: number;
  rank: number;
};

type Week = {
  week_ending: string;
  show: string | null;
  theatre_name: string | null;
  gross: number | null;
  attendance: number | null;
  capacity_pct: number | null;
  avg_ticket_price: number | null;
  top_ticket_price: number | null;
  performances: number | null;
  previews: number | null;
};

type HistoryEvent = {
  name: string;
  start: string;
  end: string;
};

type ImageInfo = {
  title: string;
  url: string;
  page_url: string;
  year: number | null;
  caption?: string;
  license: string | null;
};

type Building = {
  building_id: string;
  current_name: string;
  chart_name?: string;
  status: "ready" | "review" | "excluded";
  reason: string;
  aliases: string[];
  name_history?: HistoryEvent[];
  address?: string;
  source_pdf?: string;
  source_index?: string;
  published_capacity?: number | null;
  extracted_seat_count?: number;
  capacity_delta_pct?: number | null;
  date_start?: string;
  date_end?: string;
  observed_start?: string | null;
  observed_end?: string | null;
  active_weeks?: number;
  dark_weeks?: number;
  price_min?: number;
  price_max?: number;
  initial_index?: number;
  notes?: string[];
  page?: { width: number; height: number };
  seats: Seat[];
  weeks: Week[];
  history_images?: {
    query: string;
    current: ImageInfo | null;
    historic: ImageInfo | null;
  };
}

type AtlasPayload = {
  metadata: {
    date_start: string;
    date_end: string;
    week_count: number;
    building_count: number;
    ready_count: number;
    price_min: number;
    price_max: number;
    caveat: string;
    source_pdf_index: string;
    grosses_source: string;
  };
  buildings: Building[];
};

type ShowSong = {
  song: string;
  query: string;
  videoId?: string;
};

type ProductionRecord = {
  id: string;
  theatre_id: string;
  theatre_name: string;
  historical_theatre_names: string[];
  title: string;
  kind: "musical" | "production";
  metadata_status: "soundtrack-curated" | "weekly-archive-only";
  stats: {
    first_week: string;
    last_week: string;
    weeks_recorded: number;
    performances: number;
    attendance: number;
    gross: number;
    mean_capacity_pct: number | null;
    mean_avg_ticket_price: number | null;
    peak_capacity_pct: number | null;
  };
  runs: Array<{
    start: string;
    end: string;
    weeks_recorded: number;
    performances: number;
  }>;
  week_indices: number[];
  soundtrack: ShowSong | null;
  sources: {
    weekly_archive: string;
    production_metadata: string;
  };
};

type ProductionPayload = {
  productions: ProductionRecord[];
};

type WeeklyOverridePayload = Record<string, { aliases: string[]; weeks: Week[] }>;

type ViewName = "street" | "room" | "show" | "history";
type MapViewName = "illustrated" | "district";

const atlas = rawAtlas as AtlasPayload;
const productionIndex = rawProductions as ProductionPayload;
const weeklyOverrides = rawWeeklyOverrides as WeeklyOverridePayload;
const soundtrack = showSongs as Record<string, ShowSong>;
const productionsById = new Map(productionIndex.productions.map((production) => [production.id, production]));
const initialBuilding = atlas.buildings.find((building) => building.building_id === "lyceum") ?? atlas.buildings[0];

const mapArtworks: Record<MapViewName, {
  nextLabel: string;
  src: string;
  alt: string;
  aspect: string;
  widthFactor: number;
}> = {
  illustrated: {
    nextLabel: "District map",
    src: "/broadway-district-map-illustrated.png",
    alt: "Illustrated map of the Broadway theatre district in New York",
    aspect: "2053 / 3000",
    widthFactor: 2053 / 3000,
  },
  district: {
    nextLabel: "Illustrated map",
    src: "/broadway-district-map.png",
    alt: "Block map of Broadway theatres between 41st and 56th Streets",
    aspect: "3 / 4",
    widthFactor: 0.75,
  },
};

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const number = new Intl.NumberFormat("en-US");

function formatDate(value: string | null | undefined) {
  if (!value || value === "Current chart") {
    return value ?? "-";
  }
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function pct(value: number | null | undefined) {
  if (value == null) {
    return "dark";
  }
  return `${Math.round(value * 100)}%`;
}

function mix(a: number, b: number, t: number) {
  return Math.round(a + (b - a) * t);
}

function colorFromPrice(price: number | null) {
  if (price == null) {
    return "#6f7780";
  }

  const min = atlas.metadata.price_min;
  const max = atlas.metadata.price_max;
  const t = Math.max(0, Math.min(1, (price - min) / (max - min || 1)));
  const stops = [
    [78, 196, 165],
    [246, 202, 99],
    [236, 82, 106],
  ];
  const local = t < 0.55 ? t / 0.55 : (t - 0.55) / 0.45;
  const from = t < 0.55 ? stops[0] : stops[1];
  const to = t < 0.55 ? stops[1] : stops[2];
  return `rgb(${mix(from[0], to[0], local)}, ${mix(from[1], to[1], local)}, ${mix(from[2], to[2], local)})`;
}

function sectionClass(section: string) {
  return section.toLowerCase().replace(/\s+/g, "-");
}

function sectionLabel(section: string) {
  if (section === "Left Boxes" || section === "Right Boxes") {
    return "Boxes";
  }
  return section;
}

function imageCaption(image: ImageInfo, fallback: string) {
  const licenseSuffix = image.license ? ` / ${image.license}` : "";
  if (image.caption) {
    return `${image.caption}${licenseSuffix}`;
  }
  if (image.year) {
    return `${fallback}, ${image.year}${licenseSuffix}`;
  }
  return `${fallback}${licenseSuffix}`;
}

type MapSlot = {
  row: number;
  col: number;
};

type PlayStat = {
  id: string;
  name: string;
  weeks: number;
  performances: number;
  firstIndex: number;
  firstWeek: string;
  lastWeek: string;
  color: string;
};

const mapSlots: Record<string, MapSlot> = {
  "studio-54": { row: 1, col: 6 },
  "neil-simon": { row: 1, col: 2 },
  broadway: { row: 1, col: 8 },
  gershwin: { row: 2, col: 5 },
  ambassador: { row: 2, col: 2 },
  "eugene-oneill": { row: 2, col: 7 },
  "james-earl-jones": { row: 3, col: 2 },
  longacre: { row: 3, col: 4 },
  "walter-kerr": { row: 3, col: 6 },
  "circle-in-the-square": { row: 3, col: 8 },
  "samuel-j-friedman": { row: 4, col: 2 },
  "ethel-barrymore": { row: 4, col: 4 },
  "lena-horne": { row: 4, col: 6 },
  lyric: { row: 4, col: 8 },
  "lunt-fontanne": { row: 5, col: 1 },
  marquis: { row: 5, col: 3 },
  "richard-rodgers": { row: 5, col: 5 },
  palace: { row: 5, col: 8 },
  "al-hirschfeld": { row: 6, col: 1 },
  "bernard-b-jacobs": { row: 6, col: 2 },
  booth: { row: 6, col: 3 },
  broadhurst: { row: 6, col: 4 },
  imperial: { row: 6, col: 5 },
  "john-golden": { row: 6, col: 6 },
  lyceum: { row: 6, col: 7 },
  minskoff: { row: 6, col: 8 },
  "music-box": { row: 7, col: 1 },
  majestic: { row: 7, col: 2 },
  shubert: { row: 7, col: 3 },
  "st-james": { row: 7, col: 4 },
  "gerald-schoenfeld": { row: 7, col: 5 },
  "helen-hayes": { row: 7, col: 6 },
  hudson: { row: 7, col: 7 },
  belasco: { row: 7, col: 8 },
  "todd-haimes": { row: 8, col: 1 },
  "new-amsterdam": { row: 8, col: 2 },
  "stephen-sondheim": { row: 8, col: 3 },
  nederlander: { row: 8, col: 4 },
  "vivian-beaumont": { row: 8, col: 5 },
  "winter-garden": { row: 8, col: 7 },
  "august-wilson": { row: 8, col: 8 },
};

const playPalette = ["#2aa889", "#e0a638", "#e8665f", "#7198d1", "#d77aaf", "#7fbd5d", "#d98d4f", "#8f83c6", "#3faaa9", "#d05f89"];

function compactTheatreName(name: string) {
  return name.replace(/ Theatre$| Theater$/, "");
}

function heatmapColumn(value: string) {
  const date = new Date(`${value}T00:00:00`);
  const start = new Date(date.getFullYear(), 0, 1);
  return Math.max(1, Math.min(53, Math.floor((date.getTime() - start.getTime()) / (7 * 24 * 60 * 60 * 1000)) + 1));
}

function rgbaFromHex(hex: string, alpha: number) {
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function productionIdFor(theatreId: string, title: string) {
  return `${theatreId}--${title.toLowerCase().replace(/&/g, "and")}`
    .replace(/[^a-z0-9]/g, "-")
    .replace(/^-+|-+$/g, "");
}

function ProductionDetail({
  production,
  color,
  onClose,
  onViewArchive,
}: {
  production: ProductionRecord;
  color: string;
  onClose: () => void;
  onViewArchive: () => void;
}) {
  const song = production.soundtrack;
  const embedUrl = song?.videoId
    ? `https://www.youtube-nocookie.com/embed/${song.videoId}?rel=0&modestbranding=1&playsinline=1`
    : null;

  return (
    <aside className="production-detail" aria-label={`${production.title} production detail`}>
      <div className="production-detail-heading">
        <p className="eyebrow">Selected production / {production.kind}</p>
        <button type="button" className="production-detail-close" onClick={onClose} aria-label="Close production detail" title="Close production detail">×</button>
      </div>
      <div className="production-art" style={{ "--production-color": color } as CSSProperties} aria-hidden="true">
        <strong>{production.title.slice(0, 1)}</strong>
        <span>Broadway archive</span>
      </div>
      <div className="production-detail-title">
        <h3>{production.title}</h3>
        <p>{production.theatre_name} / {formatDate(production.stats.first_week)} - {formatDate(production.stats.last_week)}</p>
      </div>
      <div className="production-stat-grid">
        <div><span>Recorded weeks</span><strong>{number.format(production.stats.weeks_recorded)}</strong></div>
        <div><span>Performances</span><strong>{number.format(production.stats.performances)}</strong></div>
        <div><span>Mean occupancy</span><strong>{pct(production.stats.mean_capacity_pct)}</strong></div>
        <div><span>Gross archive</span><strong>{currency.format(production.stats.gross)}</strong></div>
      </div>
      <p className="production-detail-copy">
        This production is organized from the weekly Broadway grosses archive. The colored weeks at left show its recorded run inside {production.theatre_name}; gaps remain dark when the archive has no row for the title.
      </p>
      <div className="production-runs">
        <div className="production-section-label">Recorded runs</div>
        {production.runs.map((run, index) => (
          <div className="production-run" key={`${run.start}-${run.end}`}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <strong>{formatDate(run.start)} - {formatDate(run.end)}</strong>
            <small>{number.format(run.weeks_recorded)} weeks / {number.format(run.performances)} performances</small>
          </div>
        ))}
      </div>
      {song ? (
        <div className="production-soundtrack">
          <div className="production-section-label">Original production soundtrack</div>
          <strong>{song.song}</strong>
          {embedUrl ? (
            <div className="production-player">
              <iframe
                src={embedUrl}
                title={`${song.song} from ${production.title}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>
          ) : (
            <span className="production-soundtrack-note">A representative recording is indexed; an embeddable source is not curated yet.</span>
          )}
        </div>
      ) : null}
      <div className="production-detail-actions">
        <button type="button" className="primary-link" onClick={onViewArchive}>View production in archive <span aria-hidden="true">↗</span></button>
        <a className="secondary-link" href={production.sources.production_metadata} target="_blank" rel="noreferrer">Open IBDB source <span aria-hidden="true">↗</span></a>
      </div>
    </aside>
  );
}

export default function Room() {
  const [selectedId, setSelectedId] = useState(initialBuilding.building_id);
  const [weekIndex, setWeekIndex] = useState(initialBuilding.initial_index ?? 0);
  const [playing, setPlaying] = useState(false);
  const [hoveredSeat, setHoveredSeat] = useState<Seat | null>(null);
  const [activeView, setActiveView] = useState<ViewName>("street");
  const [mapOpen, setMapOpen] = useState(false);
  const [mapView, setMapView] = useState<MapViewName>("illustrated");
  const [heatmapOpen, setHeatmapOpen] = useState(false);
  const [selectedProductionId, setSelectedProductionId] = useState<string | null>(null);

  const building = atlas.buildings.find((candidate) => candidate.building_id === selectedId) ?? initialBuilding;
  const weeks = weeklyOverrides[building.building_id]?.weeks ?? building.weeks;
  const mapArtwork = mapArtworks[mapView];
  const selectedPosition = Math.max(0, atlas.buildings.findIndex((candidate) => candidate.building_id === selectedId));
  const week = weeks[Math.min(weekIndex, weeks.length - 1)] ?? weeks[0];
  const song = week.show ? soundtrack[week.show] : null;
  const streetAddress = `${building.address || building.current_name}, New York, NY`;
  const streetViewUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(streetAddress)}`;
  const archivesUrl = `https://www.google.com/search/?q=${encodeURIComponent(`${building.current_name} ${building.address || "New York"} NYC tax photo`)}`;
  const embedUrl = song?.videoId
    ? `https://www.youtube-nocookie.com/embed/${song.videoId}?rel=0&modestbranding=1&playsinline=1`
    : null;
  const isDark = week.capacity_pct == null;
  const renderedCapacity = week.capacity_pct == null ? 0 : Math.min(1, week.capacity_pct);
  const litSeats = Math.round(renderedCapacity * building.seats.length);
  const seatColor = colorFromPrice(week.avg_ticket_price);
  const hasGeometry = building.seats.length > 0;

  const playStats = (() => {
    const stats = new Map<string, Omit<PlayStat, "color">>();
    weeks.forEach((record, index) => {
      if (!record.show) {
        return;
      }
      const current = stats.get(record.show);
      if (current) {
        current.weeks += 1;
        current.performances += record.performances ?? 0;
        current.lastWeek = record.week_ending;
        return;
      }
      stats.set(record.show, {
        id: productionIdFor(building.building_id, record.show),
        name: record.show,
        weeks: 1,
        performances: record.performances ?? 0,
        firstIndex: index,
        firstWeek: record.week_ending,
        lastWeek: record.week_ending,
      });
    });
    return [...stats.values()].map((stat, index) => ({
      ...stat,
      color: playPalette[index % playPalette.length],
    }));
  })();

  const playColors = new Map(playStats.map((stat) => [stat.name, stat.color]));
  const selectedProduction = selectedProductionId ? productionsById.get(selectedProductionId) ?? null : null;
  const heatmapYears = (() => {
    const years = new Map<string, Array<{ record: Week; index: number }>>();
    weeks.forEach((record, index) => {
      const year = record.week_ending.slice(0, 4);
      const current = years.get(year) ?? [];
      current.push({ record, index });
      years.set(year, current);
    });
    return [...years.entries()].map(([year, cells]) => ({ year, cells }));
  })();
  const capacityWeeks = weeks.filter((record) => record.capacity_pct != null);
  const averageCapacity = capacityWeeks.length
    ? capacityWeeks.reduce((total, record) => total + (record.capacity_pct ?? 0), 0) / capacityWeeks.length
    : null;
  const totalPerformances = weeks.reduce((total, record) => total + (record.performances ?? 0), 0);
  const activeWeeks = building.active_weeks ?? weeks.filter((record) => record.show != null).length;
  const darkWeeks = building.dark_weeks ?? weeks.length - activeWeeks;

  const bounds = (() => {
    if (!hasGeometry) {
      return { minX: 0, minY: 0, width: 1000, height: 620, stageY: 82, centerX: 500 };
    }
    const xs = building.seats.map((seat) => seat.x);
    const ys = building.seats.map((seat) => seat.y);
    const minX = Math.min(...xs) - 48;
    const maxX = Math.max(...xs) + 48;
    const minY = Math.min(...ys) - 86;
    const maxY = Math.max(...ys) + 44;
    return {
      minX,
      minY,
      width: maxX - minX,
      height: maxY - minY,
      stageY: Math.min(...ys) - 58,
      centerX: (minX + maxX) / 2,
    };
  })();

  const sectionLabels = (() => {
    if (!hasGeometry) {
      return [];
    }
    const grouped = new Map<string, Seat[]>();
    for (const seat of building.seats) {
      const current = grouped.get(sectionLabel(seat.section)) ?? [];
      current.push(seat);
      grouped.set(sectionLabel(seat.section), current);
    }
    return [...grouped.entries()]
      .filter(([section]) => section !== "Boxes")
      .map(([section, seats]) => ({
        section,
        y: Math.min(...seats.map((seat) => seat.y)) - 14,
      }));
  })();

  const historyEvents = (() => {
    const events = [...(building.name_history ?? [])];
    if (!events.some((event) => event.name === building.current_name)) {
      events.push({ name: building.current_name, start: "Current chart", end: "" });
    }
    return events;
  })();

  function selectBuilding(nextBuilding: Building) {
    setPlaying(false);
    setSelectedProductionId(null);
    setWeekIndex(nextBuilding.initial_index ?? 0);
    setHoveredSeat(null);
    setSelectedId(nextBuilding.building_id);
  }

  function enterBuilding(nextBuilding: Building) {
    selectBuilding(nextBuilding);
    setActiveView("street");
    setMapOpen(false);
  }

  useEffect(() => {
    if (!playing) {
      return;
    }
    const timer = window.setInterval(() => {
      setWeekIndex((current) => (current >= weeks.length - 1 ? 0 : current + 1));
    }, 125);
    return () => window.clearInterval(timer);
  }, [playing, selectedId, weeks.length]);

  useEffect(() => {
    if (!mapOpen && !heatmapOpen) {
      return;
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMapOpen(false);
        setHeatmapOpen(false);
        setSelectedProductionId(null);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [heatmapOpen, mapOpen]);

  return (
    <main className="atlas-shell">
      <header className="atlas-header">
        <div className="brand-block">
          <div className="brand-topline">
            <button
              type="button"
              className="broadway-map-trigger"
              onClick={() => setMapOpen(true)}
              aria-expanded={mapOpen}
              aria-controls="broadway-map"
              title="Open Broadway map"
            >
              <span className="map-trigger-glyph" aria-hidden="true"><i /><i /><i /></span>
              <span>Broadway</span>
              <small>map</small>
            </button>
            <p className="eyebrow">The Room / Broadway theatre archive</p>
          </div>
          <h1>The room changes names. The seats remain.</h1>
          <p className="intro-copy">
            Explore {atlas.metadata.building_count} current Broadway houses through their published seating geometry and a continuous weekly archive ending at the 2020 shutdown.
          </p>
        </div>
        <div className="theatre-picker">
          <div className="current-house">
            <span>{String(selectedPosition + 1).padStart(2, "0")} / {atlas.buildings.length} houses</span>
            <strong>{building.current_name}</strong>
            <small>{building.address || "New York, NY"}</small>
          </div>
          <span className="picker-meta">
            Open Broadway map to move through the houses
          </span>
        </div>
      </header>

      {mapOpen ? (
        <section className="broadway-map-overlay" id="broadway-map" role="dialog" aria-modal="true" aria-labelledby="broadway-map-title">
          <div
            className={`broadway-map-panel map-view-${mapView}`}
            style={{ "--map-aspect": mapArtwork.aspect, "--map-width-factor": mapArtwork.widthFactor } as CSSProperties}
          >
            <h2 id="broadway-map-title" className="sr-only">Choose a theatre</h2>
            <img className="broadway-map-image" src={mapArtwork.src} alt={mapArtwork.alt} />
            <button
              type="button"
              className="map-view-toggle"
              onClick={() => setMapView((current) => current === "illustrated" ? "district" : "illustrated")}
              aria-label={`Switch to ${mapArtwork.nextLabel}`}
              title={`Switch to ${mapArtwork.nextLabel}`}
            >
              <span className="map-view-toggle-icon" aria-hidden="true">↔</span>
              <span>{mapArtwork.nextLabel}</span>
            </button>
            <button type="button" className="map-close" onClick={() => setMapOpen(false)} aria-label="Close Broadway map" title="Close Broadway map">×</button>
            <div className="broadway-map-canvas" aria-label="Clickable map of the 41 Broadway theatres">
              {atlas.buildings.map((candidate) => {
                const slot = mapSlots[candidate.building_id];
                if (!slot) {
                  return null;
                }
                return (
                  <button
                    key={candidate.building_id}
                    type="button"
                    className={`map-building-node ${candidate.status}${candidate.building_id === selectedId ? " is-selected" : ""}`}
                    style={{ gridColumn: slot.col, gridRow: slot.row }}
                    onClick={() => enterBuilding(candidate)}
                    aria-label={`Enter ${candidate.current_name}`}
                    title={`${candidate.current_name} - ${candidate.address || "Broadway"}`}
                  >
                    <i aria-hidden="true" />
                    <span>{compactTheatreName(candidate.current_name)}</span>
                  </button>
                );
              })}
            </div>
            <div className="map-panel-footer">
              <span>41 Broadway houses</span>
              <span>Click a building to enter its room</span>
            </div>
          </div>
        </section>
      ) : null}

      {heatmapOpen ? (
        <section className="occupancy-overlay" id="occupancy-heatmap" role="dialog" aria-modal="true" aria-labelledby="occupancy-title">
          <div className="occupancy-panel">
            <div className="heatmap-panel-heading">
              <div>
                <p className="eyebrow">{building.current_name} / weekly archive</p>
                <h2 id="occupancy-title">Attendance heatmap</h2>
              </div>
              <button type="button" className="heatmap-close" onClick={() => { setHeatmapOpen(false); setSelectedProductionId(null); }} aria-label="Close attendance heatmap" title="Close attendance heatmap">×</button>
            </div>
            <div className="heatmap-summary">
              <div><span>Productions</span><strong>{playStats.length}</strong></div>
              <div><span>Recorded weeks</span><strong>{number.format(weeks.length)}</strong></div>
              <div><span>Mean occupancy</span><strong>{averageCapacity == null ? "dark" : pct(averageCapacity)}</strong></div>
              <div><span>Performances</span><strong>{number.format(totalPerformances)}</strong></div>
            </div>
            <div className="heatmap-body">
              <div className="heatmap-graph">
                <div className="heatmap-week-labels" aria-hidden="true"><span>Jan</span><span>Apr</span><span>Jul</span><span>Oct</span></div>
                <div className="heatmap-grid" style={{ "--heatmap-rows": heatmapYears.length } as CSSProperties}>
                  {heatmapYears.map(({ year, cells }) => (
                    <div className="heatmap-row" key={year}>
                      <span className="heatmap-year">{year}</span>
                      <div className="heatmap-cells">
                        {cells.map(({ record, index }) => {
                          const playColor = record.show ? playColors.get(record.show) ?? "#8b8278" : "#8b8278";
                          const alpha = record.capacity_pct == null ? 0.2 : 0.16 + Math.min(1, record.capacity_pct) * 0.78;
                          const label = `${formatDate(record.week_ending)}: ${record.show ?? "Dark week"}; ${pct(record.capacity_pct)} capacity`;
                          return (
                            <button
                              className={`heatmap-cell${record.show ? " has-play" : " is-dark"}${index === weekIndex ? " is-current" : ""}`}
                              key={`${record.week_ending}-${index}`}
                              type="button"
                              style={{ gridColumn: heatmapColumn(record.week_ending), "--heat-fill": rgbaFromHex(playColor, alpha), "--heat-stroke": playColor } as CSSProperties}
                              onClick={() => setWeekIndex(index)}
                              aria-label={label}
                              aria-pressed={index === weekIndex}
                              title={label}
                            />
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="play-legend" aria-label="Productions in this theatre">
                <div className="play-legend-heading"><span>Plays in this theatre</span><strong>{playStats.length}</strong></div>
                <div className="play-legend-list">
                  {playStats.map((stat) => (
                    <button
                      type="button"
                      className="play-legend-item"
                      key={stat.name}
                      onClick={() => {
                        setSelectedProductionId(stat.id);
                      }}
                      title={`${stat.name}: ${stat.weeks} weeks, ${stat.performances} performances`}
                    >
                      <i style={{ background: stat.color }} aria-hidden="true" />
                      <span>{stat.name}</span>
                      <small>{stat.weeks}w / {stat.performances}p</small>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {selectedProduction ? (
              <ProductionDetail
                production={selectedProduction}
                color={playColors.get(selectedProduction.title) ?? playPalette[0]}
                onClose={() => setSelectedProductionId(null)}
                onViewArchive={() => {
                  setWeekIndex(selectedProduction.week_indices[0] ?? 0);
                  setSelectedProductionId(null);
                  setHeatmapOpen(false);
                  setActiveView("show");
                }}
              />
            ) : null}
            <div className="heatmap-panel-footer"><span>Each square is one week</span><span>Color intensity = occupancy / accent = play</span></div>
          </div>
        </section>
      ) : null}

      <nav className="journey-nav" aria-label="Room journey">
        {([ ["street", "Street"], ["room", "Room"], ["show", "Show + sound"], ["history", "History"] ] as [ViewName, string][]).map(([view, label], index) => (
          <button key={view} type="button" className={`journey-step${activeView === view ? " is-current" : ""}`} onClick={() => setActiveView(view)} title={`Show ${label}`}>
            <span>{String(index + 1).padStart(2, "0")}</span> {label}
          </button>
        ))}
      </nav>

      <div className="view-window">
      <section className={`street-section view-panel${activeView === "street" ? " is-visible" : ""}`} id="street-view" aria-labelledby="street-title">
        <div className="street-heading">
          <div>
            <p className="eyebrow">Start outside</p>
            <h2 id="street-title">Find the entrance, then enter the room.</h2>
          </div>
          <p className="street-summary">
            Each theatre now starts as a building in Midtown. Open its live street view, check the archival street photos, then step down into the seat geometry below.
          </p>
        </div>
        <div className="street-layout">
          <div className="street-visual">
            {building.history_images?.current ? (
              <img src={building.history_images.current.url} alt={`${building.current_name} exterior`} />
            ) : (
              <div className="street-placeholder">
                <span>EXTERIOR VIEW</span>
                <strong>{building.current_name}</strong>
              </div>
            )}
            <span className="street-visual-label">Current exterior reference</span>
          </div>
          <div className="street-copy">
            <p className="street-address">{streetAddress}</p>
            <p className="street-note">The live panorama opens in Google Maps so the room itself stays focused on the archive. Street View coverage is uneven across years; this is the present-day doorway.</p>
            <div className="street-actions">
              <a className="primary-link" href={streetViewUrl} target="_blank" rel="noreferrer">Open Google Street View <span aria-hidden="true">↗</span></a>
              <button type="button" className="secondary-link" onClick={() => setActiveView("room")}>Enter seat map <span aria-hidden="true">↓</span></button>
            </div>
            <div className="archive-links">
              <span className="archive-label">Historical street sources</span>
              <a href="https://1940s.nyc/" target="_blank" rel="noreferrer">1940s.NYC <span aria-hidden="true">↗</span></a>
              <a href="https://80s.nyc/" target="_blank" rel="noreferrer">80s.NYC <span aria-hidden="true">↗</span></a>
              <a href={archivesUrl} target="_blank" rel="noreferrer">Search archive by address <span aria-hidden="true">↗</span></a>
            </div>
          </div>
        </div>
      </section>

      <section className={`room-heading view-panel${activeView === "room" ? " is-visible" : ""}`} aria-labelledby="room-title">
        <div>
          <p className="eyebrow">Selected building</p>
          <h2 id="room-title">{building.current_name}</h2>
          <p className="room-subhead">
            {building.address || "New York, NY"}. {building.extracted_seat_count ? `${number.format(building.extracted_seat_count)} extracted seats` : "No proscenium seat geometry"}, with {number.format(activeWeeks)} active weeks and {number.format(darkWeeks)} dark weeks in the archive.
          </p>
        </div>
        <div className="room-heading-actions">
          <button type="button" className="heatmap-trigger" onClick={() => setHeatmapOpen(true)} aria-expanded={heatmapOpen} aria-controls="occupancy-heatmap" title="Open attendance heatmap">
            <span className="heatmap-trigger-glyph" aria-hidden="true"><i /><i /><i /><i /></span>
            <span><strong>Heatmap</strong><small>{playStats.length} plays</small></span>
          </button>
          <div className="week-readout" aria-live="polite">
            <span className="readout-label">{formatDate(week.week_ending)}</span>
            <strong>{week.show ?? "dark"}</strong>
            <span>
              {pct(week.capacity_pct)}{week.avg_ticket_price != null ? ` / ${currency.format(week.avg_ticket_price)} avg` : ""}
            </span>
          </div>
        </div>
      </section>

      <section className={`room-stage view-panel${activeView === "room" ? " is-visible" : ""}`} id="room" aria-label={`${building.current_name} seat map`}>
        {hasGeometry ? (
          <svg
            className={isDark ? "seat-map is-dark" : "seat-map"}
            viewBox={`${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}`}
            role="img"
            aria-label={`${building.current_name} seats for week ending ${formatDate(week.week_ending)}`}
          >
            <title>{`${building.current_name} seat map`}</title>
            <desc>{`${number.format(building.seats.length)} seats, with ${number.format(litSeats)} lit for ${week.show ?? "a dark week"}.`}</desc>
            <path
              className="stage-shape"
              d={`M ${bounds.minX + bounds.width * 0.2} ${bounds.stageY} Q ${bounds.centerX} ${bounds.stageY - 38} ${bounds.minX + bounds.width * 0.8} ${bounds.stageY} L ${bounds.minX + bounds.width * 0.76} ${bounds.stageY + 30} L ${bounds.minX + bounds.width * 0.24} ${bounds.stageY + 30} Z`}
            />
            <text className="stage-label" x={bounds.centerX} y={bounds.stageY + 20}>STAGE</text>
            <g className="section-labels" aria-hidden="true">
              {sectionLabels.map((item) => (
                <text key={item.section} x={bounds.centerX} y={item.y}>{item.section.toUpperCase()}</text>
              ))}
            </g>
            <g className="seats">
              {building.seats.map((seat) => {
                const lit = seat.rank < litSeats;
                return (
                  <circle
                    key={`${seat.section}-${seat.row}-${seat.seat}-${seat.x}-${seat.y}`}
                    className={`seat ${sectionClass(seat.section)}${lit ? " is-lit" : ""}`}
                    cx={seat.x}
                    cy={seat.y}
                    r={lit ? 3.95 : 3.35}
                    style={{ "--seat-fill": lit ? seatColor : undefined } as CSSProperties}
                    onMouseEnter={() => setHoveredSeat(seat)}
                    onMouseLeave={() => setHoveredSeat(null)}
                  >
                    <title>{`${seat.section}, row ${seat.row}, seat ${seat.seat}`}</title>
                  </circle>
                );
              })}
            </g>
          </svg>
        ) : (
          <div className="geometry-exception">
            <span className="exception-kicker">Geometry exception</span>
            <h3>{building.current_name}</h3>
            <p>{building.reason}</p>
            <p>The historical weekly room record is still available below.</p>
          </div>
        )}
      </section>

      <section className={`room-status view-panel${activeView === "room" ? " is-visible" : ""}`} aria-label="Map status">
        <span className={`status-chip ${building.status}`}>{building.status === "ready" ? "geometry verified" : building.status === "review" ? "geometry needs review" : "proscenium exception"}</span>
        <span>{building.reason}</span>
        {building.notes?.map((note) => <span key={note}>{note}</span>)}
      </section>

      <section className={`control-deck view-panel${activeView === "room" ? " is-visible" : ""}`} aria-label="Timeline controls">
        <div className="transport">
          <button
            type="button"
            className="play-button"
            onClick={() => setPlaying((value) => !value)}
            aria-label={`${playing ? "Pause" : "Play"} seat lighting timeline`}
            title={`${playing ? "Pause" : "Play"} seat lighting timeline`}
          >
            {playing ? "Pause" : "Play"}
          </button>
          <div className="metric"><span>Capacity</span><strong>{pct(week.capacity_pct)}</strong></div>
          <div className="metric"><span>Lit seats</span><strong>{number.format(litSeats)}</strong></div>
          <div className="metric"><span>Attendance</span><strong>{week.attendance == null ? "dark" : number.format(week.attendance)}</strong></div>
          <div className="metric"><span>Average ticket</span><strong>{week.avg_ticket_price == null ? "dark" : currency.format(week.avg_ticket_price)}</strong></div>
        </div>

        <label className="scrubber-label" htmlFor="week-scrubber">
          <span>Week ending</span>
          <strong>{formatDate(week.week_ending)}</strong>
        </label>
        <div className="scrubber-wrap">
          <div className="week-ticks" aria-hidden="true" />
          <input
            id="week-scrubber"
            type="range"
            min="0"
            max={weeks.length - 1}
            value={weekIndex}
            onChange={(event) => setWeekIndex(Number(event.target.value))}
            aria-describedby="week-context"
          />
        </div>
        <div className="range-labels" id="week-context">
          <span>{formatDate(atlas.metadata.date_start)}</span>
          <span>{building.active_weeks ? `${number.format(building.active_weeks)} active weeks` : "no weekly rows"}</span>
          <span>{formatDate(atlas.metadata.date_end)}</span>
        </div>
      </section>

      <section className={`show-section view-panel${activeView === "show" ? " is-visible" : ""}`} id="show" aria-labelledby="show-title">
        <div className="show-heading">
          <div>
            <p className="eyebrow">The room was hosting</p>
            <h2 id="show-title">What was on that week?</h2>
          </div>
          <p className="show-summary">Scrub the timeline above and this card follows the weekly gross record for the selected theatre.</p>
        </div>
        <div className="show-layout">
          <div className="show-card">
            <span className="show-date">{formatDate(week.week_ending)}</span>
            <h3>{week.show ?? "Dark week"}</h3>
            <p>{week.theatre_name ? `Recorded under the name ${week.theatre_name}.` : "No production was recorded for this theatre in this week."}</p>
            {embedUrl ? (
              <div className="player-frame">
                <iframe
                  key={embedUrl}
                  src={embedUrl}
                  title={`${song?.song ?? week.show} representative track`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
            ) : week.show && song ? (
              <div className="player-empty">
                <span>Representative track</span>
                <strong>{song.song}</strong>
                <p>No embeddable recording is curated for this track yet.</p>
              </div>
            ) : null}
          </div>
          <div className="show-facts">
            <div><span>Gross</span><strong>{week.gross == null ? "dark" : currency.format(week.gross)}</strong></div>
            <div><span>Attendance</span><strong>{week.attendance == null ? "dark" : number.format(week.attendance)}</strong></div>
            <div><span>Performances</span><strong>{week.performances == null ? "dark" : number.format(week.performances)}</strong></div>
            <p className="show-footnote">
              {embedUrl ? `The track is a representative song from ${week.show}, not a recording of this particular week.` : song ? `The representative song is ${song.song}; an embedded source is not curated yet.` : "This record is a play, a dark week, or a production without a curated soundtrack."}
            </p>
          </div>
        </div>
      </section>

      <section className={`history-section view-panel${activeView === "history" ? " is-visible" : ""}`} id="history" aria-labelledby="history-title">
        <div className="history-heading">
          <div>
            <p className="eyebrow">A room with a past</p>
            <h2 id="history-title">Building history</h2>
          </div>
          <p className="history-summary">
            The archive follows this room through its recorded Broadway name chain. The seat chart is current; the weekly names are historical.
          </p>
        </div>
        <div className="history-layout">
          <div className="history-timeline">
            {historyEvents.map((event, index) => (
              <div className="history-event" key={`${event.name}-${event.start}`}>
                <span className="event-marker">{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <strong>{event.name}</strong>
                  <span>{event.start === "Current chart" ? "Current chart" : `${formatDate(event.start)} - ${formatDate(event.end)}`}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="photo-strip">
            {building.history_images?.historic ? (
              <a className="history-photo" href={building.history_images.historic.page_url} target="_blank" rel="noreferrer">
                <img src={building.history_images.historic.url} alt={`${building.current_name} historical view`} loading="lazy" />
                <span>{imageCaption(building.history_images.historic, "Archive image")}</span>
              </a>
            ) : (
              <div className="history-photo photo-placeholder">
                <span className="photo-year">THEN</span>
                <span>No earlier dated Commons image was indexed for this house.</span>
              </div>
            )}
            {building.history_images?.current ? (
              <a className="history-photo" href={building.history_images.current.page_url} target="_blank" rel="noreferrer">
                <img src={building.history_images.current.url} alt={`${building.current_name} current view`} loading="lazy" />
                <span>{imageCaption(building.history_images.current, "Current view")}</span>
              </a>
            ) : null}
          </div>
        </div>
      </section>
      </div>

      <footer className="atlas-footer">
        <span>{atlas.metadata.caveat}</span>
        <span>{hoveredSeat ? `${hoveredSeat.section}, row ${hoveredSeat.row}, seat ${hoveredSeat.seat}` : "Hover a seat for its section, row, and number."}</span>
        <span className="source-links">
          <a href={atlas.metadata.source_pdf_index} target="_blank" rel="noreferrer">Seating charts</a>
          <a href={atlas.metadata.grosses_source} target="_blank" rel="noreferrer">Weekly grosses</a>
        </span>
      </footer>
    </main>
  );
}
