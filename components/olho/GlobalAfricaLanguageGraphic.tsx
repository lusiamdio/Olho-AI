import React, { useMemo } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  AFRICA_OUTLINE,
  MADAGASCAR_OUTLINE,
  WORLD_CONTINENTS,
  type LonLat,
} from './GeoData';

interface GlobalPath {
  id: string;
  origin: LonLat;
  target: LonLat;
}

const GLOBAL_PATHWAYS: GlobalPath[] = [
  { id: 'west-atlantic', origin: [-74.0, 40.7], target: [3.38, 6.52] },
  { id: 'north-med', origin: [2.35, 48.85], target: [15.31, -4.32] },
  { id: 'south-atlantic', origin: [-46.63, -23.55], target: [13.23, -8.84] },
  { id: 'red-sea', origin: [55.27, 25.2], target: [31.24, 30.04] },
  { id: 'indian-ocean', origin: [103.82, 1.35], target: [36.82, -1.29] },
  { id: 'meridian', origin: [-0.12, 51.5], target: [28.04, -26.2] },
];

// Map [lon, lat] into clean 800x420 equirectangular SVG space focused on world-to-Africa framing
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

const buildArcPath = (from: LonLat, to: LonLat): string => {
  const [x1, y1] = projectPoint(from);
  const [x2, y2] = projectPoint(to);
  const mx = (x1 + x2) / 2;
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const arcLift = Math.min(90, Math.max(24, dist * 0.28));
  const my = (y1 + y2) / 2 - arcLift;
  return `M ${x1} ${y1} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${x2} ${y2}`;
};

const GlobalAfricaLanguageGraphic: React.FC = () => {
  const reduceMotion = useReducedMotion();

  const worldPaths = useMemo(
    () => WORLD_CONTINENTS.map((poly) => toSvgPath(poly)),
    []
  );
  const africaPath = useMemo(() => toSvgPath(AFRICA_OUTLINE), []);
  const madagascarPath = useMemo(() => toSvgPath(MADAGASCAR_OUTLINE), []);

  return (
    <div className="w-full rounded-[20px] overflow-hidden">
      <div className="relative px-3 sm:px-5 py-4">
        <svg
          viewBox="0 0 800 420"
          className="w-full h-auto block select-none"
          role="img"
          aria-label="Illustration of global pathways connecting to the African continent"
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

            <linearGradient id="pathwayArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#397BFF" stopOpacity="0.7" />
              <stop offset="55%" stopColor="#DDBB82" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#4DE4E8" stopOpacity="0.85" />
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

          {/* Global landmass silhouette */}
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

          {/* Clean geometric signal pathways connecting global regions to Africa */}
          {GLOBAL_PATHWAYS.map((pathway, idx) => {
            const d = buildArcPath(pathway.origin, pathway.target);
            const [ox, oy] = projectPoint(pathway.origin);
            const [tx, ty] = projectPoint(pathway.target);

            return (
              <g key={pathway.id}>
                <path
                  d={d}
                  fill="none"
                  stroke="url(#pathwayArcGrad)"
                  strokeWidth="1.35"
                  strokeDasharray={idx % 2 === 0 ? undefined : '4 5'}
                  opacity="0.78"
                />

                {!reduceMotion && (
                  <circle r="2.8" fill="#DDBB82">
                    <animateMotion
                      dur={`${2.6 + idx * 0.4}s`}
                      repeatCount="indefinite"
                      path={d}
                    />
                  </circle>
                )}

                <circle
                  cx={ox}
                  cy={oy}
                  r="3"
                  className="fill-[#2563EB]/75 dark:fill-[#4DE4E8]/80"
                />

                <circle
                  cx={tx}
                  cy={ty}
                  r="4.2"
                  className="fill-[#DDBB82] stroke-[#0B1424] dark:stroke-[#171B1C]"
                  strokeWidth="1.2"
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};

export default GlobalAfricaLanguageGraphic;
