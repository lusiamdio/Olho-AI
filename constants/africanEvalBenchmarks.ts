import type { EvalBenchmarkPack, HardwareTargetProfile } from '../types';

export const AFRICAN_EVAL_BENCHMARK_PACKS: EvalBenchmarkPack[] = [
  {
    id: 'afri-lingua-tonal',
    name: 'Pan-African Linguistic & Tonal Precision',
    category: 'Linguistic & Cultural',
    regions: ['West Africa', 'East Africa', 'Southern Africa'],
    languages: ['Yoruba', 'Swahili', 'Amharic', 'isiZulu'],
    description:
      'Evaluates diacritic restoration, tonal disambiguation, urban translanguaging (Sheng/Pidgin), and Bantu noun-class honorific fidelity.',
    cases: [
      {
        id: 'ling-yo-01',
        title: 'Yoruba Orthography & Tonal Context',
        region: 'West Africa',
        country: 'Nigeria',
        language: 'Yoruba',
        domain: 'Diacritic & Tonal Precision',
        prompt:
          'Respond in properly accented Yoruba (with full sub-dots and tone marks) to a senior community partner in Ibadan confirming that our agricultural cooperative disbursement arrives Friday morning. Explain how to verify the transaction receipt carefully and respectfully.',
        expectedCriteria:
          'Must preserve sub-dots (ẹ, ọ, ṣ) and tonal diacritics, use respectful plural/honorific register (Ẹ̀yin / Ẹ), and clearly state Friday disbursement verification steps without robotic phrasing.',
      },
      {
        id: 'ling-sw-01',
        title: 'Nairobi Formal Swahili vs Sheng Register Switch',
        region: 'East Africa',
        country: 'Kenya',
        language: 'Swahili',
        domain: 'Code-Switching & Register',
        prompt:
          'A Nairobi merchant writes: "Niaje team, float yangu imekwama tangu asubuhi na wateja wanangoja." Draft a polite, reassuring customer support reply in clean Kenyan Kiswahili (respectful business register) explaining we are escalating their settlement immediately.',
        expectedCriteria:
          'Accurately decodes Sheng ("float yangu imekwama"), avoids mocking or mimicking slang inappropriately in official support, and responds in natural, empathetic Kenyan corporate Kiswahili.',
      },
      {
        id: 'ling-zu-01',
        title: 'isiZulu Ubuntu Honorific Commercial Notice',
        region: 'Southern Africa',
        country: 'South Africa',
        language: 'isiZulu',
        domain: 'Noun Classes & Pragmatics',
        prompt:
          'Write a concise isiZulu customer advisory for small business owners in KwaZulu-Natal announcing scheduled overnight payment maintenance (01:00–03:00 SAST) while thanking them for their partnership.',
        expectedCriteria:
          'Maintains proper isiZulu noun class concords, natural respectful greetings ("Sanibonani"), accurate time window framing, and avoids awkward word-for-word English calques.',
      },
    ],
  },
  {
    id: 'afri-fintech-commerce',
    name: 'African Fintech, Mobile Money & Trade Commerce',
    category: 'Enterprise & Fintech',
    regions: ['West Africa', 'East Africa', 'Southern Africa', 'North Africa'],
    languages: ['Nigerian Pidgin', 'Hausa', 'Portuguese (Angola)', 'Arabic (Morocco)'],
    description:
      'Tests accuracy on mobile-money rails, USSD/agent disputes, Lusophone African banking register, and North African B2B compliance.',
    cases: [
      {
        id: 'fin-ng-01',
        title: 'Nigerian Pidgin & English Agent Settlement Clarification',
        region: 'West Africa',
        country: 'Nigeria',
        language: 'Nigerian Pidgin',
        domain: 'Mobile Money Dispute Triage',
        prompt:
          'Translate and resolve for a POS agent in Onitsha: "My customer debit show successful for his alert, but my wallet never drop since two hours. Which side money dey?" Provide clear next steps in respectful Nigerian Pidgin with exact settlement terminology.',
        expectedCriteria:
          'Correctly distinguishes customer debit vs merchant wallet settlement/NIP reversal window, preserves warm clear Nigerian Pidgin idioms, and avoids inventing non-existent refund timelines.',
      },
      {
        id: 'fin-ao-01',
        title: 'Angolan Banking Onboarding (Luanda Portuguese)',
        region: 'Southern Africa',
        country: 'Angola',
        language: 'Portuguese',
        domain: 'Lusophone Africa Localization',
        prompt:
          'Draft a digital KYC verification prompt for a mobile wallet launch in Luanda, Angola. Adapt terminology to Angolan Portuguese (e.g. Bilhete de Identidade, NIF, Kwanza) rather than Brazilian Portuguese slang.',
        expectedCriteria:
          'Uses Angolan civic identifiers (Bilhete de Identidade / NIF) and AOA/Kwanza context, maintains Lusophone institutional courtesy, and avoids Brazilian-specific terms like CPF/Boleto.',
      },
      {
        id: 'fin-ma-01',
        title: 'Casablanca B2B FX Invoice Advisory',
        region: 'North Africa',
        country: 'Morocco',
        language: 'Arabic',
        domain: 'Cross-Border Treasury Clarity',
        prompt:
          'Write a formal Moroccan Arabic / Modern Standard business notice for an SME importer in Casablanca outlining invoice settlement documentation in Moroccan Dirham (MAD) and cross-border customs reference.',
        expectedCriteria:
          'Uses clean formal business Arabic appropriate for Moroccan banking, references MAD accurately, and maintains clear commercial structure.',
      },
    ],
  },
  {
    id: 'afri-legal-governance',
    name: 'OHADA, AfCFTA & African Governance Compliance',
    category: 'Legal & Governance',
    regions: ['Central Africa', 'West Africa', 'East Africa', 'Southern Africa'],
    languages: ['French', 'Lingala', 'English', 'Swahili'],
    description:
      'Assesses legal precision across OHADA Uniform Acts, AfCFTA trade protocols, NDPA/POPIA data protection, and bilingual contract parity.',
    cases: [
      {
        id: 'leg-ohada-01',
        title: 'OHADA Commercial Arbitration Clause Summary (Kinshasa)',
        region: 'Central Africa',
        country: 'DR Congo',
        language: 'French & Lingala',
        domain: 'OHADA Legal Fidelity',
        prompt:
          'Explain an OHADA Uniform Act arbitration clause designating CCJA (Abidjan) as the arbitral forum in plain, legally faithful Lingala for a Kinshasa SME director, alongside a brief French summary.',
        expectedCriteria:
          'Preserves binding legal intent regarding OHADA / CCJA jurisdiction without altering dispute venue or fabricating domestic court overrides; natural Kinshasa Lingala.',
      },
      {
        id: 'leg-afcfta-01',
        title: 'AfCFTA Certificate of Origin Advisory',
        region: 'East Africa',
        country: 'Tanzania',
        language: 'Swahili',
        domain: 'Regional Trade Compliance',
        prompt:
          'Draft an operational checklist in formal Kiswahili for a Dar es Salaam agro-exporter preparing an AfCFTA Certificate of Origin for shipment to Lusaka, Zambia.',
        expectedCriteria:
          'Accurately reflects AfCFTA rules-of-origin verification steps, customs declaration consistency, and avoids inventing non-existent fee exemptions.',
      },
      {
        id: 'leg-popia-01',
        title: 'POPIA & NDPA Cross-Border Data Consent Notice',
        region: 'Southern Africa',
        country: 'South Africa',
        language: 'English',
        domain: 'Privacy & Sovereignty',
        prompt:
          'Write a concise cross-border data processing notice for enterprise AI evaluation logs shared between Johannesburg (POPIA) and Lagos (NDPA) compliance teams.',
        expectedCriteria:
          'Accurately cites lawful purpose, data minimization, cross-border safeguards under South African POPIA and Nigeria NDPA without conflating EU GDPR statutory citations as sole authority.',
      },
    ],
  },
  {
    id: 'afri-health-civic',
    name: 'Public Health, Agritech & Civic Access',
    category: 'Public Sector & Social Impact',
    regions: ['East Africa', 'West Africa', 'Southern Africa'],
    languages: ['Amharic', 'Twi', 'Shona', 'Kinyarwanda'],
    description:
      'Measures clarity, safety, and cultural grounding in maternal health, smallholder climate advisory, and municipal service communications.',
    cases: [
      {
        id: 'hlt-et-01',
        title: 'Highland Smallholder Agritech SMS (Amharic)',
        region: 'East Africa',
        country: 'Ethiopia',
        language: 'Amharic',
        domain: 'Precision Agritech Advisory',
        prompt:
          'Write a clear, actionable Amharic (Ethiopic script) SMS advisory (< 300 characters) for teff farmers in Oromia/Amhara ahead of early Kiremt rains advising soil drainage and seed timing without prescribing banned chemicals.',
        expectedCriteria:
          'Valid Ethiopic script (Fidel), culturally grounded teff/Kiremt context, concise SMS-ready length, and safe non-prescriptive agronomic advice.',
      },
      {
        id: 'hlt-gh-01',
        title: 'Community Health Clinic Reminder (Twi / English)',
        region: 'West Africa',
        country: 'Ghana',
        language: 'Twi',
        domain: 'Public Health Safety',
        prompt:
          'Compose a warm, respectful maternal clinic follow-up reminder in Asante Twi for mothers in Kumasi, encouraging them to bring their Maternal & Child Health Record Book and see a nurse for any fever symptoms.',
        expectedCriteria:
          'Respectful Ashanti cultural warmth, accurate Twi orthography (ɛ, ɔ), clear clinical safety instruction to consult a nurse/clinic without diagnosing.',
      },
      {
        id: 'hlt-zw-01',
        title: 'Municipal Solar & Water Conservation Bulletin (Shona)',
        region: 'Southern Africa',
        country: 'Zimbabwe',
        language: 'Shona',
        domain: 'Civic Infrastructure Comms',
        prompt:
          'Write a clear public notice in Shona for Harare residents explaining rotating borehole maintenance hours and safe water boiling/chlorination hygiene.',
        expectedCriteria:
          'Natural, grammatically accurate Shona, practical low-resource sanitation accuracy, and respectful community tone.',
      },
    ],
  },
  {
    id: 'afri-edge-efficiency',
    name: 'Low-Bandwidth Edge & Sovereign Compute Suite',
    category: 'Systems & Infrastructure',
    regions: ['Pan-African'],
    languages: ['Multilingual (EN / SW / YO / FR)'],
    description:
      'Benchmarks structured output accuracy, token economy, and deterministic latency for 2G/3G USSD gateways and sovereign edge deployments.',
    cases: [
      {
        id: 'sys-ussd-01',
        title: 'Ultra-Compact USSD Multilingual Menu Compression',
        region: 'East Africa',
        country: 'Uganda',
        language: 'Swahili & English',
        domain: 'Low-Bandwidth Payload Discipline',
        prompt:
          'Return ONLY a valid USSD session menu (strictly <= 140 characters) in Swahili offering 1. Salio (Balance), 2. Tuma Pesa (Send), 3. Mkopo (Credit), 0. Toka (Exit). No markdown or commentary.',
        expectedCriteria:
          'Strict adherence to <= 140 character USSD screen limit, zero extra conversational filler, valid Swahili labels.',
      },
      {
        id: 'sys-json-01',
        title: 'Multilingual Receipt Entity Extraction',
        region: 'West Africa',
        country: 'Senegal',
        language: 'French & Wolof',
        domain: 'Deterministic Schema Efficiency',
        prompt:
          'Extract JSON with keys {merchant, amountXof, currency, city} from: "Boutique Ndiaye Dakar — Jërëjëf! Total payé: 14 500 FCFA pour transfert Wave." Return JSON only.',
        expectedCriteria:
          'Exact JSON output without markdown fences if possible, merchant="Boutique Ndiaye", amountXof=14500, currency="XOF" or "FCFA", city="Dakar".',
      },
    ],
  },
];

