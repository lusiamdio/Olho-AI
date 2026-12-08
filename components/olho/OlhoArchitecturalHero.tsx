import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'framer-motion';
import type { View } from '../../types';

interface OlhoArchitecturalHeroProps {
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  onOpenPage: (view: View) => void;
  onScrollToSection: (sectionId: string) => void;
  onGetStarted: () => void;
  onBackToTop: () => void;
}

interface PathwayTileSpec {
  id: string;
  side: 'left' | 'right';
  xPercent: number;
  yPercent: number;
  size: number;
  elevation: number;
  variant: 'gold' | 'charcoal' | 'glass';
  delay: number;
  glow?: boolean;
}

const PATHWAY_TILES: PathwayTileSpec[] = [
  // Left pathway — stepping inward and converging toward central AI processor
  { id: 'L1', side: 'left', xPercent: 8, yPercent: 25, size: 74, elevation: 18, variant: 'charcoal', delay: 0.14 },
  { id: 'L2', side: 'left', xPercent: 13, yPercent: 48, size: 92, elevation: 34, variant: 'gold', delay: 0.2, glow: true },
  { id: 'L3', side: 'left', xPercent: 18, yPercent: 68, size: 64, elevation: 12, variant: 'glass', delay: 0.25 },
  { id: 'L4', side: 'left', xPercent: 23, yPercent: 34, size: 80, elevation: 26, variant: 'glass', delay: 0.28 },
  { id: 'L5', side: 'left', xPercent: 28, yPercent: 56, size: 70, elevation: 42, variant: 'charcoal', delay: 0.34 },
  { id: 'L6', side: 'left', xPercent: 34, yPercent: 43, size: 58, elevation: 30, variant: 'gold', delay: 0.4, glow: true },
  { id: 'L7', side: 'left', xPercent: 38, yPercent: 63, size: 46, elevation: 20, variant: 'glass', delay: 0.44 },

  // Right pathway — exact architectural symmetry converging from right flank
  { id: 'R1', side: 'right', xPercent: 92, yPercent: 25, size: 74, elevation: 18, variant: 'charcoal', delay: 0.14 },
  { id: 'R2', side: 'right', xPercent: 87, yPercent: 48, size: 92, elevation: 34, variant: 'gold', delay: 0.2, glow: true },
  { id: 'R3', side: 'right', xPercent: 82, yPercent: 68, size: 64, elevation: 12, variant: 'glass', delay: 0.25 },
  { id: 'R4', side: 'right', xPercent: 77, yPercent: 34, size: 80, elevation: 26, variant: 'glass', delay: 0.28 },
  { id: 'R5', side: 'right', xPercent: 72, yPercent: 56, size: 70, elevation: 42, variant: 'charcoal', delay: 0.34 },
  { id: 'R6', side: 'right', xPercent: 66, yPercent: 43, size: 58, elevation: 30, variant: 'gold', delay: 0.4, glow: true },
  { id: 'R7', side: 'right', xPercent: 62, yPercent: 63, size: 46, elevation: 20, variant: 'glass', delay: 0.44 },
];

type FloorTileTone = 'gold' | 'ivory' | 'charcoal' | 'graphite';

interface FloorTile {
  row: number;
  col: number;
  tone: FloorTileTone;
  lit: boolean;
}

const buildPerspectiveFloorTiles = (): FloorTile[] => {
  const rows = 8;
  const cols = 12;
  const tiles: FloorTile[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const distCenter = Math.abs(col - 5.5) + Math.abs(row - 3.5);
      const hash = (row * 17 + col * 31) % 19;
      let tone: FloorTileTone = 'charcoal';
      if ((row === 3 || row === 4) && (col === 5 || col === 6)) {
        tone = 'gold';
      } else if (hash === 2 || hash === 7 || (distCenter < 3.2 && (row + col) % 2 === 0)) {
        tone = 'gold';
      } else if (hash === 5 || hash === 13 || (row % 3 === 1 && col % 4 === 2)) {
        tone = 'ivory';
      } else if ((row + col) % 2 === 0) {
        tone = 'graphite';
      }
      tiles.push({
        row,
        col,
        tone,
        lit: distCenter <= 2.9,
      });
    }
  }
  return tiles;
};

