import React, { useState } from 'react';
import ScrollReveal from './olho/ScrollReveal';

const Spinner = () => <svg className="animate-spin h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>;

const CheckIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-emerald-500 dark:text-[#4DE4E8]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
    </svg>
);

const ContactForm: React.FC = () => {
    const [name, setName] = useState('');
    const [company, setCompany] = useState('');
    const [email, setEmail] = useState('');
    const [message, setMessage] = useState('');
    
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);

    // Replace this with your own Formspree form endpoint ID.
    // Create a form at formspree.io and set the recipient to sales@neurogrowthlabs.co.za
    const FORMSPREE_ENDPOINT = "https://formspree.io/f/YOUR_UNIQUE_ID";

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setSuccess(false);

        if (!name.trim() || !email.trim() || !message.trim()) {
            setError("Please fill out all required fields.");
            return;
        }

        if (!/\S+@\S+\.\S+/.test(email)) {
            setError("Please enter a valid email address.");
            return;
        }

        setIsSubmitting(true);
        const formData = new FormData();
        formData.append('name', name);
        formData.append('company', company);
        formData.append('email', email);
        formData.append('message', message);

        try {
            const response = await fetch(FORMSPREE_ENDPOINT, {
                method: 'POST',
                body: formData,
                headers: {
                    'Accept': 'application/json'
                }
            });

            if (response.ok) {
                setSuccess(true);
                setName('');
                setCompany('');
                setEmail('');
                setMessage('');
            } else {
                 const data = await response.json();
                if (data.errors) {
                    setError(data.errors.map((err: { message: string }) => err.message).join(', '));
                } else if (data.error) {
                     setError(data.error);
                } else {
                    setError("An unexpected error occurred. Please try again.");
                }
            }
        } catch (err) {
            setError("An error occurred. Please check your network and try again.");
        } finally {
            setIsSubmitting(false);
        }
    };
    
    if (success) {
        return (
            <ScrollReveal className="max-w-2xl mx-auto py-8 text-center">
                 <div className="w-16 h-16 bg-[#0891B2]/10 dark:bg-[#4DE4E8]/15 rounded-full flex items-center justify-center mb-6 mx-auto">
                    <CheckIcon />
                </div>
                <h2 className="text-3xl font-bold text-[#0B1424] dark:text-[#F5F7FA] mb-4">Enquiry Received</h2>
                <p className="text-base text-[#475569] dark:text-[#A7B0C0]">Thank you for reaching out to Olho AI. Our team will respond shortly to schedule your discovery session.</p>
                 <button onClick={() => setSuccess(false)} className="mt-8 text-sm text-[#0891B2] dark:text-[#4DE4E8] hover:underline font-semibold">
                    Send another enquiry
                </button>
            </ScrollReveal>
        )
    }

    return (
        <ScrollReveal className="max-w-2xl mx-auto py-8">
            <div className="text-center mb-10 space-y-2">
                <p className="text-xs font-semibold tracking-wider text-[#0891B2] dark:text-[#4DE4E8]">Connect with Olho AI</p>
                <h1 className="text-3xl sm:text-4xl font-bold text-[#0B1424] dark:text-[#F5F7FA]">Talk to Our Team</h1>
                <p className="text-base text-[#475569] dark:text-[#A7B0C0]">Tell us about your target African markets and cultural intelligence requirements.</p>
            </div>
            
            <form onSubmit={handleSubmit} className="space-y-6" noValidate>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                        <label htmlFor="name" className="block text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] mb-1.5">Full Name</label>
                        <input 
                            type="text" 
                            id="name"
                            name="name" 
                            value={name} 
                            onChange={e => setName(e.target.value)} 
                            className="w-full p-3.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] transition text-[#0B1424] dark:text-[#F5F7FA] placeholder-[#475569]/50 dark:placeholder-[#A7B0C0]/50 text-sm" 
                            placeholder="e.g. Amara Koffi"
                            required
                        />
                    </div>
                    <div>
                        <label htmlFor="company" className="block text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] mb-1.5">Organisation</label>
                        <input 
                            type="text" 
                            id="company" 
                            name="company"
                            value={company} 
                            onChange={e => setCompany(e.target.value)} 
                            className="w-full p-3.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] transition text-[#0B1424] dark:text-[#F5F7FA] placeholder-[#475569]/50 dark:placeholder-[#A7B0C0]/50 text-sm" 
                            placeholder="e.g. Meridian Financial Group"
                        />
                    </div>
                </div>
                <div>
                    <label htmlFor="email" className="block text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] mb-1.5">Work Email</label>
                    <input 
                        type="email" 
                        id="email" 
                        name="email"
                        value={email} 
                        onChange={e => setEmail(e.target.value)} 
                        className="w-full p-3.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] transition text-[#0B1424] dark:text-[#F5F7FA] placeholder-[#475569]/50 dark:placeholder-[#A7B0C0]/50 text-sm" 
                        placeholder="you@company.com"
                        required
                    />
                </div>
                <div>
                    <label htmlFor="message" className="block text-xs font-semibold text-[#475569] dark:text-[#A7B0C0] mb-1.5">How can we help?</label>
                    <textarea 
                        id="message" 
                        name="message"
                        value={message} 
                        onChange={e => setMessage(e.target.value)} 
                        rows={5} 
                        className="w-full p-3.5 bg-slate-900/[0.04] dark:bg-white/[0.04] rounded-lg focus:outline-none focus:ring-1 focus:ring-[#2563EB] dark:focus:ring-[#397BFF] transition text-[#0B1424] dark:text-[#F5F7FA] placeholder-[#475569]/50 dark:placeholder-[#A7B0C0]/50 text-sm resize-y" 
                        placeholder="Share your target regions, languages, or enterprise integration needs."
                        required
                    />
                </div>
                {error && (
                    <p className="text-red-500 dark:text-red-400 text-center text-sm bg-red-500/10 p-2 rounded-md">{error}</p>
                )}
                <div>
                    <button 
                        type="submit" 
                        disabled={isSubmitting}
                        className="w-full py-3.5 bg-[#2563EB] dark:bg-[#397BFF] hover:bg-[#1D4ED8] dark:hover:bg-[#2c6ae8] text-[#F5F7FA] text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-wait flex items-center justify-center"
                    >
                        {isSubmitting ? <Spinner /> : 'Send Enquiry'}
                    </button>
                </div>
            </form>
        </ScrollReveal>
    );
};

export default ContactForm;