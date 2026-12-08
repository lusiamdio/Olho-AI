import React from 'react';

interface ConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
}

const ConfirmationModal: React.FC<ConfirmationModalProps> = ({ isOpen, onClose, onConfirm, title, message }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-[#080B12]/70 backdrop-blur-md flex items-center justify-center z-50 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirmation-modal-title"
    >
      <div
        className="bg-white/95 dark:bg-[#0B1424]/95 backdrop-blur-xl rounded-2xl shadow-2xl w-full max-w-md m-4 p-6"
        onClick={e => e.stopPropagation()}
      >
        <h2 id="confirmation-modal-title" className="font-brand text-xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">{title}</h2>
        <p className="text-sm text-[#475569] dark:text-[#A7B0C0] mt-2 mb-6 leading-relaxed">{message}</p>
        <div className="flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-900/[0.06] dark:bg-white/[0.06] text-[#0B1424] dark:text-[#F5F7FA] text-xs font-semibold rounded-xl hover:bg-slate-900/[0.1] dark:hover:bg-white/[0.1] transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 bg-red-600 text-white text-xs font-semibold rounded-xl hover:bg-red-700 transition-colors"
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmationModal;