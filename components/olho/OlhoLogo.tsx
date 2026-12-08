import React from 'react';

interface OlhoLogoProps {
  className?: string;
  showWordmark?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export const OlhoMark: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg
    viewBox="0 0 36 36"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="olho-arc-grad" x1="4" y1="6" x2="32" y2="30" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0891B2" className="dark:[stop-color:#4DE4E8]" />
        <stop offset="100%" stopColor="#2563EB" className="dark:[stop-color:#397BFF]" />
      </linearGradient>
    </defs>
    <path
      d="M4.5 18C7.8 11.4 12.6 8.2 18 8.2C23.4 8.2 28.2 11.4 31.5 18C28.2 24.6 23.4 27.8 18 27.8C12.6 27.8 7.8 24.6 4.5 18Z"
      stroke="url(#olho-arc-grad)"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle
      cx="18"
      cy="18"
      r="6.2"
      className="stroke-[#2563EB] dark:stroke-[#397BFF]"
      strokeOpacity="0.65"
      strokeWidth="1.25"
    />
    <circle cx="18" cy="18" r="2.6" className="fill-[#0891B2] dark:fill-[#4DE4E8]" />
  </svg>
);

export const OlhoLogo: React.FC<OlhoLogoProps> = ({
  className = '',
  showWordmark = true,
  size = 'md',
}) => {
  const markSizes = {
    sm: 'w-6 h-6',
    md: 'w-7 h-7',
    lg: 'w-9 h-9',
  };
  const textSizes = {
    sm: 'text-sm',
    md: 'text-base',
    lg: 'text-xl',
  };

  return (
    <span className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      <OlhoMark className={markSizes[size]} />
      {showWordmark && (
        <span
          className={`font-brand font-bold tracking-tight text-[#0B1424] dark:text-[#F5F7FA] transition-colors ${textSizes[size]}`}
        >
          OLHO AI
        </span>
      )}
    </span>
  );
};

export default OlhoLogo;
