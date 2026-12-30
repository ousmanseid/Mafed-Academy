'use client';

import React, { useState } from 'react';
import {
  MapPin,
  Navigation,
  Mail,
  ShieldCheck,
  ExternalLink,
  Send,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { SCHOOL_EMAIL } from '@/lib/school-contact';
import { SocialLinks } from './social-links';

const CAMPUS_ADDRESS = 'Bole Bulbula, Addis Ababa, Ethiopia';
const OFFICIAL_EMAIL = SCHOOL_EMAIL;
const CAMPUS_COORDINATES = { lat: 8.950631, lng: 38.79088 };

export const CampusLocationContent: React.FC = () => {
  const googleMapsDirectionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${CAMPUS_COORDINATES.lat},${CAMPUS_COORDINATES.lng}`;
  const googleMapsViewUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `MAFED Academy, ${CAMPUS_ADDRESS}`,
  )}`;

  const [showMarkerDetails, setShowMarkerDetails] = useState(true);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: '',
    website: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanName = formData.name.trim();
    const cleanEmail = formData.email.trim();
    const cleanSubject = formData.subject.trim();
    const cleanMessage = formData.message.trim();

    if (cleanName.length < 2) {
      setSubmitError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSubmitError('Please enter a valid email address.');
      return;
    }
    if (cleanSubject.length < 2) {
      setSubmitError('Please provide an inquiry subject.');
      return;
    }
    if (cleanMessage.length < 10) {
      setSubmitError('Please enter a message with at least 10 characters.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setSubmitFeedback(null);

    try {
      const res = await fetch('/api/v1/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          email: cleanEmail,
          subject: cleanSubject,
          message: cleanMessage,
          website: formData.website,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setIsSubmitted(false);
        setSubmitError(
          data?.message ||
          data?.error?.message ||
          `Your message could not be delivered right now. Please try again or email ${OFFICIAL_EMAIL}.`,
        );
        return;
      }
      setIsSubmitted(true);
      setSubmitFeedback(
        data.message ||
        `Your inquiry has been delivered to ${OFFICIAL_EMAIL} and recorded by MAFED Academy.`,
      );
      setFormData({ name: '', email: '', subject: '', message: '', website: '' });
    } catch {
      setIsSubmitted(false);
      setSubmitError(
        `Unable to reach the messaging service. Please try again or email ${OFFICIAL_EMAIL}.`,
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      {/* Section Header */}
      <div className="text-center max-w-3xl mx-auto space-y-3">
        <div className="inline-flex items-center gap-2.5 justify-center">
          <span className="h-0.5 w-7 bg-[#540518]" />
          <span className="text-xs font-bold uppercase tracking-[0.22em] text-[#540518]">
            LOCATION &amp; CONTACT
          </span>
          <span className="h-0.5 w-7 bg-[#540518]" />
        </div>
        <h2 className="font-serif text-3xl sm:text-4xl lg:text-[42px] font-bold text-[#0B1843] tracking-tight leading-tight">
          Find Our Campus &amp; Get in Touch
        </h2>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed font-sans max-w-2xl mx-auto">
          Welcome to <strong className="text-[#0B1843] font-semibold">MAFED Academy</strong> at{' '}
          <strong className="text-[#0B1843] font-semibold">Bole Bulbula</strong>, Addis Ababa, Ethiopia.
        </p>
      </div>

      {/* Main Split Grid: Single Campus Map + Campus Details */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left: Campus Map Frame (7 Cols) */}
        <div className="lg:col-span-7 flex flex-col rounded-2xl overflow-hidden border border-[#D4DCF0] bg-white shadow-sm">
          {/* Map Top Banner */}
          <div className="bg-[#0B1843] px-5 py-4 flex items-center justify-between text-white border-b-2 border-[#540518]">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#DFB478]" />
              <span className="text-xs font-bold uppercase tracking-wider">
                Bole Bulbula Campus
              </span>
            </div>
            <span className="text-[11px] font-semibold text-[#DFB478] hidden sm:inline">
              Addis Ababa, Ethiopia
            </span>
          </div>

          {/* Map Embed */}
          <div className="relative w-full h-[360px] sm:h-[420px] bg-slate-100 overflow-hidden">
            <iframe
              title="MAFED Academy Bole Bulbula, Addis Ababa Campus Map"
              src={`https://www.openstreetmap.org/export/embed.html?bbox=38.7820%2C8.9430%2C38.7995%2C8.9580&layer=mapnik&marker=${CAMPUS_COORDINATES.lat}%2C${CAMPUS_COORDINATES.lng}`}
              className="w-full h-full border-0"
              loading="lazy"
            />

            {/* Marker Button */}
            <button
              type="button"
              onClick={() => setShowMarkerDetails(!showMarkerDetails)}
              aria-label="MAFED Academy: show or hide the campus details"
              aria-expanded={showMarkerDetails}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-full group cursor-pointer focus:outline-none z-20"
            >
              <div className="relative flex flex-col items-center">
                <div className="px-3 py-1 rounded-lg bg-[#0B1843] text-[#DFB478] text-[11px] font-bold shadow-lg border border-white/25 whitespace-nowrap mb-1">
                  <span>MAFED Academy</span>
                </div>
                <div className="w-9 h-9 rounded-full bg-[#540518] border-2 border-white shadow-xl flex items-center justify-center text-[#DFB478]">
                  <MapPin className="w-4 h-4" />
                </div>
              </div>
            </button>

            {/* Campus Map Details Popup */}
            {showMarkerDetails && (
              <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:max-w-sm bg-white/95 backdrop-blur-md rounded-xl p-4 sm:p-5 border border-[#D4DCF0] shadow-xl z-30">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#540518]">
                      OFFICIAL CAMPUS LOCATION
                    </span>
                    <h3 className="font-serif font-bold text-[#0B1843] text-base leading-tight mt-0.5">
                      MAFED Academy
                    </h3>
                    <p className="text-xs text-slate-600 font-medium">{CAMPUS_ADDRESS}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMarkerDetails(false)}
                    className="text-slate-500 hover:text-slate-700 text-sm font-bold flex h-8 w-8 shrink-0 items-center justify-center cursor-pointer"
                    aria-label="Dismiss campus details card"
                  >
                    ✕
                  </button>
                </div>

                <div className="py-2.5 space-y-2 text-xs text-slate-700">
                  <div className="flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5 text-[#540518] shrink-0" />
                    <a
                      href={`mailto:${OFFICIAL_EMAIL}`}
                      className="text-[#0B1843] font-semibold hover:underline"
                    >
                      {OFFICIAL_EMAIL}
                    </a>
                  </div>
                </div>

                <div className="pt-1 flex items-center gap-2">
                  <a
                    href={googleMapsDirectionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#0B1843] hover:bg-[#540518] text-white text-[11px] font-bold uppercase tracking-wider transition-colors shadow-xs"
                  >
                    <Navigation className="w-3 h-3 text-[#DFB478]" />
                    <span>Get Directions</span>
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Bottom Map Bar */}
          <div className="p-4 sm:p-5 bg-[#FAF9F6] border-t border-[#D4DCF0] flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-[#0B1843] font-semibold">
              <MapPin className="w-4 h-4 text-[#540518] shrink-0" />
              <span>{CAMPUS_ADDRESS}</span>
            </div>
            <div className="flex items-center gap-2.5 w-full sm:w-auto">
              <a
                href={googleMapsViewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 bg-white border border-[#D4DCF0] hover:border-[#0B1843] text-[#0B1843] font-bold text-xs uppercase tracking-wider px-3.5 py-2 rounded-lg transition-colors"
              >
                <span>Open in Maps</span>
                <ExternalLink className="w-3 h-3 text-slate-500" />
              </a>
              <a
                href={googleMapsDirectionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 bg-[#540518] hover:bg-[#3D0311] text-white font-bold text-xs uppercase tracking-wider px-4 py-2 rounded-lg transition-colors shadow-sm"
              >
                <Navigation className="w-3.5 h-3.5 text-[#DFB478]" />
                <span>Directions</span>
              </a>
            </div>
          </div>
        </div>

        {/* Right: Single Campus Identity & Visitor Protocol (5 Cols) */}
        <div className="lg:col-span-5 flex flex-col justify-between space-y-6">
          <div className="bg-white rounded-2xl p-6 sm:p-8 border border-[#D4DCF0] border-t-4 border-t-[#540518] shadow-sm space-y-6 flex-1">
            <div className="border-b border-slate-100 pb-4">
              <span className="text-[10px] font-bold uppercase tracking-widest text-[#540518]">
                MAIN ACADEMY CAMPUS
              </span>
              <h3 className="font-serif text-2xl font-bold text-[#0B1843] mt-1">
                Bole Bulbula
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                {CAMPUS_ADDRESS}
              </p>
            </div>

            <div className="space-y-4 text-xs">
              <div className="flex items-start gap-3.5 p-4 rounded-xl bg-[#F2F4FA] border border-[#D4DCF0]">
                <div className="w-9 h-9 rounded-lg bg-[#0B1843] text-[#DFB478] flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <span className="font-bold text-[#0B1843] text-[13px] block">
                    Campus Location
                  </span>
                  <span className="text-slate-600 block mt-0.5 leading-relaxed">
                    {CAMPUS_ADDRESS}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-3.5 p-4 rounded-xl bg-[#FAF9F6] border border-[#D4DCF0]">
                <div className="w-9 h-9 rounded-lg bg-[#540518] text-[#DFB478] flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="font-bold text-[#0B1843] text-[13px] block">
                    Official School Email
                  </span>
                  <a
                    href={`mailto:${OFFICIAL_EMAIL}`}
                    className="text-[#540518] font-bold text-sm hover:underline block mt-1 break-all"
                  >
                    {OFFICIAL_EMAIL}
                  </a>
                </div>
              </div>

              <div className="space-y-3 pt-2">
                <span className="font-bold text-[#0B1843] text-[13px] block">Follow the school</span>
                <SocialLinks />
              </div>
            </div>
          </div>

          <div className="bg-[#0B1843] rounded-2xl p-6 text-white shadow-md flex items-start gap-4 border border-[#0B1843]">
            <ShieldCheck className="w-6 h-6 text-[#DFB478] shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <span className="text-xs font-bold text-white block uppercase tracking-wider">
                Campus Visitor &amp; Safety Protocol
              </span>
              <p className="text-xs text-slate-200 leading-relaxed">
                All prospective families, visitors, and personnel must register at campus gate reception with valid identification before entering academic buildings.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Contact Us Suite */}
      <div className="bg-white rounded-2xl border border-[#D4DCF0] border-t-4 border-t-[#0B1843] shadow-sm p-7 sm:p-10 lg:p-12 space-y-10">
        <div className="max-w-2xl">
          <span className="text-xs font-bold uppercase tracking-[0.22em] text-[#540518]">
            OFFICIAL INQUIRIES
          </span>
          <h3 className="font-serif text-2xl sm:text-3xl font-bold text-[#0B1843] tracking-tight mt-1.5">
            Contact MAFED Academy
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed mt-2">
            Write directly to our administration and admissions desk for enrollment guidance, student transfers, curriculum inquiries, or campus visits.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left 5 Cols: Official Email Channel */}
          <div className="lg:col-span-5 space-y-6">
            <div className="p-6 rounded-xl bg-[#FAF9F6] border border-[#D4DCF0] space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#0B1843] text-[#DFB478] flex items-center justify-center shrink-0">
                  <Mail className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                    Administration &amp; Admissions
                  </span>
                  <a
                    href={`mailto:${OFFICIAL_EMAIL}`}
                    className="text-sm sm:text-base font-bold text-[#0B1843] hover:underline break-all"
                  >
                    {OFFICIAL_EMAIL}
                  </a>
                </div>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                All contact form messages and email inquiries are routed directly to our official inbox at{' '}
                <strong className="text-[#0B1843]">{OFFICIAL_EMAIL}</strong>.
              </p>

              <a
                href={`mailto:${OFFICIAL_EMAIL}?subject=${encodeURIComponent('Admissions & Academy Inquiry')}`}
                className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-lg bg-[#0B1843] hover:bg-[#540518] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-sm cursor-pointer"
              >
                <Mail className="w-4 h-4 text-[#DFB478]" />
                <span>Send Us an Email</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Right 7 Cols: Interactive Contact Form */}
          <div className="lg:col-span-7 bg-[#FAF9F6] rounded-xl p-6 sm:p-8 border border-[#D4DCF0]">
            <div className="mb-5">
              <h4 className="font-bold text-[#0B1843] text-base">Write a Direct Message</h4>
              <p className="text-xs text-slate-500 mt-1">
                Complete the form below to send your inquiry directly to our school inbox.
              </p>
            </div>

            {isSubmitted ? (
              <div className="p-6 bg-[#F2F4FA] border border-[#D4DCF0] rounded-xl text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-[#0B1843] mx-auto" />
                <h5 className="font-bold text-[#0B1843] text-sm">Inquiry Submitted</h5>
                <p className="text-xs text-slate-700 max-w-md mx-auto leading-relaxed">
                  {submitFeedback}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setIsSubmitted(false);
                    setSubmitFeedback(null);
                  }}
                  className="text-xs text-[#540518] font-bold underline cursor-pointer pt-2 inline-block"
                >
                  Send another message
                </button>
              </div>
            ) : (
              <form onSubmit={handleFormSubmit} noValidate className="space-y-4 text-xs">
                {/* Honeypot anti-spam field */}
                <input
                  type="text"
                  name="website"
                  value={formData.website}
                  onChange={(e) => setFormData({ ...formData, website: e.target.value })}
                  tabIndex={-1}
                  autoComplete="off"
                  className="sr-only"
                  aria-hidden="true"
                />

                {submitError && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-xs font-medium flex items-start gap-2"
                  >
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>{submitError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="contact-name" className="block font-semibold text-slate-700 mb-1">
                      Your Full Name
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="e.g. Abebe Bekele"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 placeholder:text-slate-500 focus:outline-none focus:border-[#0B1843] focus:ring-1 focus:ring-[#0B1843]"
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-email" className="block font-semibold text-slate-700 mb-1">
                      Your Email Address
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      required
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="e.g. name@example.com"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 placeholder:text-slate-500 focus:outline-none focus:border-[#0B1843] focus:ring-1 focus:ring-[#0B1843]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="contact-subject" className="block font-semibold text-slate-700 mb-1">
                    Subject / Topic
                  </label>
                  <input
                    id="contact-subject"
                    type="text"
                    required
                    value={formData.subject}
                    onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                    placeholder="e.g. Grade 9 Natural Science Admission Inquiry"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 placeholder:text-slate-500 focus:outline-none focus:border-[#0B1843] focus:ring-1 focus:ring-[#0B1843]"
                  />
                </div>

                <div>
                  <label htmlFor="contact-message" className="block font-semibold text-slate-700 mb-1">
                    Your Message
                  </label>
                  <textarea
                    id="contact-message"
                    required
                    rows={4}
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    placeholder="Write your question regarding admissions, academic streams, or school visits..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-white text-slate-800 placeholder:text-slate-500 focus:outline-none focus:border-[#0B1843] focus:ring-1 focus:ring-[#0B1843] resize-none"
                  />
                </div>

                <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-[11px] text-slate-500">
                    Delivered to <strong className="text-[#0B1843]">{OFFICIAL_EMAIL}</strong>
                  </span>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-lg bg-[#0B1843] hover:bg-[#540518] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-sm disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5 text-[#DFB478]" />
                    <span>{isSubmitting ? 'Sending...' : 'Send Message'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </>
  );
};

export const CampusLocationSection: React.FC = () => {
  return (
    <section id="contact" className="py-20 lg:py-24 bg-[#FAF9F6] border-b border-[#D4DCF0]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
        <CampusLocationContent />
      </div>
    </section>
  );
};