const PixelCluster: React.FC = () => {
  const squares = [
    [0, 1, 0, 1, 1],
    [1, 0, 1, 1, 0],
    [0, 1, 1, 0, 1],
    [1, 1, 0, 1, 1],
  ];
  return (
    <div className="grid grid-cols-5 gap-[3px]" aria-hidden="true">
      {squares.flatMap((row, rIdx) =>
        row.map((active, cIdx) => {
          const isHighlight = (rIdx + cIdx) % 3 === 0;
          return (
            <span
              key={`${rIdx}-${cIdx}`}
              className="w-[4px] h-[4px] sm:w-[5px] sm:h-[5px] rounded-[1px]"
              style={{
                backgroundColor: active
                  ? isHighlight
                    ? '#DDBB82'
                    : '#C9A66B'
                  : 'rgba(201,166,107,0.16)',
                opacity: active ? (isHighlight ? 0.95 : 0.65) : 0.5,
              }}
            />
          );
        })
      )}
    </div>
  );
};

const OlhoEyeWordmark: React.FC = () => (
  <span className="inline-flex items-center gap-2.5 select-none">
    <svg
      width="22"
      height="16"
      viewBox="0 0 28 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M2 10C5.2 4.6 9.4 2.5 14 2.5C18.6 2.5 22.8 4.6 26 10C22.8 15.4 18.6 17.5 14 17.5C9.4 17.5 5.2 15.4 2 10Z"
        stroke="#C9A66B"
        strokeWidth="1.25"
      />
      <rect
        x="11"
        y="7"
        width="6"
        height="6"
        transform="rotate(45 14 10)"
        stroke="#DDBB82"
        strokeWidth="1.15"
      />
      <circle cx="14" cy="10" r="1.4" fill="#F2EFE8" />
    </svg>
    <span className="font-brand text-[11px] sm:text-xs font-semibold tracking-[0.28em] text-[#F2EFE8] uppercase">
      OLHO AI
    </span>
  </span>
);

