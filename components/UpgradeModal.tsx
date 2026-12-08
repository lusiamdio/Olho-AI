import React from 'react';
import { AFRITRANSLATE_MODELS, ADD_ONS } from '../constants';
import { CheckIcon, CloseIcon } from './Icons';

interface UpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  highlightedPlan?: string | null;
  onChoosePlan: (planName: string) => void;
  onContactSales: () => void;
}

const UpgradeModal: React.FC<UpgradeModalProps> = ({ isOpen, onClose, highlightedPlan, onChoosePlan, onContactSales }) => {
  if (!isOpen) return null;

  const premiumModels = AFRITRANSLATE_MODELS.filter(m => m.name === 'Basic' || m.name === 'Premium' || m.name === 'Training');
  const enterpriseModel = AFRITRANSLATE_MODELS.find(m => m.name === 'Entreprise');
  const hasHighlight = !!highlightedPlan;

  return (
    <div
      className="fixed inset-0 bg-[#080B12]/70 backdrop-blur-md flex items-center justify-center z-50 animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-modal-title"
    >
      <div
        className="bg-white/95 dark:bg-[#0B1424]/95 backdrop-blur-xl rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] overflow-y-auto m-4"
        onClick={e => e.stopPropagation()}
      >
        <div className="p-6 md:p-8 relative">
          <button onClick={onClose} className="absolute top-4 right-4 text-[#475569] dark:text-[#A7B0C0] hover:text-[#0B1424] dark:hover:text-[#F5F7FA] transition-colors" aria-label="Close modal">
            <CloseIcon className="w-6 h-6" />
          </button>

          <div className="text-center mb-8">
            <h2 id="upgrade-modal-title" className="font-brand text-3xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">Upgrade Your Olho AI Plan</h2>
            <p className="text-sm text-[#475569] dark:text-[#A7B0C0] mt-2">Unlock enterprise cultural intelligence and translation capabilities across 54 African countries.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mb-10">
            {premiumModels.map((model) => {
              const isHighlighted = highlightedPlan === model.name;
              return (
                <div
                  key={model.name}
                  className={`bg-slate-900/[0.03] dark:bg-white/[0.03] p-6 rounded-2xl flex flex-col transition-all duration-300 transform ${
                    isHighlighted ? 'scale-[1.03] ring-2 ring-[#2563EB] dark:ring-[#397BFF] shadow-lg' : ''
                  } ${hasHighlight && !isHighlighted ? 'scale-95 opacity-70' : ''} ${
                    !hasHighlight ? 'hover:-translate-y-1' : ''
                  }`}
                >
                  <h3 className="font-brand text-xl font-semibold text-[#0B1424] dark:text-[#F5F7FA]">{model.name}</h3>
                  <p className="text-3xl font-bold font-mono-tabular my-4 text-[#2563EB] dark:text-[#4DE4E8]">{model.price || 'Custom Pricing'}</p>
                  <ul className="space-y-2.5 text-[#0B1424]/85 dark:text-[#F5F7FA]/85 text-xs mb-6 flex-grow">
                    {model.features?.map(feature => (
                      <li key={feature} className="flex items-start gap-2.5">
                        <CheckIcon className="w-4 h-4 text-[#2563EB] dark:text-[#4DE4E8] flex-shrink-0 mt-0.5" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <button
                    onClick={() => model.price ? onChoosePlan(model.name) : onContactSales()}
                    className="w-full mt-auto py-2.5 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] text-xs font-semibold rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-colors"
                  >
                    {model.price ? 'Choose Plan' : 'Request Enterprise'}
                  </button>
                </div>
              );
            })}

            {enterpriseModel && (() => {
              const isHighlighted = highlightedPlan === enterpriseModel.name;
              return (
                <div className={`p-6 rounded-2xl flex flex-col shadow-lg transition-all duration-300 transform bg-[#2563EB] dark:bg-[#397BFF] ${
                  isHighlighted ? 'ring-2 ring-white scale-[1.03]' : ''
                } ${hasHighlight && !isHighlighted ? 'scale-95 opacity-70' : ''} ${
                  !hasHighlight ? 'hover:-translate-y-1' : ''
                }`}>
                  <h3 className="font-brand text-xl font-semibold text-white">Enterprise</h3>
                  <p className="text-sm font-medium my-4 text-white/90">Custom solutions for your organization.</p>
                  <ul className="space-y-2.5 text-white/90 text-xs mb-6 flex-grow">
                    {enterpriseModel.features?.map(feature => (
                      <li key={feature} className="flex items-start gap-2.5">
                        <CheckIcon className="w-4 h-4 text-white flex-shrink-0 mt-0.5" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <button
                    onClick={onContactSales}
                    className="w-full mt-auto py-2.5 bg-white text-[#2563EB] text-xs font-semibold rounded-xl hover:bg-white/90 transition-colors"
                  >
                    Request Enterprise
                  </button>
                </div>
              );
            })()}
          </div>

          <div>
            <h3 className="font-brand text-xl font-bold text-[#0B1424] dark:text-[#F5F7FA] text-center mb-6">Power-up with Add-ons</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {ADD_ONS.map(addon => (
                <div key={addon.name} className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-4 rounded-2xl flex items-center gap-4">
                  <div className="bg-[#2563EB]/10 dark:bg-[#397BFF]/15 p-3 rounded-xl flex-shrink-0 text-[#2563EB] dark:text-[#4DE4E8]">
                    <addon.icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-sm text-[#0B1424] dark:text-[#F5F7FA]">{addon.name} <span className="text-xs font-mono-tabular text-[#2563EB] dark:text-[#4DE4E8]">{addon.price}</span></h4>
                    <p className="text-xs text-[#475569] dark:text-[#A7B0C0] mt-0.5">{addon.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default UpgradeModal;
