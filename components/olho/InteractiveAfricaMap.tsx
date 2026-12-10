import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AFRICA_OUTLINE,
  MADAGASCAR_OUTLINE,
  AFRICAN_HUBS,
  HubLocation,
  projectAfricaSVG,
  polygonToSvgPath,
} from './GeoData';
import { useTheme } from '../../contexts/ThemeContext';
import ScrollReveal from './ScrollReveal';

const InteractiveAfricaMap: React.FC = () => {
  const [selectedHub, setSelectedHub] = useState<HubLocation>(AFRICAN_HUBS[0]);
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  const africaPath = useMemo(() => polygonToSvgPath(AFRICA_OUTLINE), []);
  const madagascarPath = useMemo(() => polygonToSvgPath(MADAGASCAR_OUTLINE), []);

  const projectedHubs = useMemo(
    () =>
      AFRICAN_HUBS.map((hub) => {
        const [x, y] = projectAfricaSVG([hub.lon, hub.lat]);
        return { ...hub, x, y };
      }),
    []
  );

  const activeFlows = useMemo(() => {
    const active = projectedHubs.find((h) => h.id === selectedHub.id) || projectedHubs[0];
    const peers = projectedHubs.filter((h) => h.id !== active.id).slice(0, 5);
    return peers.map((peer) => {
      const mx = (active.x + peer.x) / 2;
      const my = (active.y + peer.y) / 2 - Math.hypot(peer.x - active.x, peer.y - active.y) * 0.18;
      return {
        id: `${active.id}-${peer.id}`,
        d: `M ${active.x} ${active.y} Q ${mx} ${my} ${peer.x} ${peer.y}`,
      };
    });
  }, [projectedHubs, selectedHub.id]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
      {/* Left 7 Cols: Borderless, Background-Free Interactive Continental Vector Map */}
      <div className="lg:col-span-7 relative">
        <svg
          viewBox="0 0 800 820"
          className="w-full h-auto max-h-[540px] relative z-10 select-none"
          role="img"
          aria-label="Interactive map of Africa highlighting regional cultural and linguistic markets"
        >
          <defs>
            <radialGradient id="africa-fill" cx="50%" cy="45%" r="55%">
              <stop offset="0%" stopColor={isDark ? '#302A21' : '#DFD5C3'} stopOpacity="0.92" />
              <stop offset="100%" stopColor={isDark ? '#1D2122' : '#ECE6DA'} stopOpacity="0.88" />
            </radialGradient>
            <linearGradient id="flow-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={isDark ? '#DDBB82' : '#896A39'} stopOpacity="0.95" />
              <stop offset="100%" stopColor={isDark ? '#C9A66B' : '#7C6236'} stopOpacity="0.3" />
            </linearGradient>
          </defs>

          {/* Continent Silhouette */}
          <path
            d={africaPath}
            fill="url(#africa-fill)"
            stroke={isDark ? '#C9A66B' : '#896A39'}
            strokeOpacity={isDark ? '0.62' : '0.48'}
            strokeWidth="1.8"
          />
          <path
            d={madagascarPath}
            fill="url(#africa-fill)"
            stroke={isDark ? '#C9A66B' : '#896A39'}
            strokeOpacity={isDark ? '0.52' : '0.42'}
            strokeWidth="1.5"
          />

          {/* Subtle Latitude/Longitude Reference Lines */}
          <line
            x1="70"
            y1="395"
            x2="730"
            y2="395"
            stroke={isDark ? '#DDBB82' : '#896A39'}
            strokeOpacity={isDark ? '0.1' : '0.12'}
            strokeDasharray="4 6"
          />
          <line
            x1="400"
            y1="45"
            x2="400"
            y2="765"
            stroke={isDark ? '#DDBB82' : '#896A39'}
            strokeOpacity={isDark ? '0.1' : '0.12'}
            strokeDasharray="4 6"
          />

          {/* Animated Country-to-Country Data Flow Arcs */}
          {activeFlows.map((flow, index) => (
            <path
              key={flow.id}
              d={flow.d}
              fill="none"
              stroke="url(#flow-grad)"
              strokeWidth="1.75"
              strokeDasharray="6 6"
            >
              <animate
                attributeName="stroke-dashoffset"
                from="24"
                to="0"
                dur={`${2.4 + index * 0.25}s`}
                repeatCount="indefinite"
              />
            </path>
          ))}

          {/* Interactive Country Nodes */}
          {projectedHubs.map((hub) => {
            const isSelected = hub.id === selectedHub.id;
            const accentHex = isDark ? '#DDBB82' : '#896A39';
            const primaryHex = isDark ? '#C9A66B' : '#7C6236';
            return (
              <g
                key={hub.id}
                transform={`translate(${hub.x}, ${hub.y})`}
                className="cursor-pointer group"
                onMouseEnter={() => setSelectedHub(hub)}
                onClick={() => setSelectedHub(hub)}
                tabIndex={0}
                role="button"
                aria-label={`Inspect ${hub.country} cultural intelligence`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedHub(hub);
                  }
                }}
              >
                <circle r="24" fill="transparent" />
                {isSelected && (
                  <circle
                    r="16"
                    fill="none"
                    stroke={accentHex}
                    strokeOpacity="0.6"
                    strokeWidth="1.5"
                  />
                )}
                <circle
                  r={isSelected ? 10 : 7}
                  fill={isSelected ? accentHex : primaryHex}
                  fillOpacity={isSelected ? 0.28 : 0.2}
                />
                <circle
                  r={isSelected ? 5.5 : 4}
                  fill={isSelected ? accentHex : isDark ? '#F2EFE8' : '#7C6236'}
                  stroke={isDark ? '#171B1C' : '#F2EFE8'}
                  strokeWidth="1.5"
                />
                <text
                  x={hub.lon > 30 ? -12 : 12}
                  y="4"
                  textAnchor={hub.lon > 30 ? 'end' : 'start'}
                  fill={isSelected ? (isDark ? '#F2EFE8' : '#171B1C') : isDark ? '#B5AEA0' : '#5C5447'}
                  fontSize="13"
                  fontWeight={isSelected ? '700' : '500'}
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  className="pointer-events-none transition-colors"
                >
                  {hub.country}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Right 5 Cols: Open Borderless Contextual Discovery Info */}
      <ScrollReveal className="lg:col-span-5 space-y-7">
        <div className="flex flex-wrap gap-2">
          {AFRICAN_HUBS.slice(0, 6).map((hub) => {
            const active = hub.id === selectedHub.id;
            return (
              <button
                key={hub.id}
                onClick={() => setSelectedHub(hub)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#896A39] dark:bg-[#C9A66B] text-[#F2EFE8] dark:text-[#171B1C]'
                    : 'text-[#5C5447] dark:text-[#B5AEA0] hover:text-[#171B1C] dark:hover:text-[#F2EFE8]'
                }`}
              >
                {hub.country}
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={selectedHub.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="space-y-6"
          >
            <div>
              <div className="flex items-center gap-2 text-xs text-[#896A39] dark:text-[#DDBB82] font-medium mb-2">
                <span>{selectedHub.region}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular text-[#5C5447] dark:text-[#B5AEA0]">
                  {Math.abs(selectedHub.lat).toFixed(2)}°{selectedHub.lat >= 0 ? 'N' : 'S'},{' '}
                  {Math.abs(selectedHub.lon).toFixed(2)}°{selectedHub.lon >= 0 ? 'E' : 'W'}
                </span>
              </div>
              <h3 className="text-3xl sm:text-4xl font-bold text-[#171B1C] dark:text-[#F2EFE8] tracking-tight">
                {selectedHub.country}
              </h3>
              <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0] mt-1">{selectedHub.name}</p>
            </div>

            <div className="space-y-5 pt-2">
              <div>
                <h4 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-1">
                  Linguistic Landscape
                </h4>
                <p className="text-sm text-[#896A39] dark:text-[#DDBB82] font-medium">
                  {selectedHub.languages}
                </p>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-1">
                  Cultural & Communication Context
                </h4>
                <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0] leading-relaxed">
                  {selectedHub.culturalContext}
                </p>
              </div>

              <div>
                <h4 className="text-xs font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-1">
                  Commercial Dynamics
                </h4>
                <p className="text-sm text-[#5C5447] dark:text-[#B5AEA0]">
                  {selectedHub.commercialFocus}
                </p>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        <p className="text-xs text-[#5C5447] dark:text-[#B5AEA0]">
          Hover or select any country node on the map to inspect regional cultural context.
        </p>
      </ScrollReveal>
    </div>
  );
};

export default InteractiveAfricaMap;