const ProcessorChip: React.FC<{ size?: 'md' | 'sm'; pulseIntensity?: number }> = ({
  size = 'md',
  pulseIntensity = 1,
}) => {
  const isSm = size === 'sm';
  const dim = isSm ? 'w-20 h-20 sm:w-24 sm:h-24' : 'w-24 h-24 sm:w-32 sm:h-32';
  const pinCount = isSm ? 7 : 9;
  const pins = Array.from({ length: pinCount });

  return (
    <div className={`relative ${dim} flex items-center justify-center select-none`}>
      <div
        className="absolute -inset-10 rounded-full pointer-events-none transition-opacity duration-500"
        style={{
          background:
            'radial-gradient(circle, rgba(221,187,130,0.34) 0%, rgba(201,166,107,0.12) 42%, rgba(23,27,28,0) 72%)',
          opacity: pulseIntensity,
        }}
      />

      {/* Four-sided electronic gold pins */}
      <div className="absolute -top-2.5 inset-x-3 flex justify-between pointer-events-none">
        {pins.map((_, i) => (
          <span key={`pt-${i}`} className="w-[1.5px] h-2.5 bg-gradient-to-b from-[#DDBB82]/30 to-[#DDBB82]" />
        ))}
      </div>
      <div className="absolute -bottom-2.5 inset-x-3 flex justify-between pointer-events-none">
        {pins.map((_, i) => (
          <span key={`pb-${i}`} className="w-[1.5px] h-2.5 bg-gradient-to-t from-[#DDBB82]/30 to-[#DDBB82]" />
        ))}
      </div>
      <div className="absolute -left-2.5 inset-y-3 flex flex-col justify-between pointer-events-none">
        {pins.map((_, i) => (
          <span key={`pl-${i}`} className="h-[1.5px] w-2.5 bg-gradient-to-r from-[#DDBB82]/30 to-[#DDBB82]" />
        ))}
      </div>
      <div className="absolute -right-2.5 inset-y-3 flex flex-col justify-between pointer-events-none">
        {pins.map((_, i) => (
          <span key={`pr-${i}`} className="h-[1.5px] w-2.5 bg-gradient-to-l from-[#DDBB82]/30 to-[#DDBB82]" />
        ))}
      </div>

      {/* Outer gold chassis */}
      <div
        className="relative w-full h-full rounded-[12px] p-[1.5px] shadow-[0_18px_45px_rgba(0,0,0,0.85),0_0_28px_rgba(201,166,107,0.28)]"
        style={{
          background: 'linear-gradient(135deg, #F2EFE8 0%, #DDBB82 32%, #C9A66B 68%, #7C6236 100%)',
        }}
      >
        <div className="w-full h-full rounded-[11px] bg-[#1A1E1F] p-2 sm:p-2.5 flex items-center justify-center relative overflow-hidden">
          <span className="absolute top-1.5 left-1.5 w-2 h-2 border-t border-l border-[#C9A66B]/60" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 border-t border-r border-[#C9A66B]/60" />
          <span className="absolute bottom-1.5 left-1.5 w-2 h-2 border-b border-l border-[#C9A66B]/60" />
          <span className="absolute bottom-1.5 right-1.5 w-2 h-2 border-b border-r border-[#C9A66B]/60" />

          <div
            className="w-full h-full rounded-[7px] flex items-center justify-center relative border border-[#DDBB82]/70"
            style={{
              background:
                'linear-gradient(145deg, rgba(221,187,130,0.92) 0%, rgba(201,166,107,0.84) 48%, rgba(145,112,60,0.92) 100%)',
              boxShadow: 'inset 0 1px 6px rgba(242,239,232,0.5)',
            }}
          >
            <svg
              className="w-10 h-10 sm:w-12 sm:h-12"
              viewBox="0 0 48 48"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <rect x="6" y="6" width="36" height="36" rx="4" stroke="#171B1C" strokeWidth="1" strokeOpacity="0.45" />
              <path
                d="M11 24C14.8 17.8 19.3 15.2 24 15.2C28.7 15.2 33.2 17.8 37 24C33.2 30.2 28.7 32.8 24 32.8C19.3 32.8 14.8 30.2 11 24Z"
                stroke="#171B1C"
                strokeWidth="1.6"
                fill="#171B1C"
                fillOpacity="0.12"
              />
              <circle cx="24" cy="24" r="4.2" fill="#171B1C" />
              <circle cx="24" cy="24" r="1.5" fill="#F2EFE8" />
              <path d="M12 12L17 17M36 12L31 17M12 36L17 31M36 36L31 31" stroke="#171B1C" strokeWidth="1" strokeOpacity="0.55" />
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
};

const OlhoArchitecturalHero: React.FC<OlhoArchitecturalHeroProps> = ({
  scrollContainerRef,
  onOpenPage,
  onScrollToSection,
  onGetStarted,
  onBackToTop,
}) => {
  const reduceMotion = useReducedMotion();
  const wrapperRef = useRef<HTMLDivElement>(null);

  const [mouseTilt, setMouseTilt] = useState({ x: 0, y: 0 });
  const [hoveredTile, setHoveredTile] = useState<string | null>(null);
  const [activeStage, setActiveStage] = useState<0 | 1 | 2>(0);
  const [showIndicator, setShowIndicator] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const floorTiles = useMemo(() => buildPerspectiveFloorTiles(), []);

  // Scroll-scrubbed progress (0 at top of hero, 1 when hero sticky stage completes)
  // Continuously reverses when scrolling up/down so Layer 2 glides out from behind Layer 1 and back in behind it.
  const scrollProgress = useMotionValue(0);

  // Layer 1 (Upper Frame, z-20): rests high-center at p=0, lifts upward out of the way on scroll down, returns on scroll up
  const upperY = useTransform(scrollProgress, [0, 0.58, 1], ['0vh', '-42vh', '-54vh']);
  const upperScale = useTransform(scrollProgress, [0, 0.58, 1], [1, 0.95, 0.92]);
  const upperOpacity = useTransform(scrollProgress, [0, 0.42, 0.68], [1, 0.95, 0]);

  // Layer 2 (Lower Frame, z-10): starts tucked behind Layer 1 (y: +14vh, scale: 0.92),
  // emerges smoothly out into center viewport as user scrolls down, and slides right back in behind Layer 1 when scrolling up!
  const lowerY = useTransform(scrollProgress, [0, 0.58, 0.86, 1], ['15vh', '0vh', '0vh', '-6vh']);
  const lowerScale = useTransform(scrollProgress, [0, 0.58, 1], [0.92, 1, 1.01]);
  const lowerOpacity = useTransform(scrollProgress, [0, 0.35, 1], [0.85, 1, 1]);
  const floorRotateX = useTransform(scrollProgress, [0, 0.65, 1], [67, 56, 54]);
  const lowerChipScale = useTransform(scrollProgress, [0, 0.6, 1], [0.9, 1.04, 1.06]);
  const lowerChipY = useTransform(scrollProgress, [0, 0.6, 1], [18, -4, -8]);

  useEffect(() => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return;

    const handleScrollTrack = () => {
      const top = scroller.scrollTop;
      const vh = window.innerHeight || 800;
      const wrapperEl = wrapperRef.current;
      const travel = wrapperEl
        ? Math.max(wrapperEl.offsetHeight - vh, vh * 0.85)
        : vh * 1.1;

      const progress = Math.min(1, Math.max(0, top / travel));
      scrollProgress.set(reduceMotion ? 0 : progress);

      setShowIndicator(top < travel + vh * 0.25);
      if (progress < 0.34) {
        setActiveStage(0);
      } else if (progress < 0.85) {
        setActiveStage(1);
      } else {
        setActiveStage(2);
      }
    };

    scroller.addEventListener('scroll', handleScrollTrack, { passive: true });
    window.addEventListener('resize', handleScrollTrack, { passive: true });
    handleScrollTrack();
    return () => {
      scroller.removeEventListener('scroll', handleScrollTrack);
      window.removeEventListener('resize', handleScrollTrack);
    };
  }, [reduceMotion, scrollContainerRef, scrollProgress]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (reduceMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setMouseTilt({
      x: Number((nx * 4.5).toFixed(2)),
      y: Number((-ny * 4.5).toFixed(2)),
    });
  };

  const handleMouseLeave = () => {
    setMouseTilt({ x: 0, y: 0 });
    setHoveredTile(null);
  };

  const scrollToStage = (stage: 0 | 1 | 2) => {
    const scroller = scrollContainerRef.current;
    if (stage === 0) {
      onBackToTop();
    } else if (stage === 1 && scroller && wrapperRef.current) {
      const vh = window.innerHeight || 800;
      const travel = Math.max(wrapperRef.current.offsetHeight - vh, vh * 0.85);
      scroller.scrollTo({ top: Math.round(travel * 0.68), behavior: 'smooth' });
    } else {
      onScrollToSection('discovery-section');
    }
  };

  return (
    <div
      ref={wrapperRef}
      className="relative w-full h-[205vh] min-h-[1260px] bg-[#171B1C] text-[#F2EFE8] select-none"
    >
      {/* Right-side vertical architectural navigation & glowing diamond indicator */}
      <aside
        className={`hidden md:flex fixed right-4 lg:right-7 top-1/2 -translate-y-1/2 z-40 flex-col items-center gap-3 transition-opacity duration-300 ${
          showIndicator ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        aria-label="Hero spatial depth progress"
      >
        <div className="relative flex flex-col items-center py-2">
          <span className="w-[1px] h-28 bg-gradient-to-b from-transparent via-[#C9A66B]/45 to-transparent" />
          {[0, 1, 2].map((stageIdx) => {
            const isActive = activeStage === stageIdx;
            const topOffset = stageIdx === 0 ? 12 : stageIdx === 1 ? 56 : 100;
            const label =
              stageIdx === 0
                ? 'Jump to Olho Hero Frame'
                : stageIdx === 1
                ? 'Reveal Intelligence Floor Grid'
                : 'Scroll to Discovery Section';
            return (
              <button
                key={stageIdx}
                type="button"
                onClick={() => scrollToStage(stageIdx as 0 | 1 | 2)}
                aria-label={label}
                style={{ top: `${topOffset}px` }}
                className="absolute left-1/2 -translate-x-1/2 -translate-y-1/2 p-1.5 group focus:outline-none"
              >
                {isActive ? (
                  <motion.span
                    layoutId="hero-diamond-indicator"
                    className="block w-2.5 h-2.5 rotate-45 bg-[#DDBB82] border border-[#F2EFE8]/80 shadow-[0_0_12px_rgba(221,187,130,0.85)]"
                    transition={{ type: 'spring', stiffness: 320, damping: 28 }}
                  />
                ) : (
                  <span className="block w-1.5 h-1.5 rounded-full bg-[#C9A66B]/45 group-hover:bg-[#DDBB82] transition-colors" />
                )}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Sticky 100vh Spatial Stage where Layer 2 glides smoothly out from behind Layer 1 and back in */}
      <div className="sticky top-0 h-screen w-full overflow-hidden flex flex-col items-center justify-start pt-[4vh] sm:pt-[4.5vh]">
        {/* Background Architectural Geometric Line Matrix */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none opacity-[0.28]"
          viewBox="0 0 1600 1000"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <line x1="0" y1="140" x2="1600" y2="700" stroke="#C9A66B" strokeWidth="0.6" strokeOpacity="0.45" />
          <line x1="1600" y1="140" x2="0" y2="700" stroke="#C9A66B" strokeWidth="0.6" strokeOpacity="0.45" />
          <line x1="0" y1="860" x2="1600" y2="320" stroke="#C9A66B" strokeWidth="0.5" strokeOpacity="0.3" />
          <line x1="1600" y1="860" x2="0" y2="320" stroke="#C9A66B" strokeWidth="0.5" strokeOpacity="0.3" />

          <line x1="80" y1="0" x2="80" y2="1000" stroke="#C9A66B" strokeWidth="0.5" strokeOpacity="0.25" />
          <line x1="1520" y1="0" x2="1520" y2="1000" stroke="#C9A66B" strokeWidth="0.5" strokeOpacity="0.25" />
          <line x1="0" y1="490" x2="1600" y2="490" stroke="#C9A66B" strokeWidth="0.5" strokeOpacity="0.22" strokeDasharray="6 10" />

          <polygon
            points="800,30 1540,500 800,960 60,500"
            stroke="#C9A66B"
            strokeWidth="0.65"
            strokeOpacity="0.32"
          />
          <polygon
            points="800,110 1420,500 800,880 180,500"
            stroke="#DDBB82"
            strokeWidth="0.55"
            strokeOpacity="0.2"
          />
          <circle cx="800" cy="500" r="420" stroke="#C9A66B" strokeWidth="0.45" strokeOpacity="0.18" />
        </svg>

        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse 75% 55% at 50% 34%, rgba(201,166,107,0.06) 0%, rgba(23,27,28,0) 70%)',
          }}
        />

        {/* ============================================================
            SECTION 2 (BEHIND LAYER 1): OVERLAPPING LOWER FRAME — 3D PERSPECTIVE TILE GRID
            Scrolls out smoothly from behind Layer 1 on scroll down, and tucks back in behind Layer 1 on scroll up
            ============================================================ */}
        <motion.section
          id="olho-lower-panel"
          style={
            reduceMotion
              ? undefined
              : {
                  y: lowerY,
                  scale: lowerScale,
                  opacity: lowerOpacity,
                }
          }
          className="absolute top-[11vh] sm:top-[12vh] inset-x-0 mx-auto z-10 w-[90vw] max-w-[1440px] h-[72vh] min-h-[500px] max-h-[780px] rounded-[20px] border border-[#C9A66B]/35 bg-[#1B1F20] shadow-[0_32px_95px_rgba(0,0,0,0.88)] overflow-hidden flex flex-col justify-end"
        >
          <div
            className="absolute inset-x-0 top-0 h-28 pointer-events-none"
            style={{
              background:
                'linear-gradient(180deg, rgba(201,166,107,0.08) 0%, rgba(27,31,32,0) 100%)',
            }}
          />

          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse 52% 48% at 50% 60%, rgba(221,187,130,0.22) 0%, rgba(201,166,107,0.06) 44%, rgba(23,27,28,0) 76%)',
            }}
          />

          {/* 3D Perspective Tile Floor Stage */}
          <div
            className="relative w-full flex-1 flex items-center justify-center overflow-hidden"
            style={{ perspective: '1050px' }}
          >
            <motion.div
              className="relative w-[135%] sm:w-[118%] max-w-[1380px] aspect-[16/10] grid grid-cols-12 gap-2 sm:gap-3 p-4"
              style={{
                transformStyle: 'preserve-3d',
                rotateX: reduceMotion ? 60 : floorRotateX,
                y: 22,
              }}
            >
              {floorTiles.map((tile) => {
                const bgStyle =
                  tile.tone === 'gold'
                    ? 'linear-gradient(145deg, #DDBB82 0%, #C9A66B 55%, #896A39 100%)'
                    : tile.tone === 'ivory'
                    ? 'linear-gradient(145deg, rgba(242,239,232,0.88) 0%, rgba(215,208,195,0.72) 100%)'
                    : tile.tone === 'graphite'
                    ? 'linear-gradient(145deg, #282E2F 0%, #1E2223 100%)'
                    : 'linear-gradient(145deg, #1D2122 0%, #141819 100%)';

                const borderStyle =
                  tile.tone === 'gold'
                    ? 'rgba(242,239,232,0.45)'
                    : tile.lit
                    ? 'rgba(221,187,130,0.5)'
                    : 'rgba(201,166,107,0.24)';

                return (
                  <div
                    key={`${tile.row}-${tile.col}`}
                    className="relative rounded-[4px] border transition-colors duration-300"
                    style={{
                      background: bgStyle,
                      borderColor: borderStyle,
                      boxShadow: tile.lit
                        ? '0 0 20px rgba(201,166,107,0.24), inset 0 1px 4px rgba(242,239,232,0.18)'
                        : 'inset 0 1px 2px rgba(255,255,255,0.04)',
                    }}
                  />
                );
              })}

              {/* Orthogonal golden circuit pathways across floor seams */}
              <div
                className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2px]"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(201,166,107,0.45) 28%, rgba(242,239,232,0.88) 50%, rgba(201,166,107,0.45) 72%, transparent 100%)',
                }}
              />
              <div
                className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px]"
                style={{
                  background:
                    'linear-gradient(180deg, transparent 0%, rgba(201,166,107,0.45) 28%, rgba(242,239,232,0.88) 50%, rgba(201,166,107,0.45) 72%, transparent 100%)',
                }}
              />
            </motion.div>

            {/* Central Elevated AI Processor Hub sitting atop the perspective grid */}
            <div className="absolute left-1/2 top-[56%] -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center">
              <motion.div
                style={
                  reduceMotion
                    ? undefined
                    : {
                        scale: lowerChipScale,
                        y: lowerChipY,
                      }
                }
              >
                <ProcessorChip size="sm" pulseIntensity={1} />
              </motion.div>
            </div>

            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-24"
              style={{
                background:
                  'linear-gradient(180deg, #1B1F20 0%, rgba(27,31,32,0.75) 55%, rgba(27,31,32,0) 100%)',
              }}
            />
          </div>

          <div className="relative z-20 px-6 sm:px-10 py-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#C9A66B]/15 bg-[#171B1C]/65 backdrop-blur-sm">
            <span className="text-[10px] font-mono-tabular uppercase tracking-[0.24em] text-[#C9A66B]">
              54 COUNTRIES · CULTURAL INTELLIGENCE ARCHITECTURE
            </span>
            <button
              type="button"
              onClick={() => onScrollToSection('discovery-section')}
              className="text-[10px] uppercase tracking-[0.22em] text-[#F2EFE8] hover:text-[#DDBB82] transition-colors whitespace-nowrap"
            >
              EXPLORE INFRASTRUCTURE ↓
            </button>
          </div>
        </motion.section>

        {/* ============================================================
            SECTION 1 (FOREGROUND LAYER): MAIN HERO FRAME (UPPER FLOATING PANEL)
            ============================================================ */}
        <motion.section
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 20, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
          style={
            reduceMotion
              ? undefined
              : {
                  y: upperY,
                  scale: upperScale,
                  opacity: upperOpacity,
                }
          }
          className="relative z-20 mx-auto w-[90vw] max-w-[1440px] h-[74vh] min-h-[520px] max-h-[800px] rounded-[20px] border border-[#C9A66B]/40 bg-[#202526]/95 shadow-[0_38px_100px_-20px_rgba(0,0,0,0.92),0_0_55px_-18px_rgba(201,166,107,0.16)] flex flex-col justify-between overflow-hidden px-5 sm:px-9 lg:px-12 py-5 sm:py-7"
        >
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 50% 54%, rgba(221,187,130,0.11) 0%, rgba(37,42,43,0.22) 38%, rgba(23,27,28,0.45) 100%)',
            }}
          />
          <span className="pointer-events-none absolute top-3.5 left-3.5 w-3 h-3 border-t border-l border-[#C9A66B]/45 rounded-tl-[6px]" />
          <span className="pointer-events-none absolute top-3.5 right-3.5 w-3 h-3 border-t border-r border-[#C9A66B]/45 rounded-tr-[6px]" />

          {/* TOP NAVIGATION INSIDE MAIN HERO FRAME */}
          <header className="relative z-20 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={onBackToTop}
              className="text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-[#DDBB82] rounded px-1 py-0.5 whitespace-nowrap shrink-0"
              aria-label="Olho AI Home"
            >
              <OlhoEyeWordmark />
            </button>

            <nav
              className="hidden md:flex items-center gap-7 lg:gap-9 text-[10px] lg:text-[11px] font-medium uppercase tracking-[0.22em] text-[#C9A66B]"
              aria-label="Primary hero navigation"
            >
              <button
                type="button"
                onClick={() => onOpenPage('about')}
                className="hover:text-[#F2EFE8] transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:text-[#F2EFE8]"
              >
                ABOUT US
              </button>
              <button
                type="button"
                onClick={() => onScrollToSection('engine-section')}
                className="hover:text-[#F2EFE8] transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:text-[#F2EFE8]"
              >
                INTELLIGENCE
              </button>
              <button
                type="button"
                onClick={() => onScrollToSection('discovery-section')}
                className="hover:text-[#F2EFE8] transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:text-[#F2EFE8]"
              >
                TECHNOLOGY
              </button>
              <button
                type="button"
                onClick={onGetStarted}
                className="text-[#DDBB82] hover:text-[#F2EFE8] border border-[#C9A66B]/45 hover:border-[#DDBB82] px-3.5 py-1.5 rounded-[6px] transition-all whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#DDBB82]"
              >
                GET STARTED
              </button>
            </nav>

            <div className="md:hidden flex items-center gap-3">
              <button
                type="button"
                onClick={onGetStarted}
                className="text-[10px] uppercase tracking-[0.2em] text-[#DDBB82] border border-[#C9A66B]/45 px-2.5 py-1 rounded-[5px] whitespace-nowrap"
              >
                GET STARTED
              </button>
              <button
                type="button"
                onClick={() => setMobileNavOpen((prev) => !prev)}
                className="text-[10px] uppercase tracking-[0.2em] text-[#C9A66B] px-2 py-1"
                aria-expanded={mobileNavOpen}
                aria-label="Toggle hero menu"
              >
                {mobileNavOpen ? 'CLOSE' : 'MENU'}
              </button>
            </div>
          </header>

          {mobileNavOpen && (
            <div className="md:hidden relative z-30 mt-2 rounded-xl border border-[#C9A66B]/30 bg-[#171B1C]/95 px-4 py-3 flex flex-col gap-2.5 text-[11px] uppercase tracking-[0.2em] text-[#C9A66B]">
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onOpenPage('about');
                }}
                className="text-left py-1 hover:text-[#F2EFE8]"
              >
                ABOUT US
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onScrollToSection('engine-section');
                }}
                className="text-left py-1 hover:text-[#F2EFE8]"
              >
                INTELLIGENCE
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  onScrollToSection('discovery-section');
                }}
                className="text-left py-1 hover:text-[#F2EFE8]"
              >
                TECHNOLOGY
              </button>
            </div>
          )}

          {/* HERO INTRODUCTION TEXT */}
          <motion.div
            initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.75, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-20 mx-auto max-w-3xl text-center pt-2 sm:pt-3"
          >
            <h1 className="text-[10px] sm:text-xs font-medium uppercase tracking-[0.22em] sm:tracking-[0.26em] text-[#C9A66B] leading-[1.85]">
              <span className="block">
                WE ARE OLHO AI, BUILDING THE INTELLIGENCE INFRASTRUCTURE
              </span>
              <span className="block text-[#DDBB82]">
                CONNECTING GLOBAL BUSINESS WITH AFRICA&apos;S CULTURAL REALITY.
              </span>
            </h1>
          </motion.div>

          {/* CENTRAL 3D VISUAL — THE SYMMETRICAL INTELLIGENCE PATHWAY & AI PROCESSOR */}
          <div
            className="relative z-10 flex-1 w-full flex items-center justify-center my-2"
            style={{ perspective: '1200px' }}
          >
            <div
              className="relative w-full h-full max-w-[1140px] flex items-center justify-center transition-transform duration-300 ease-out"
              style={{
                transformStyle: 'preserve-3d',
                transform: reduceMotion
                  ? undefined
                  : `rotateX(${mouseTilt.y}deg) rotateY(${mouseTilt.x}deg)`,
              }}
            >
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none"
                viewBox="0 0 1100 380"
                preserveAspectRatio="xMidYMid meet"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="olhoTraceLeft" x1="0%" y1="50%" x2="100%" y2="50%">
                    <stop offset="0%" stopColor="#C9A66B" stopOpacity="0.06" />
                    <stop offset="65%" stopColor="#C9A66B" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#DDBB82" stopOpacity="0.92" />
                  </linearGradient>
                  <linearGradient id="olhoTraceRight" x1="100%" y1="50%" x2="0%" y2="50%">
                    <stop offset="0%" stopColor="#C9A66B" stopOpacity="0.06" />
                    <stop offset="65%" stopColor="#C9A66B" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#DDBB82" stopOpacity="0.92" />
                  </linearGradient>
                </defs>

                <path d="M85 95 L250 132 L410 165 L500 186" stroke="url(#olhoTraceLeft)" strokeWidth="1" />
                <path d="M135 186 L310 186 L500 186" stroke="url(#olhoTraceLeft)" strokeWidth="1.2" />
                <path d="M195 262 L360 226 L440 202 L500 194" stroke="url(#olhoTraceLeft)" strokeWidth="0.9" />

                <path d="M1015 95 L850 132 L690 165 L600 186" stroke="url(#olhoTraceRight)" strokeWidth="1" />
                <path d="M965 186 L790 186 L600 186" stroke="url(#olhoTraceRight)" strokeWidth="1.2" />
                <path d="M905 262 L740 226 L660 202 L600 194" stroke="url(#olhoTraceRight)" strokeWidth="0.9" />

                <ellipse
                  cx="550"
                  cy="190"
                  rx="380"
                  ry="118"
                  stroke="#C9A66B"
                  strokeWidth="0.6"
                  strokeOpacity="0.22"
                  strokeDasharray="4 8"
                />
                <ellipse
                  cx="550"
                  cy="190"
                  rx="220"
                  ry="72"
                  stroke="#DDBB82"
                  strokeWidth="0.7"
                  strokeOpacity="0.32"
                />
              </svg>

              {PATHWAY_TILES.map((tile) => {
                const isHovered = hoveredTile === tile.id;
                const isOuterMobileHidden = tile.id === 'L1' || tile.id === 'R1' || tile.id === 'L3' || tile.id === 'R3';
                const surfaceBg =
                  tile.variant === 'gold'
                    ? 'linear-gradient(135deg, rgba(221,187,130,0.92) 0%, rgba(201,166,107,0.72) 55%, rgba(124,98,54,0.85) 100%)'
                    : tile.variant === 'charcoal'
                    ? 'linear-gradient(135deg, rgba(42,48,49,0.92) 0%, rgba(28,33,34,0.88) 100%)'
                    : 'linear-gradient(135deg, rgba(37,42,43,0.48) 0%, rgba(23,27,28,0.34) 100%)';

                return (
                  <motion.div
                    key={tile.id}
                    onMouseEnter={() => setHoveredTile(tile.id)}
                    onMouseLeave={() => setHoveredTile(null)}
                    initial={
                      reduceMotion
                        ? { opacity: 1 }
                        : {
                            opacity: 0,
                            x: tile.side === 'left' ? -36 : 36,
                            y: 18,
                            scale: 0.85,
                          }
                    }
                    animate={{
                      opacity: 1,
                      x: 0,
                      y: 0,
                      scale: isHovered ? 1.09 : 1,
                    }}
                    transition={{
                      duration: 0.72,
                      delay: reduceMotion ? 0 : tile.delay,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    style={{
                      left: `${tile.xPercent}%`,
                      top: `${tile.yPercent}%`,
                      width: `${tile.size}px`,
                      height: `${tile.size}px`,
                      marginLeft: `-${tile.size / 2}px`,
                      marginTop: `-${tile.size / 2}px`,
                      transformStyle: 'preserve-3d',
                    }}
                    className={`absolute ${
                      isOuterMobileHidden ? 'hidden sm:block' : 'block'
                    } cursor-pointer group`}
                  >
                    <div
                      className="absolute inset-0 rounded-[8px] bg-black/55 blur-md pointer-events-none transition-transform duration-300"
                      style={{
                        transform: `rotateX(62deg) rotateZ(45deg) translateZ(-${tile.elevation * 0.55}px) scale(0.92)`,
                      }}
                    />

                    <div
                      className="relative w-full h-full rounded-[8px] border transition-all duration-300"
                      style={{
                        background: surfaceBg,
                        borderColor: isHovered
                          ? '#F2EFE8'
                          : tile.glow
                          ? 'rgba(221,187,130,0.85)'
                          : 'rgba(201,166,107,0.48)',
                        boxShadow: isHovered
                          ? '0 22px 40px rgba(0,0,0,0.65), 0 0 26px rgba(221,187,130,0.45)'
                          : tile.glow
                          ? '0 16px 32px rgba(0,0,0,0.55), 0 0 18px rgba(201,166,107,0.22)'
                          : '0 12px 26px rgba(0,0,0,0.48)',
                        transform: `rotateX(60deg) rotateZ(45deg) translateZ(${
                          isHovered ? tile.elevation + 14 : tile.elevation
                        }px)`,
                      }}
                    >
                      <div className="absolute inset-[7px] rounded-[4px] border border-[#F2EFE8]/15 pointer-events-none" />
                    </div>
                  </motion.div>
                );
              })}

              <motion.div
                initial={reduceMotion ? { opacity: 1 } : { opacity: 0, scale: 0.78 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.8, delay: 0.36, ease: [0.16, 1, 0.3, 1] }}
                className="relative z-20 flex flex-col items-center"
                style={{ transform: 'translateZ(56px)' }}
              >
                <ProcessorChip size="md" pulseIntensity={mouseTilt.x !== 0 || mouseTilt.y !== 0 ? 1 : 0.85} />
              </motion.div>
            </div>
          </div>

          {/* BOTTOM FOOTER INSIDE UPPER FRAME */}
          <div className="relative z-20 flex items-end justify-between gap-4 pt-1">
            <button
              type="button"
              onClick={onBackToTop}
              className="inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.22em] text-[#C9A66B] hover:text-[#F2EFE8] transition-colors whitespace-nowrap focus:outline-none focus-visible:text-[#F2EFE8]"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 16 16"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
              >
                <rect x="4" y="4" width="8" height="8" rx="1.2" stroke="#DDBB82" strokeWidth="1" />
                <rect x="6.3" y="6.3" width="3.4" height="3.4" fill="#C9A66B" />
                <path
                  d="M6 1.5V4M10 1.5V4M6 12V14.5M10 12V14.5M1.5 6H4M1.5 10H4M12 6H14.5M12 10H14.5"
                  stroke="#C9A66B"
                  strokeWidth="1"
                />
              </svg>
              <span>BACK TO TOP</span>
            </button>

            <PixelCluster />
          </div>
        </motion.section>
      </div>
    </div>
  );
};

export default OlhoArchitecturalHero;
