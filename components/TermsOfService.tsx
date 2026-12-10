import React from 'react';
import ScrollReveal from './olho/ScrollReveal';

const TermsOfService: React.FC = () => {
  return (
    <ScrollReveal className="max-w-4xl mx-auto py-8 text-[#5C5447] dark:text-[#B5AEA0]">
      <h1 className="text-3xl sm:text-4xl font-bold text-[#171B1C] dark:text-[#F2EFE8] mb-10 text-center">Terms of Service</h1>
      <div className="space-y-8">
        <section>
          <h2 className="text-xl font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">1. Introduction</h2>
          <p>Welcome to Olho AI. These terms and conditions outline the rules and regulations for the use of the Olho AI platform and infrastructure. By accessing this platform, you accept these terms and conditions.</p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">2. Intellectual Property Rights</h2>
          <p>Other than the content you own, under these Terms, Olho AI and/or its licensors own all intellectual property rights and materials contained in this platform. You are granted a limited license only for purposes of viewing and utilizing the services provided.</p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">3. Restrictions</h2>
          <p>You are specifically restricted from all of the following:</p>
          <ul className="list-disc list-inside mt-2 space-y-1 pl-4">
            <li>Republishing platform materials for unauthorized resale.</li>
            <li>Selling, sublicensing, or commercializing proprietary system architecture.</li>
            <li>Using this platform in any way that disrupts service integrity or violates applicable laws.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">4. Your Content</h2>
          <p>By submitting text, audio, or documents for processing, you grant Olho AI a limited, non-exclusive license solely to process, adapt, and return your requested outputs. You retain ownership of your original content.</p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">5. Warranties & Liability</h2>
          <p>This platform is provided "as is." Illustrative market previews are intended for demonstration purposes and do not constitute formal legal or regulatory advice.</p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">6. Changes to Terms</h2>
          <p>Olho AI may revise these terms periodically to reflect evolving platform capabilities and regulatory standards.</p>
        </section>
      </div>
    </ScrollReveal>
  );
};

export default TermsOfService;