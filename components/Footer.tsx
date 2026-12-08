import React from 'react';

interface FooterProps {
  onShowTerms: () => void;
  onShowPrivacy: () => void;
  onShowLanding: () => void;
}

const Footer: React.FC<FooterProps> = ({ onShowTerms, onShowPrivacy, onShowLanding }) => {
  return (
    <footer className="flex-shrink-0 p-4 text-xs text-[#475569] dark:text-[#A7B0C0]">
      <div className="flex items-center justify-center gap-x-4 gap-y-1 flex-wrap">
        <span>
          &copy; 2026{' '}
          <button onClick={onShowLanding} className="hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors">
            Olho AI
          </button>
        </span>
        <div className="flex items-center gap-x-2">
          <button onClick={onShowTerms} className="hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors">
            Terms
          </button>
          <span aria-hidden="true">·</span>
          <button onClick={onShowPrivacy} className="hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors">
            Privacy
          </button>
        </div>
      </div>
    </footer>
  );
};

export default Footer;