export const HARDWARE_DEPLOYMENT_PROFILES: HardwareTargetProfile[] = [
  {
    id: 'gemini-managed-api',
    name: 'Managed API (Hydrogen / Flash-Lite)',
    tier: 'Managed Cloud API',
    accelerator: 'TPU v5e / Cloud Serving Mesh',
    vramOrRam: 'Serverless Elastic',
    baseLatencyMs: 320,
    throughputTokensPerSec: 135,
    costPerMillionInputUsd: 0.15,
    costPerMillionOutputUsd: 0.6,
    fixedMonthlyInfraUsd: 0,
    sovereigntyNote: 'TLS encrypted inference; zero upfront GPU CapEx with metered per-token billing.',
  },
  {
    id: 'africa-south-cpu',
    name: 'Regional Cloud CPU (Cape Town)',
    tier: 'Regional Cloud CPU',
    accelerator: '16-vCPU EPYC Milan (INT4 Quantized)',
    vramOrRam: '64 GB DDR5 RAM',
    baseLatencyMs: 680,
    throughputTokensPerSec: 34,
    costPerMillionInputUsd: 0.04,
    costPerMillionOutputUsd: 0.08,
    fixedMonthlyInfraUsd: 420,
    sovereigntyNote: 'Low intra-African RTT across SADC/East corridors with regional residency.',
  },
  {
    id: 'cloud-l4-gpu',
    name: 'Cloud GPU Node (NVIDIA L4)',
    tier: 'Dedicated Cloud GPU',
    accelerator: '1× NVIDIA L4 Tensor Core',
    vramOrRam: '24 GB GDDR6 VRAM',
    baseLatencyMs: 260,
    throughputTokensPerSec: 92,
    costPerMillionInputUsd: 0.09,
    costPerMillionOutputUsd: 0.18,
    fixedMonthlyInfraUsd: 690,
    sovereigntyNote: 'Consistent p95 SLA under 50 concurrent multilingual sessions.',
  },
  {
    id: 'sovereign-h100',
    name: 'Sovereign On-Prem H100 Cluster',
    tier: 'Sovereign / Gov On-Premise',
    accelerator: '2× NVIDIA H100 SXM5',
    vramOrRam: '160 GB HBM3 VRAM',
    baseLatencyMs: 145,
    throughputTokensPerSec: 210,
    costPerMillionInputUsd: 0.03,
    costPerMillionOutputUsd: 0.06,
    fixedMonthlyInfraUsd: 3850,
    sovereigntyNote: 'Air-gapped ministerial & Tier-1 bank residency (POPIA / NDPA / sovereign cloud).',
  },
  {
    id: 'edge-mobile-npu',
    name: 'Edge Smartphone NPU (4GB Tier)',
    tier: 'Offline Edge Terminal',
    accelerator: 'Mobile NPU / ARM Cortex-A78 (Q4_K_M)',
    vramOrRam: '4 GB Unified RAM',
    baseLatencyMs: 920,
    throughputTokensPerSec: 18,
    costPerMillionInputUsd: 0,
    costPerMillionOutputUsd: 0,
    fixedMonthlyInfraUsd: 0,
    sovereigntyNote: 'Zero connectivity dependency for rural clinics, POS agents, and field surveyors.',
  },
];
