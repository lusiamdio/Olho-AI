import React from 'react';
import { AFRITRANSLATE_MODELS, ADD_ONS } from '../constants';
import { CheckIcon } from './Icons';
import type { UserPlan } from '../types';

interface PricingProps {
    onChoosePlan: (planName: string) => void;
    onContactSales: () => void;
    currentUserPlan: UserPlan;
}

const Pricing: React.FC<PricingProps> = ({ onChoosePlan, onContactSales, currentUserPlan }) => {
    const subscriptionModels = AFRITRANSLATE_MODELS.filter(m => m.name !== 'Free');
    const enterpriseModel = subscriptionModels.find(m => m.name === 'Entreprise');
    const standardModels = subscriptionModels.filter(m => m.name !== 'Entreprise');

    return (
        <div className="animate-fade-in text-[#0B1424] dark:text-[#F5F7FA] max-w-5xl mx-auto py-4 px-4">
            <div className="text-center mb-10">
                <h1 className="font-brand text-2xl md:text-3xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">Account & Billing</h1>
                <p className="text-sm text-[#475569] dark:text-[#A7B0C0] mt-1 max-w-lg mx-auto">
                    Manage your Olho AI subscription and billing details.
                </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-stretch">
                {standardModels.map((model) => {
                    const isCurrentPlan = model.name === currentUserPlan;
                    return (
                        <div
                            key={model.name}
                            className={`p-6 rounded-2xl flex flex-col relative transition-all duration-300 ${
                                isCurrentPlan
                                    ? 'bg-[#2563EB]/[0.08] dark:bg-[#397BFF]/[0.12]'
                                    : model.isFeatured
                                        ? 'bg-slate-900/[0.045] dark:bg-white/[0.045]'
                                        : 'bg-slate-900/[0.03] dark:bg-white/[0.03] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.05]'
                            }`}
                        >
                            <div className="flex items-center justify-between mb-1">
                                <h3 className="font-brand text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA]">{model.name}</h3>
                                {isCurrentPlan ? (
                                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">Current Plan</span>
                                ) : model.isFeatured ? (
                                    <span className="text-[11px] font-semibold text-[#2563EB] dark:text-[#4DE4E8]">Popular</span>
                                ) : null}
                            </div>
                            <p className="text-2xl font-bold font-mono-tabular my-2 text-[#0B1424] dark:text-[#F5F7FA]">{model.price}</p>
                            <p className="text-[#475569] dark:text-[#A7B0C0] text-xs mb-5 min-h-[32px] leading-relaxed">
                                {
                                    model.name === 'Basic' ? 'For casual multilingual creators.' :
                                    model.name === 'Premium' ? 'For localization professionals.' :
                                    'For small teams and studios.'
                                }
                            </p>
                            <ul className="space-y-2.5 text-[#0B1424]/85 dark:text-[#F5F7FA]/85 text-xs mb-6 flex-grow">
                                {model.features?.map(feature => (
                                    <li key={feature} className="flex items-start gap-2.5">
                                        <CheckIcon className="w-4 h-4 text-[#2563EB] dark:text-[#4DE4E8] flex-shrink-0 mt-0.5" />
                                        <span>{feature}</span>
                                    </li>
                                ))}
                            </ul>
                            <button
                                onClick={() => onChoosePlan(model.name)}
                                disabled={isCurrentPlan}
                                className={`w-full mt-auto py-2.5 text-xs font-semibold rounded-xl transition-colors ${
                                    isCurrentPlan
                                        ? 'bg-slate-900/[0.05] dark:bg-white/[0.05] text-[#475569] dark:text-[#A7B0C0] cursor-default'
                                        : model.isFeatured
                                            ? 'bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8]'
                                            : 'bg-slate-900/[0.06] dark:bg-white/[0.06] text-[#0B1424] dark:text-[#F5F7FA] hover:bg-slate-900/[0.1] dark:hover:bg-white/[0.1]'
                                }`}
                            >
                                {isCurrentPlan ? 'Active Plan' : 'Select Plan'}
                            </button>
                        </div>
                    );
                })}
            </div>

            {enterpriseModel && (
                <div className={`mt-6 p-6 rounded-2xl flex flex-col md:flex-row items-center gap-4 ${currentUserPlan === 'Entreprise' ? 'bg-[#2563EB]/[0.08] dark:bg-[#397BFF]/[0.12]' : 'bg-slate-900/[0.03] dark:bg-white/[0.03]'}`}>
                    <div className="flex-grow text-center md:text-left">
                        <h3 className="font-brand text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA]">Enterprise</h3>
                        <p className="text-[#475569] dark:text-[#A7B0C0] text-xs mt-1">
                            Custom infrastructure with API access and dedicated enterprise support.
                        </p>
                    </div>
                    <div className="flex-shrink-0">
                        <button
                            onClick={onContactSales}
                            disabled={currentUserPlan === 'Entreprise'}
                            className="px-5 py-2.5 bg-[#2563EB] dark:bg-[#397BFF] text-[#F5F7FA] text-xs font-semibold rounded-xl hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] transition-colors disabled:opacity-50 disabled:cursor-default"
                        >
                            {currentUserPlan === 'Entreprise' ? 'Active' : 'Request Enterprise'}
                        </button>
                    </div>
                </div>
            )}

            <div className="mt-10 pt-4">
                <h2 className="font-brand text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA] mb-4">Add-ons</h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {ADD_ONS.map(addon => (
                        <div key={addon.name} className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-4 rounded-2xl flex gap-3 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.05] transition-colors">
                            <div className="bg-[#2563EB]/10 dark:bg-[#397BFF]/15 p-2.5 rounded-xl h-fit flex-shrink-0 text-[#2563EB] dark:text-[#4DE4E8]">
                                <addon.icon className="w-4 h-4" />
                            </div>
                            <div>
                                <h4 className="font-semibold text-[#0B1424] dark:text-[#F5F7FA] text-xs">{addon.name}</h4>
                                <p className="text-xs text-[#2563EB] dark:text-[#4DE4E8] font-bold font-mono-tabular mt-0.5">{addon.price}</p>
                                <p className="text-[11px] text-[#475569] dark:text-[#A7B0C0] mt-1 leading-snug">{addon.description}</p>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            <div className="mt-10 pt-4">
                <h2 className="font-brand text-lg font-bold text-[#0B1424] dark:text-[#F5F7FA] mb-4">FAQ</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-4 rounded-2xl">
                        <h4 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] mb-1">Change plan later?</h4>
                        <p className="text-xs text-[#475569] dark:text-[#A7B0C0]">Yes, upgrade or downgrade anytime. Prorated charges apply.</p>
                    </div>
                    <div className="bg-slate-900/[0.03] dark:bg-white/[0.03] p-4 rounded-2xl">
                        <h4 className="text-xs font-semibold text-[#0B1424] dark:text-[#F5F7FA] mb-1">Cancel anytime?</h4>
                        <p className="text-xs text-[#475569] dark:text-[#A7B0C0]">Yes, cancel anytime. Access remains until your billing cycle ends.</p>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Pricing;
