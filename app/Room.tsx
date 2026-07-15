"use client";

import { type CSSProperties, useEffect, useMemo, useState } from "react";
import rawRoom from "./data/lyceum-room.json";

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
  gross: number | null;
  attendance: number | null;
  capacity_pct: number | null;
  avg_ticket_price: number | null;
  top_ticket_price: number | null;
  performances: number | null;
  previews: number | null;
};

type RoomPayload = {
  metadata: {
    theatre: string;
    address: string;
    source_pdf: string;
    source_index: string;
    grosses_source: string;
    published_capacity: number;
    extracted_seat_count: number;
    capacity_delta_pct: number;
    caveat: string;
    date_start: string;
    date_end: string;
    active_weeks: number;
    dark_weeks: number;
    price_min: number;
    price_max: number;
    capacity_min: number;
    capacity_max: number;
    initial_index: number;
  };
  notes: string[];
  seats: Seat[];
  weeks: Week[];
};

const room = rawRoom as RoomPayload;

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const number = new Intl.NumberFormat("en-US");

function formatDate(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function pct(value: number | null) {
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

  const min = room.metadata.price_min;
  const max = room.metadata.price_max;
  const t = Math.max(0, Math.min(1, (price - min) / (max - min || 1)));
  const stops = [
    [78, 196, 165],
    [246, 202, 99],
    [236, 82, 106],
  ];

  const local = t < 0.55 ? t / 0.55 : (t - 0.55) / 0.45;
  const from = t < 0.55 ? stops[0] : stops[1];
  const to = t < 0.55 ? stops[1] : stops[2];
  return `rgb(${mix(from[0], to[0], local)}, ${mix(from[1], to[1], local)}, ${mix(
    from[2],
    to[2],
    local,
  )})`;
}

function sectionClass(section: string) {
  return section.toLowerCase().replace(/\s+/g, "-");
}

export default function Room() {
  const [weekIndex, setWeekIndex] = useState(room.metadata.initial_index);
  const [playing, setPlaying] = useState(false);
  const [hoveredSeat, setHoveredSeat] = useState<Seat | null>(null);

  const week = room.weeks[weekIndex];
  const isDark = week.capacity_pct == null;
  const renderedCapacity = week.capacity_pct == null ? 0 : Math.min(1, week.capacity_pct);
  const litSeats = Math.round(renderedCapacity * room.seats.length);
  const seatColor = colorFromPrice(week.avg_ticket_price);

  const bounds = useMemo(() => {
    const xs = room.seats.map((seat) => seat.x);
    const ys = room.seats.map((seat) => seat.y);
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
    };
  }, []);

  useEffect(() => {
    if (!playing) {
      return;
    }
    const timer = window.setInterval(() => {
      setWeekIndex((current) => (current >= room.weeks.length - 1 ? 0 : current + 1));
    }, 125);
    return () => window.clearInterval(timer);
  }, [playing]);

  return (
    <main className="room-shell">
      <section className="room-header" aria-labelledby="room-title">
        <div>
          <p className="eyebrow">Broadway occupancy archive</p>
          <h1 id="room-title">{room.metadata.theatre}</h1>
          <p className="subhead">
            {room.metadata.address}. {room.metadata.extracted_seat_count} extracted seats,
            animated against weekly grosses from {formatDate(room.metadata.date_start)} to{" "}
            {formatDate(room.metadata.date_end)}.
          </p>
        </div>
        <div className="week-readout" aria-live="polite">
          <span className="readout-label">{formatDate(week.week_ending)}</span>
          <strong>{week.show ?? "dark"}</strong>
          <span>
            {pct(week.capacity_pct)}
            {week.avg_ticket_price != null ? ` / ${currency.format(week.avg_ticket_price)} avg` : ""}
          </span>
        </div>
      </section>

      <section className="room-stage" aria-label="Lyceum Theatre seat map">
        <svg
          className={isDark ? "seat-map is-dark" : "seat-map"}
          viewBox={`${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}`}
          role="img"
          aria-label={`Lyceum Theatre seats for week ending ${formatDate(week.week_ending)}`}
        >
          <defs>
            <radialGradient id="seatGlow">
              <stop offset="0%" stopColor="rgba(255,255,255,0.86)" />
              <stop offset="48%" stopColor="rgba(255,255,255,0.24)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0)" />
            </radialGradient>
          </defs>
          <path
            className="stage-shape"
            d={`M ${bounds.minX + 226} ${bounds.stageY} Q ${bounds.minX + bounds.width / 2} ${
              bounds.stageY - 38
            } ${bounds.minX + bounds.width - 226} ${bounds.stageY} L ${
              bounds.minX + bounds.width - 252
            } ${bounds.stageY + 30} L ${bounds.minX + 252} ${bounds.stageY + 30} Z`}
          />
          <text className="stage-label" x={bounds.minX + bounds.width / 2} y={bounds.stageY + 20}>
            STAGE
          </text>
          <g className="section-labels" aria-hidden="true">
            <text x="438" y="626">
              MEZZANINE
            </text>
            <text x="438" y="797">
              BALCONY
            </text>
          </g>
          <g className="seats">
            {room.seats.map((seat) => {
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
                  <title>
                    {seat.section}, row {seat.row}, seat {seat.seat}
                  </title>
                </circle>
              );
            })}
          </g>
        </svg>
      </section>

      <section className="control-deck" aria-label="Timeline controls">
        <div className="transport">
          <button type="button" className="play-button" onClick={() => setPlaying((value) => !value)}>
            {playing ? "Pause" : "Play"}
          </button>
          <div className="metric">
            <span>Capacity</span>
            <strong>{pct(week.capacity_pct)}</strong>
          </div>
          <div className="metric">
            <span>Lit seats</span>
            <strong>{number.format(litSeats)}</strong>
          </div>
          <div className="metric">
            <span>Attendance</span>
            <strong>{week.attendance == null ? "dark" : number.format(week.attendance)}</strong>
          </div>
          <div className="metric">
            <span>Price scale</span>
            <strong>
              {currency.format(room.metadata.price_min)}-{currency.format(room.metadata.price_max)}
            </strong>
          </div>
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
            max={room.weeks.length - 1}
            value={weekIndex}
            onChange={(event) => setWeekIndex(Number(event.target.value))}
            aria-describedby="week-context"
          />
        </div>
        <div className="range-labels" id="week-context">
          <span>{formatDate(room.metadata.date_start)}</span>
          <span>{room.metadata.active_weeks} active weeks</span>
          <span>{formatDate(room.metadata.date_end)}</span>
        </div>
      </section>

      <footer className="room-footnote">
        <span>{room.metadata.caveat}</span>
        <span>{room.notes.join(". ")}.</span>
        <span>
          {hoveredSeat
            ? `${hoveredSeat.section}, row ${hoveredSeat.row}, seat ${hoveredSeat.seat}`
            : "Hover any seat for its section, row, and seat number."}
        </span>
      </footer>
    </main>
  );
}
