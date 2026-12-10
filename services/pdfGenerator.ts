
import { jsPDF } from "jspdf";

const MANUAL_CONTENT = [
    {
        title: "1. Introduction",
        body: `Olho AI Studio is the cultural intelligence infrastructure connecting global business with Africa's linguistic and commercial diversity across 54 countries.

This manual guides you through the operational capabilities of the Olho AI Intelligence Engine.`
    },
    {
        title: "2. Getting Started",
        body: `Accessing the Platform:
1. Navigate to the Olho AI flagship platform.
2. Open Olho Studio from the Platform menu or Get Started workflow.
3. Sign in with your workspace credentials or Google Auth.
4. Complete the Onboarding Agent process to tailor the AI to your sector.

Navigation:
- Sidebar: Access Localization Studio, Intelligence tools, and Professional suites.
- Header: Monitor your active workspace and account settings.
- Workspace: The central area where cultural adaptation, strategy, and operations occur.`
    },
    {
        title: "3. Core Tools: Localization Studio",
        body: `Localization Studio is your primary operations and strategy workspace for culturally aware translation, terminology governance, and multi-market rollouts.

Key Features:
- Regional Dialect Targeting: Drill down to country and city-level dialects (e.g., Lagos, Nairobi, Kinshasa, Kano).
- Terminology & Glossary Lock: Enforce Do-Not-Translate brand terms and standardized regional vocabulary.
- Multi-Market Rollout & Strategy Brief: Generate localized assets, channel cadence, cultural risk checks, and back-translation verification simultaneously.`
    },
    {
        title: "4. Intelligence Suite & Contracts",
        body: `Live Translation: Real-time speech-to-speech interpretation with glossary hints and transcript export.
Document Analyzer: Compliance audits, action plan extraction, structured tables, and grounded Q&A.
Research Pipeline: 7-stage traceable multi-agent research workflow with citations, contradictions, and exportable reports.
Contracts (54 African Jurisdictions): Generate, edit, localize, send, receive, digitally sign, share tracked links, and analyze counterparty engagement across all 54 African countries.`
    },
    {
        title: "5. Professional Tools",
        body: `Email Localization: Hierarchy and business etiquette alignment.
Meeting Insights: Analyze meeting transcripts, extract action items, and detect regional terminology.
Audio Transcriber: Convert speech to text while handling accents and multilingual code-switching.`
    },
    {
        title: "6. Live Conversation (Voice)",
        body: `Real-time interpretation with nuanced cultural adaptation or literal modes.`
    },
    {
        title: "7. Account & Plans",
        body: `Manage your subscription in the Plans section across Free, Premium, and Enterprise tiers.`
    }
];

export const generateOperationalManual = () => {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 20;
    const contentWidth = pageWidth - (margin * 2);
    let cursorY = margin;

    // --- COVER PAGE ---
    doc.setFillColor(23, 27, 28); // Architectural charcoal #171B1C
    doc.rect(0, 0, pageWidth, pageHeight, 'F');

    // Title
    doc.setTextColor(221, 187, 130); // Champagne gold #DDBB82
    doc.setFont("helvetica", "bold");
    doc.setFontSize(32);
    doc.text("OLHO AI", pageWidth / 2, pageHeight / 3, { align: "center" });

    doc.setTextColor(242, 239, 232); // Warm ivory #F2EFE8
    doc.setFontSize(22);
    doc.text("Operational Manual", pageWidth / 2, (pageHeight / 3) + 15, { align: "center" });

    doc.setFontSize(12);
    doc.setTextColor(201, 166, 107); // Architectural gold #C9A66B
    doc.text("Intelligence without cultural boundaries | 2026", pageWidth / 2, pageHeight - 30, { align: "center" });

    // --- CONTENT PAGES ---
    
    // Helper to add new page
    const addNewPage = () => {
        doc.addPage();
        doc.setFillColor(255, 255, 255); // White background for readability
        doc.rect(0, 0, pageWidth, pageHeight, 'F');
        cursorY = margin + 10;
        
        // Header
        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text("Olho AI Studio - Operational Manual", margin, margin);
        doc.line(margin, margin + 2, pageWidth - margin, margin + 2);
    };

    addNewPage();

    // Iterate through sections
    MANUAL_CONTENT.forEach((section) => {
        // Check if we need a new page for the title
        if (cursorY + 20 > pageHeight - margin) addNewPage();

        // Section Title
        doc.setFont("helvetica", "bold");
        doc.setFontSize(16);
        doc.setTextColor(0, 0, 0);
        doc.text(section.title, margin, cursorY);
        cursorY += 10;

        // Section Body
        doc.setFont("helvetica", "normal");
        doc.setFontSize(11);
        doc.setTextColor(60, 60, 60);

        const splitText = doc.splitTextToSize(section.body, contentWidth);
        
        // Check if body text fits
        const textHeight = splitText.length * 7; // Approx height per line
        if (cursorY + textHeight > pageHeight - margin) {
            addNewPage();
        }

        doc.text(splitText, margin, cursorY);
        cursorY += textHeight + 10; // Spacing after section
    });

    // Save
    doc.save("Olho_AI_Manual.pdf");
};
