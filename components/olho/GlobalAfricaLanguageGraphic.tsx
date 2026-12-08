import React, { useMemo, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  AFRICA_OUTLINE,
  MADAGASCAR_OUTLINE,
  WORLD_CONTINENTS,
  type LonLat,
} from './GeoData';

interface LanguageCorridor {
  id: string;
  originCity: string;
  originCoords: LonLat;
  targetHub: string;
  targetCoords: LonLat;
  fromPhrase: string;
  toPhrase: string;
  bridgeLabel: string;
  contextNote: string;
}

const CORRIDORS: LanguageCorridor[] = [
  {
    id: 'americas-west',
    originCity: 'New York',
    originCoords: [-74.0, 40.7],
    targetHub: 'Lagos',
    targetCoords: [3.38, 6.52],
    fromPhrase: 'Welcome',
    toPhrase: 'Ẹ ku abọ · Sannu',
    bridgeLabel: 'English → Yoruba · Pidgin · Hausa',
    contextNote: 'Commercial trust framing across West African fintech and digital trade.',
  },
  {
    id: 'europe-central',
    originCity: 'Paris',
    originCoords: [2.35, 48.85],
    targetHub: 'Kinshasa',
    targetCoords: [15.31, -4.32],
    fromPhrase: 'Bonjour',
    toPhrase: 'Mbote',
    bridgeLabel: 'French → Lingala · Regional Francophone',
    contextNote: 'Formal clarity paired with warm Central African interpersonal cadence.',
  },
  {
    id: 'lusophone-south',
    originCity: 'São Paulo',
    originCoords: [-46.63, -23.55],
    targetHub: 'Luanda',
    targetCoords: [13.23, -8.84],
    fromPhrase: 'Parceria',
    toPhrase: 'Kamba · Luanda PT',
    bridgeLabel: 'Global Portuguese → Angolan & Mozambican PT',
    contextNote: 'Adapted to Luanda and Maputo phrasing rather than generic templates.',
  },
  {
    id: 'mena-north',
    originCity: 'Dubai',
    originCoords: [55.27, 25.2],
    targetHub: 'Cairo',
    targetCoords: [31.24, 30.04],
    fromPhrase: 'تواصل',
    toPhrase: 'أهلاً وسهلاً',
    bridgeLabel: 'Gulf Arabic → Egyptian & Maghrebi Arabic',
    contextNote: 'Preserves honorific register and North African idiomatic resonance.',
  },
  {
    id: 'asia-east',
    originCity: 'Singapore',
    originCoords: [103.82, 1.35],
    targetHub: 'Nairobi',
    targetCoords: [36.82, -1.29],
    fromPhrase: 'Connect',
    toPhrase: 'Karibu · Habari',
    bridgeLabel: 'Mandarin / English → Swahili · Amharic',
    contextNote: 'Connects East African mobile platforms with natural Swahili cadence.',
  },
  {
    id: 'london-south',
    originCity: 'London',
    originCoords: [-0.12, 51.5],
    targetHub: 'Johannesburg',
    targetCoords: [28.04, -26.2],
    fromPhrase: 'Together',
    toPhrase: 'Sawubona',
    bridgeLabel: 'English → isiZulu · isiXhosa · Sotho',
    contextNote: 'Multilingual enterprise voice calibrated for Southern African audiences.',
  },
];

// Map [lon, lat] into clean 800x430 equirectangular SVG space focused nicely on world-to-Africa framing
const projectPoint = ([lon, lat]: LonLat): [number, number] => {
  const x = ((lon + 170) / 345) * 760 + 20;
  const y = ((82 - lat) / 145) * 390 + 18;
  return [Number(x.toFixed(1)), Number(y.toFixed(1))];
};

const toSvgPath = (coords: LonLat[], close = true): string => {
  if (!coords.length) return '';
  const pts = coords.map(projectPoint);
  const d = pts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');
  return close ? `${d} Z` : d;
};

const buildArcPath = (from: LonLat, to: LonLat): { d: string; mid: [number, number] } => {
  const [x1, y1] = projectPoint(from);
  const [x2, y2] = projectPoint(to);
  const mx = (x1 + x2) / 2;
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const arcLift = Math.min(90, Math.max(24, dist * 0.28));
  const my = (y1 + y2) / 2 - arcLift;
  // Approximate midpoint along quadratic Bezier at t=0.5
  const midX = 0.25 * x1 + 0.5 * mx + 0.25 * x2;
  const midY = 0.25 * y1 + 0.5 * my + 0.25 * y2;
  return {
    d: `M ${x1} ${y1} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${x2} ${y2}`,
    mid: [Number(midX.toFixed(1)), Number(midY.toFixed(1))],
  };
};

