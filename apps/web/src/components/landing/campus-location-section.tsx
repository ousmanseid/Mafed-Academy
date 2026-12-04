'use client';

import React, { useState } from 'react';
import {
  MapPin,
  Navigation,
  Clock,
  Mail,
  ShieldCheck,
  Building,
  Bus,
  ExternalLink,
  Send,
  CheckCircle2,
  Sparkles,
  Info,
  Compass,
  ArrowRight,
} from 'lucide-react';
import { Button } from '../ui/button';

export const CampusLocationContent: React.FC = () => {
  // Verified Plus Code: XQ2R+79X, Addis Ababa, Ethiopia
  const plusCode = 'XQ2R+79X, Addis Ababa, Ethiopia';
  const primaryCoordinates = { lat: 8.950631, lng: 38.790880 };
  const verifiedAddress = 'Bole Bulbula, Bole Sub-City, Addis Ababa, Ethiopia';
  const googleMapsDirectionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${primaryCoordinates.lat},${primaryCoordinates.lng}`;
  const googleMapsViewUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(plusCode)}`;

  // Interactive Marker Details Card State
  const [showMarkerDetails, setShowMarkerDetails] = useState(true);
  const [activeCampus, setActiveCampus] = useState<'bulbula' | 'saris'>('bulbula');

  // Interactive Contact Form State
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.email || !formData.message) return;
    setIsSubmitting(true);
    setSubmitError(null);
    setSubmitFeedback(null);
    try {
      const res = await fetch('/api/v1/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setSubmitError(
          data?.message || data?.error?.message || 'Unable to submit inquiry. Please try again.',
        );
        return;
      }
      setIsSubmitted(true);
      setSubmitFeedback(
        data.message ||
          'Your inquiry has been submitted to mafedacademyteam@gmail.com and a confirmation has been sent to your email.',
      );
      setFormData({ name: '', email: '', subject: '', message: '' });
    } catch {
      setSubmitError('Network error while sending inquiry. Please try again or email mafedacademyteam@gmail.com.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-900/5 border border-emerald-900/10 text-[#0B3A2C]">
            <Compass className="w-3.5 h-3.5 text-[#D48B38]" />
            <span className="text-[11px] font-black uppercase tracking-[0.25em] text-[#D48B38]">
              LOCATION &amp; CONTACT
            </span>
          </div>
          <h2 className="font-serif text-3xl sm:text-4xl lg:text-[42px] font-black text-[#0B3A2C] tracking-tight leading-tight">
            Find Our Campuses &amp; Get in Touch
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed font-sans max-w-2xl mx-auto">
            Conveniently situated in <strong className="text-slate-800 font-semibold">Bole Bulbula</strong> and{' '}
            <strong className="text-slate-800 font-semibold">Saris Adey Ababa</strong> with safe transit access,
            modern academic complexes, and a dedicated online admissions office.
          </p>
        </div>

        {/* Campus Switcher Tabs */}
        <div className="flex justify-center">
          <div className="inline-flex p-1.5 rounded-2xl bg-slate-200/70 border border-slate-300/60 shadow-inner max-w-md w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveCampus('bulbula')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                activeCampus === 'bulbula'
                  ? 'bg-[#0B3A2C] text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <Building className="w-3.5 h-3.5 text-[#E5A83B]" />
              <span>Bole Bulbula Campus (HQ)</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveCampus('saris')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                activeCampus === 'saris'
                  ? 'bg-[#0B3A2C] text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <Building className="w-3.5 h-3.5 text-[#E5A83B]" />
              <span>Saris Adey Ababa Campus</span>
            </button>
          </div>
        </div>

        {/* Top Split: Interactive Map with Clickable Location Marker (7 cols) + Campus Details (5 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Interactive Map Card (7 Cols) */}
          <div className="lg:col-span-7 bg-white rounded-3xl overflow-hidden border border-emerald-900/15 shadow-md flex flex-col justify-between">
            {/* Map Top Bar */}
            <div className="bg-[#0B3A2C] px-5 sm:px-6 py-3.5 text-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#E5A83B] animate-pulse" />
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-100">
                  {activeCampus === 'bulbula'
                    ? 'Bole Bulbula Campus • Geographic Pin'
                    : 'Saris Adey Ababa Campus • Geographic Pin'}
                </span>
              </div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/30 border border-white/10 text-[11px] font-mono text-[#E5A83B]">
                <MapPin className="w-3 h-3" />
                <span>Plus Code: XQ2R+79X</span>
              </div>
            </div>

            {/* Map Frame with Interactive Pin & Clickable Popup */}
            <div className="relative w-full h-[380px] sm:h-[430px] bg-slate-100 overflow-hidden">
              <iframe
                title="MAFED Academy Campus Location Map"
                src={`https://www.openstreetmap.org/export/embed.html?bbox=38.7820%2C8.9430%2C38.7995%2C8.9580&amp;layer=mapnik&amp;marker=${primaryCoordinates.lat}%2C${primaryCoordinates.lng}`}
                className="w-full h-full border-0"
                loading="lazy"
              />

              {/* Clickable Custom School Location Marker Pin Overlay */}
              <button
                type="button"
                onClick={() => setShowMarkerDetails(!showMarkerDetails)}
                aria-label="Toggle school location details"
                className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-full group cursor-pointer focus:outline-none z-20"
              >
                <div className="relative flex flex-col items-center">
                  <div className="px-3 py-1 rounded-lg bg-[#0B3A2C] text-[#E5A83B] text-[11px] font-bold shadow-lg border border-white/20 whitespace-nowrap mb-1 flex items-center gap-1.5 group-hover:scale-105 transition-transform">
                    <Sparkles className="w-3 h-3" />
                    <span>MAFED Academy</span>
                  </div>
                  <div className="w-9 h-9 rounded-full bg-[#0B3A2C] border-2 border-white shadow-xl flex items-center justify-center text-[#E5A83B] group-hover:bg-[#07241C] transition-colors">
                    <MapPin className="w-5 h-5 fill-current" />
                  </div>
                  <div className="w-2.5 h-2.5 bg-[#0B3A2C] rotate-45 -mt-1.5 border-r border-b border-white" />
                </div>
              </button>

              {/* Interactive Popup Overlay when Marker is Clicked */}
              {showMarkerDetails && (
                <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:max-w-sm bg-white/95 backdrop-blur-md rounded-2xl p-4 sm:p-5 border border-emerald-900/15 shadow-xl z-30 animate-in fade-in slide-in-from-bottom-2 duration-200">
                  <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-[#D48B38]">
                        VERIFIED SCHOOL LOCATION
                      </span>
                      <h4 className="font-serif font-black text-slate-900 text-base leading-tight mt-0.5">
                        MAFED Academy
                      </h4>
                      <p className="text-xs text-slate-600 font-medium">
                        {activeCampus === 'bulbula' ? 'Bole Bulbula Campus (HQ)' : 'Saris Adey Ababa Campus'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowMarkerDetails(false)}
                      className="text-slate-400 hover:text-slate-600 text-sm font-bold p-1 cursor-pointer"
                      aria-label="Dismiss details card"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="py-2.5 space-y-2 text-xs text-slate-700">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-3.5 h-3.5 text-[#0B3A2C] shrink-0 mt-0.5" />
                      <span>{verifiedAddress}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Compass className="w-3.5 h-3.5 text-[#D48B38] shrink-0" />
                      <span className="font-mono text-[11px] text-slate-800">Plus Code: XQ2R+79X</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-[#0B3A2C] shrink-0" />
                      <a href="mailto:mafedacademyteam@gmail.com" className="text-[#0B3A2C] font-semibold hover:underline">
                        mafedacademyteam@gmail.com
                      </a>
                    </div>
                  </div>

                  <div className="pt-2 flex items-center gap-2">
                    <a
                      href={googleMapsDirectionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-[#0B3A2C] hover:bg-[#07241C] text-white text-[11px] font-bold uppercase tracking-wider transition-colors shadow-xs"
                    >
                      <Navigation className="w-3 h-3 text-[#E5A83B]" />
                      <span>Get Directions</span>
                    </a>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Action / Directions Bar under Map */}
            <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200/80 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-slate-700 font-medium">
                <MapPin className="w-4 h-4 text-[#0B3A2C] shrink-0" />
                <span>
                  {activeCampus === 'bulbula'
                    ? 'Bole Bulbula, Bole Sub-City, Addis Ababa, Ethiopia'
                    : 'Saris Adey Ababa, Addis Ababa, Ethiopia'}
                </span>
              </div>
              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <a
                  href={googleMapsViewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 bg-white border border-slate-300 hover:border-slate-400 text-slate-700 font-bold text-xs uppercase tracking-wider px-3.5 py-2 rounded-xl transition-colors"
                >
                  <span>Open in Maps</span>
                  <ExternalLink className="w-3 h-3 text-slate-500" />
                </a>
                <a
                  href={googleMapsDirectionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 bg-[#D48B38] hover:bg-[#b8742b] text-white font-bold text-xs uppercase tracking-wider px-4 py-2 rounded-xl transition-all shadow-sm"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Get Directions</span>
                </a>
              </div>
            </div>
          </div>

          {/* Campus Location Details & Access Specifications (5 Cols) */}
          <div className="lg:col-span-5 flex flex-col justify-between space-y-6">
            {/* Campus Specification Card */}
            <div className="bg-white rounded-3xl p-6 sm:p-7 border border-emerald-900/10 shadow-sm space-y-6">
              <div className="border-b border-slate-100 pb-4">
                <span className="text-[10px] font-black uppercase tracking-widest text-[#D48B38]">
                  {activeCampus === 'bulbula' ? 'MAIN HEADQUARTERS & SECONDARY CAMPUS' : 'ADDITIONAL SECONDARY CAMPUS'}
                </span>
                <h3 className="font-serif text-2xl font-black text-[#0B3A2C] mt-1">
                  {activeCampus === 'bulbula' ? 'Bole Bulbula Campus' : 'Saris Adey Ababa Campus'}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {activeCampus === 'bulbula'
                    ? 'Bole Sub-City, Addis Ababa, Ethiopia (Plus Code: XQ2R+79X)'
                    : 'Saris Adey Ababa Commercial & Academic Zone, Addis Ababa'}
                </p>
              </div>

              {/* Detail Items */}
              <div className="space-y-4 text-xs">
                {/* Operating Hours */}
                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#0B3A2C] flex items-center justify-center shrink-0 border border-emerald-100">
                    <Clock className="w-4 h-4 text-[#0B3A2C]" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 text-[13px] block">Administrative Office Hours</span>
                    <span className="text-slate-600 block mt-0.5">Monday – Friday: 8:00 AM – 4:00 PM</span>
                    <span className="text-slate-600 block">Saturday: 8:30 AM – 12:30 PM (Admissions Only)</span>
                  </div>
                </div>

                {/* Primary Contact: Email Only */}
                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#0B3A2C] flex items-center justify-center shrink-0 border border-emerald-100">
                    <Mail className="w-4 h-4 text-[#0B3A2C]" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 text-[13px] block">Primary Contact Method</span>
                    <p className="text-slate-500 text-[11px] mt-0.5">
                      All admissions inquiries, records verification, and communications are processed via email:
                    </p>
                    <a
                      href="mailto:mafedacademyteam@gmail.com"
                      className="text-[#0B3A2C] font-bold text-sm hover:underline block mt-1"
                    >
                      mafedacademyteam@gmail.com
                    </a>
                  </div>
                </div>

                {/* Transit Access & Parking */}
                <div className="flex items-start gap-3.5">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 text-[#D48B38] flex items-center justify-center shrink-0 border border-amber-100">
                    <Bus className="w-4 h-4 text-[#D48B38]" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 text-[13px] block">Transit Routes &amp; School Bus Access</span>
                    <span className="text-slate-600 block leading-relaxed mt-0.5">
                      {activeCampus === 'bulbula'
                        ? 'Directly accessible via the Bole Bulbula main arterial corridor with dedicated school bus loading bays and monitored parking.'
                        : 'Conveniently connected to Saris Adey Ababa transit lines, supporting safe pick-up, drop-off, and school bus routes.'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Campus Security & Entry Protocol Card */}
            <div className="bg-[#0B3A2C] rounded-3xl p-6 text-white shadow-md flex items-start gap-4 border border-emerald-800/80">
              <ShieldCheck className="w-6 h-6 text-[#E5A83B] shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <span className="text-xs font-bold text-white block uppercase tracking-wider">
                  Campus Visitor &amp; Safety Protocol
                </span>
                <p className="text-xs text-emerald-100/90 leading-relaxed">
                  All prospective families, visitors, and official personnel must register at the campus gate reception
                  with valid Ethiopian National ID (FIDA) or Passport before entering academic buildings.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Redesigned Section: Dedicated Professional "Contact Us" Suite */}
        <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm p-8 sm:p-10 lg:p-12 space-y-10">
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D48B38]">
              OFFICIAL INQUIRIES
            </span>
            <h3 className="font-serif text-2xl sm:text-3xl font-black text-[#0B3A2C] tracking-tight mt-1.5">
              Contact MAFED Academy by Email
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed mt-2">
              We respond promptly to all messages regarding enrollment, fee structures, diagnostic assessments,
              academic streams, and campus visits. Write directly to our administration team.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left 5 Cols: Email Channels & Quick Action Button */}
            <div className="lg:col-span-5 space-y-6">
              {/* Primary Email Card */}
              <div className="p-6 rounded-2xl bg-[#F9FBFA] border border-emerald-900/10 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#0B3A2C] text-[#E5A83B] flex items-center justify-center">
                    <Mail className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                      General &amp; Admissions Desk
                    </span>
                    <a
                      href="mailto:mafedacademyteam@gmail.com"
                      className="text-base sm:text-lg font-bold text-[#0B3A2C] hover:underline"
                    >
                      mafedacademyteam@gmail.com
                    </a>
                  </div>
                </div>
                <p className="text-xs text-slate-500 leading-relaxed">
                  For enrollment procedures, academic stream guidance, student transfer requests, and official notices.
                </p>

                {/* Primary Professional "Send Us an Email" Button */}
                <a
                  href="mailto:mafedacademyteam@gmail.com?subject=Admissions%20Inquiry%20-%20Mafed%20Academy"
                  className="w-full inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-[#0B3A2C] hover:bg-[#07241C] text-white text-xs font-bold uppercase tracking-wider transition-all shadow-md hover:shadow-lg cursor-pointer"
                >
                  <Mail className="w-4 h-4 text-[#E5A83B]" />
                  <span>Send Us an Email</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </a>
              </div>

              {/* Secondary Admissions Inquiries Card */}
              <div className="p-5 rounded-2xl bg-amber-50/50 border border-amber-200/70 space-y-2 text-xs">
                <div className="flex items-center gap-2 text-[#0B3A2C] font-bold text-[13px]">
                  <CheckCircle2 className="w-4 h-4 text-[#D48B38]" />
                  <span>Prompt Response Guarantee</span>
                </div>
                <p className="text-slate-600 leading-relaxed">
                  Our admissions coordinators review correspondence during working hours and reply within 24 to 48 hours.
                </p>
              </div>
            </div>

            {/* Right 7 Cols: Interactive In-Page Contact Inquiry Form */}
            <div className="lg:col-span-7 bg-[#F9FBFA] rounded-2xl p-6 sm:p-8 border border-slate-200/80">
              <div className="mb-5">
                <h4 className="font-bold text-slate-900 text-base">Write a Direct Message</h4>
                <p className="text-xs text-slate-500 mt-1">
                  Fill in your details below to compose and send your inquiry directly to our administrative inbox.
                </p>
              </div>

              {isSubmitted ? (
                <div className="p-6 bg-emerald-50 border border-emerald-200 rounded-xl text-center space-y-2 animate-in fade-in duration-300">
                  <CheckCircle2 className="w-8 h-8 text-[#0B3A2C] mx-auto" />
                  <h5 className="font-bold text-[#0B3A2C] text-sm">Message Received</h5>
                  <p className="text-xs text-slate-600 max-w-sm mx-auto">
                    {submitFeedback || (
                      <>
                        Your inquiry has been routed to <strong>mafedacademyteam@gmail.com</strong>.
                      </>
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSubmitted(false);
                      setFormData({ name: '', email: '', subject: '', message: '' });
                    }}
                    className="text-xs text-[#0B3A2C] font-bold underline cursor-pointer pt-2 inline-block"
                  >
                    Send another message
                  </button>
                </div>
              ) : (
                <form onSubmit={handleFormSubmit} className="space-y-4 text-xs">
                  {submitError && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                      {submitError}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Your Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        placeholder="e.g. Abebe Bekele"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0B3A2C] focus:ring-1 focus:ring-[#0B3A2C]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Your Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        placeholder="e.g. name@example.com"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0B3A2C] focus:ring-1 focus:ring-[#0B3A2C]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Subject / Topic
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.subject}
                      onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
                      placeholder="e.g. Grade 9 Natural Science Admission Inquiry"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0B3A2C] focus:ring-1 focus:ring-[#0B3A2C]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Your Message
                    </label>
                    <textarea
                      required
                      rows={4}
                      value={formData.message}
                      onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                      placeholder="Write your questions regarding curriculum, school tours, fees, or requirements..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0B3A2C] focus:ring-1 focus:ring-[#0B3A2C] resize-none"
                    />
                  </div>

                  <div className="pt-1 flex items-center justify-between gap-4">
                    <span className="text-[11px] text-slate-400">
                      Primary Destination: <strong>mafedacademyteam@gmail.com</strong>
                    </span>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#0B3A2C] hover:bg-[#07241C] text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-sm disabled:opacity-60 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5 text-[#E5A83B]" />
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
    <section id="contact" className="py-20 lg:py-28 bg-[#FDFBF7] border-b border-emerald-950/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
        <CampusLocationContent />
      </div>
    </section>
  );
};
