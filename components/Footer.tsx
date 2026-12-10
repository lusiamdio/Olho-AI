import React from 'react';

interface FooterProps {
  onShowTerms: () => void;
  onShowPrivacy: () => void;
  onShowLanding: () => void;
}

const Footer: React.FC<FooterProps> = ({ onShowTerms, onShowPrivacy, onShowLanding }) => {
  return (
    <footer className="flex-shrink-0 p-4 text-xs text-[#5C5447] dark:text-[#B5AEA0]">
      <div className="flex items-center justify-center gap-x-4 gap-y-1 flex-wrap">
        <span>
          &copy; 2026{' '}
          <button onClick={onShowLanding} className="hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors">
            Olho AI
          </button>
        </span>
        <div className="flex items-center gap-x-2">
          <button onClick={onShowTerms} className="hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors">
            Terms
          </button>
          <span aria-hidden="true">·</span>
          <button onClick={onShowPrivacy} className="hover:text-[#171B1C] dark:hover:text-[#F2EFE8] transition-colors">
            Privacy
          </button>
        </div>
      </div>
    </footer>
  );
};

export default Footer;