const GlobalAfricaLanguageGraphic: React.FC = () => {
  const reduceMotion = useReducedMotion();
  const [activeId, setActiveId] = useState<string>(CORRIDORS[0].id);

  const worldPaths = useMemo(
    () => WORLD_CONTINENTS.map((poly) => toSvgPath(poly)),
    []
  );
  const africaPath = useMemo(() => toSvgPath(AFRICA_OUTLINE), []);
  const madagascarPath = useMemo(() => toSvgPath(MADAGASCAR_OUTLINE), []);

  const activeCorridor =
    CORRIDORS.find((c) => c.id === activeId) || CORRIDORS[0];

  return (
    <div className="w-full rounded-[20px] border border-slate-200/90 dark:border-[#C9A66B]/25 bg-white/85 dark:bg-[#171B1C]/95 shadow-[0_24px_70px_-24px_rgba(15,23,42,0.12)] dark:shadow-[0_28px_80px_-20px_rgba(0,0,0,0.8)] overflow-hidden">
      {/* Graphic Canvas */}
      <div className="relative px-3 sm:px-5 pt-5 pb-3">
        <svg
          viewBox="0 0 800 420"
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Graphic illustration of global cities connecting to Africa through language pathways"
        >
          <defs>
            <radialGradient id="africaFocusGlow" cx="54%" cy="54%" r="34%">
              <stop offset="0%" stopColor="#DDBB82" stopOpacity="0.28" />
              <stop offset="55%" stopColor="#397BFF" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#397BFF" stopOpacity="0" />
            </radialGradient>

            <linearGradient id="africaFill" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#397BFF" stopOpacity="0.24" />
              <stop offset="55%" stopColor="#C9A66B" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#4DE4E8" stopOpacity="0.22" />
            </linearGradient>

            <linearGradient id="corridorActiveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#397BFF" />
              <stop offset="55%" stopColor="#DDBB82" />
              <stop offset="100%" stopColor="#4DE4E8" />
            </linearGradient>
          </defs>

          {/* Subtle architectural longitude/latitude hairlines */}
          {[90, 175, 260, 345].map((y) => (
            <line
              key={`lat-${y}`}
              x1="20"
              y1={y}
              x2="780"
              y2={y}
              stroke="currentColor"
              className="text-slate-300/45 dark:text-[#C9A66B]/10"
              strokeWidth="0.7"
              strokeDasharray="3 6"
            />
          ))}
          {[140, 270, 400, 530, 660].map((x) => (
            <line
              key={`lon-${x}`}
              x1={x}
              y1="20"
              x2={x}
              y2="400"
              stroke="currentColor"
              className="text-slate-300/45 dark:text-[#C9A66B]/10"
              strokeWidth="0.7"
              strokeDasharray="3 6"
            />
          ))}

          {/* Rest of the world landmass silhouette */}
          {worldPaths.map((d, idx) => (
            <path
              key={`world-${idx}`}
              d={d}
              className="fill-slate-200/75 stroke-slate-300 dark:fill-[#252A2B]/85 dark:stroke-[#C9A66B]/18"
              strokeWidth="0.8"
            />
          ))}

          {/* Soft radiance behind Africa */}
          <circle cx="445" cy="230" r="145" fill="url(#africaFocusGlow)" />

          {/* Africa + Madagascar emphasized as the central cultural anchor */}
          <path
            d={africaPath}
            fill="url(#africaFill)"
            className="stroke-[#2563EB] dark:stroke-[#DDBB82]"
            strokeWidth="1.5"
          />
          <path
            d={madagascarPath}
            fill="url(#africaFill)"
            className="stroke-[#2563EB] dark:stroke-[#DDBB82]"
            strokeWidth="1.2"
          />

          {/* Global-to-Africa Language Arcs & Script Nodes */}
          {CORRIDORS.map((corridor, idx) => {
            const { d, mid } = buildArcPath(
              corridor.originCoords,
              corridor.targetCoords
            );
            const [ox, oy] = projectPoint(corridor.originCoords);
            const [tx, ty] = projectPoint(corridor.targetCoords);
            const isActive = corridor.id === activeId;

            return (
              <g
                key={corridor.id}
                onClick={() => setActiveId(corridor.id)}
                onMouseEnter={() => setActiveId(corridor.id)}
                className="cursor-pointer"
              >
                <path
                  d={d}
                  fill="none"
                  stroke={isActive ? 'url(#corridorActiveGrad)' : 'currentColor'}
                  className={
                    isActive
                      ? ''
                      : 'text-slate-400/55 dark:text-[#C9A66B]/30 hover:text-[#397BFF]'
                  }
                  strokeWidth={isActive ? 2.2 : 1.1}
                  strokeDasharray={isActive ? undefined : '4 5'}
                />

                {/* Animated signal pulse traveling along active corridor */}
                {!reduceMotion && isActive && (
                  <circle r="3.5" fill="#DDBB82">
                    <animateMotion
                      dur="2.8s"
                      repeatCount="indefinite"
                      path={d}
                    />
                  </circle>
                )}

                {/* Global Origin Node */}
                <circle
                  cx={ox}
                  cy={oy}
                  r={isActive ? 4.5 : 3}
                  className={
                    isActive
                      ? 'fill-[#2563EB] dark:fill-[#4DE4E8]'
                      : 'fill-slate-400 dark:fill-[#777C7C]'
                  }
                />
                <text
                  x={ox}
                  y={oy - 8}
                  textAnchor="middle"
                  className={`text-[9px] font-medium ${
                    isActive
                      ? 'fill-[#0B1424] dark:fill-[#F2EFE8]'
                      : 'fill-slate-500 dark:fill-[#A7B0C0]'
                  }`}
                >
                  {corridor.originCity}
                </text>

                {/* African Destination Hub Node */}
                <circle
                  cx={tx}
                  cy={ty}
                  r={isActive ? 5.5 : 3.5}
                  className={
                    isActive
                      ? 'fill-[#DDBB82] stroke-[#0B1424] dark:stroke-[#171B1C]'
                      : 'fill-[#397BFF] dark:fill-[#C9A66B]'
                  }
                  strokeWidth="1.2"
                />
                <text
                  x={tx + 8}
                  y={ty + 3}
                  className={`text-[9.5px] font-semibold ${
                    isActive
                      ? 'fill-[#0B1424] dark:fill-[#DDBB82]'
                      : 'fill-slate-600 dark:fill-[#A7B0C0]'
                  }`}
                >
                  {corridor.targetHub}
                </text>

                {/* Midpoint Linguistic Bridge Callout for Active Corridor */}
                {isActive && (
                  <g transform={`translate(${mid[0]}, ${mid[1]})`}>
                    <rect
                      x="-74"
                      y="-14"
                      width="148"
                      height="24"
                      rx="6"
                      className="fill-white/95 dark:fill-[#202526]/95 stroke-[#2563EB]/40 dark:stroke-[#DDBB82]/60"
                      strokeWidth="1"
                    />
                    <text
                      x="0"
                      y="2"
                      textAnchor="middle"
                      className="text-[9px] font-semibold fill-[#0B1424] dark:fill-[#F2EFE8]"
                    >
                      {corridor.fromPhrase} → {corridor.toPhrase}
                    </text>
                  </g>
                )}

                {/* Subtle greeting markers along non-active corridors */}
                {!isActive && idx % 2 === 0 && (
                  <text
                    x={mid[0]}
                    y={mid[1] - 4}
                    textAnchor="middle"
                    className="text-[8px] fill-slate-500/80 dark:fill-[#C9A66B]/60"
                  >
                    {corridor.toPhrase.split('·')[0].trim()}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Interactive Language Corridor Strip & Cultural Context Readout */}
      <div className="px-5 py-4 border-t border-slate-200/80 dark:border-[#C9A66B]/15 bg-slate-50/70 dark:bg-[#202526]/75 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Language corridors connecting world to Africa">
          {CORRIDORS.map((c) => {
            const active = c.id === activeId;
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveId(c.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#2563EB] dark:bg-[#C9A66B] text-white dark:text-[#171B1C]'
                    : 'text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F2EFE8] hover:bg-slate-200/60 dark:hover:bg-white/5'
                }`}
              >
                {c.originCity} → {c.targetHub}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[#0B1424] dark:text-[#DDBB82]">
            {activeCorridor.bridgeLabel}
          </span>
          <span className="text-[#475569] dark:text-[#A7B0C0]">
            {activeCorridor.contextNote}
          </span>
        </div>
      </div>
    </div>
  );
};

export default GlobalAfricaLanguageGraphic;
