import React from 'react';
import ScrollReveal from './olho/ScrollReveal';

const PrivacyPolicy: React.FC = () => {
  return (
    <ScrollReveal className="max-w-4xl mx-auto py-8 text-[#5C5447] dark:text-[#B5AEA0]">
      <h1 className="text-3xl sm:text-4xl font-bold text-[#171B1C] dark:text-[#F2EFE8] mb-10 text-center">Privacy Policy</h1>
      <div className="space-y-8">
        <section>
          <h2 className="text-xl font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">Introduction</h2>
          <p>This Privacy Policy describes Olho AI's policies and procedures on the collection, use, and disclosure of your information when you use our cultural intelligence platform and services.</p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">Information We Collect</h2>
          <p>While using our service, we may ask you to provide personally identifiable information that can be used to contact or identify you, including:</p>
          <ul className="list-disc list-inside mt-2 space-y-1 pl-4">
            <li>Work email address and name</li>
            <li>Organization details for enterprise inquiries</li>
            <li>Workspace inputs submitted for localization and analysis</li>
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">Use of Your Data</h2>
          <ul className="list-disc list-inside mt-2 space-y-1 pl-4">
            <li><strong className="text-[#171B1C] dark:text-[#F2EFE8]">Service Delivery:</strong> To operate, maintain, and improve Olho AI's translation and cultural intelligence capabilities.</li>
            <li><strong className="text-[#171B1C] dark:text-[#F2EFE8]">Account Management:</strong> To manage workspace access and enterprise plans.</li>
            <li><strong className="text-[#171B1C] dark:text-[#F2EFE8]">Communication:</strong> To respond to discovery requests and support inquiries.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">Data Security & Processing</h2>
          <p>Olho AI implements industry-standard safeguards to protect submitted workspace data. AI processing requests are routed securely to configured language model endpoints.</p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-[#171B1C] dark:text-[#F2EFE8] mb-2">Contact Us</h2>
          <p>For privacy inquiries, contact <a href="mailto:privacy@olho.ai" className="text-[#896A39] dark:text-[#DDBB82] hover:underline">privacy@olho.ai</a>.</p>
        </section>
      </div>
    </ScrollReveal>
  );
};

export default PrivacyPolicy;