'use client';

import React from 'react';
import {
  MapPin,
  Navigation,
  Clock,
  Phone,
  Mail,
  ShieldCheck,
  Building,
  Bus,
  ExternalLink,
} from 'lucide-react';
import { Button } from '../ui/button';

export const CampusLocationSection: React.FC = () => {
  const verifiedAddress = 'Gerji Mebrathail, Bole Sub-City, Addis Ababa, Ethiopia';
  const coordinates = { lat: 8.9982, lng: 38.8015 };
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${coordinates.lat},${coordinates.lng}`;

  return (
    <section id="contact" className="py-20 bg-[#FDFBF7] border-b border-emerald-950/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto space-y-3">
          <span className="text-xs font-black uppercase tracking-[0.25em] text-[#D99B26]">
            CAMPUS LOCATION &amp; ACCESS
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-black text-[#0C3B2E] tracking-tight">
            School Location &amp; Campus Map
          </h2>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed font-sans">
            Our multi-story educational campus is situated in the accessible Gerji district of Bole Sub-City, 
            complete with secure visitor entry, administrative offices, and designated student transport zones.
          </p>
        </div>

        {/* Grid: Map on Left/Top + Campus Details on Right/Bottom */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          {/* Interactive Map Embed (7 Cols) */}
          <div className="lg:col-span-7 bg-white rounded-2xl overflow-hidden border-2 border-emerald-900/10 shadow-md flex flex-col">
            <div className="bg-[#0C3B2E] px-5 py-3 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#D99B26]" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  Interactive Campus Geographic View
                </span>
              </div>
              <span className="text-[11px] font-mono text-emerald-200">
                8.9982° N, 38.8015° E
              </span>
            </div>

            {/* Map Frame */}
            <div className="relative w-full h-[360px] sm:h-[420px] bg-slate-100">
              <iframe
                title="MAFED Academy Campus Location Map"
                src={`https://www.openstreetmap.org/export/embed.html?bbox=38.7900%2C8.9880%2C38.8130%2C9.0084&amp;layer=mapnik&amp;marker=${coordinates.lat}%2C${coordinates.lng}`}
                className="w-full h-full border-0"
                loading="lazy"
              />
              <div className="absolute bottom-3 right-3 bg-white/95 backdrop-blur-sm px-3 py-1.5 rounded-lg border border-slate-200 shadow text-[11px] font-semibold text-slate-700 flex items-center gap-1.5 pointer-events-none">
                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-ping" />
                <span>MAFED Academy Main Campus</span>
              </div>
            </div>

            {/* Directions Bar under map */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-700 font-medium">
                <MapPin className="w-4 h-4 text-[#0C3B2E] shrink-0" />
                <span>{verifiedAddress}</span>
              </div>
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 bg-[#D99B26] hover:bg-[#c6891e] text-[#0C3B2E] font-bold text-xs uppercase tracking-wider px-4 py-2 rounded-md transition-colors shadow-sm"
              >
                <Navigation className="w-3.5 h-3.5 text-[#0C3B2E]" />
                <span>Get Directions</span>
                <ExternalLink className="w-3 h-3 text-[#0C3B2E]" />
              </a>
            </div>
          </div>

          {/* Campus Details & Visitor Info (5 Cols) */}
          <div className="lg:col-span-5 flex flex-col justify-between space-y-4">
            {/* Campus Info Card */}
            <div className="bg-white rounded-2xl p-6 border border-emerald-900/10 shadow-sm space-y-5">
              <div className="border-b border-slate-100 pb-4">
                <span className="text-[10px] font-black uppercase tracking-widest text-[#D99B26]">
                  PRIMARY HEADQUARTERS
                </span>
                <h3 className="font-serif text-2xl font-black text-[#0C3B2E] mt-0.5">
                  Main Gerji Campus
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Bole Sub-City, Woreda 03, Addis Ababa
                </p>
              </div>

              {/* Detail Items */}
              <div className="space-y-3.5 text-xs">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#0C3B2E] flex items-center justify-center shrink-0">
                    <Clock className="w-4 h-4 text-[#0C3B2E]" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 block">Operating Hours</span>
                    <span className="text-slate-600 block">Monday – Friday: 8:00 AM – 4:00 PM</span>
                    <span className="text-slate-600 block">Saturday: 8:30 AM – 12:30 PM (Admissions Only)</span>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#0C3B2E] flex items-center justify-center shrink-0">
                    <Phone className="w-4 h-4 text-[#0C3B2E]" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 block">Admissions &amp; Registrar Desk</span>
                    <a href="tel:+251111234567" className="text-[#0C3B2E] hover:underline font-semibold block">
                      +251 11 123 4567 / +251 91 165 8920
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#0C3B2E] flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4 text-[#0C3B2E]" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 block">Official Inquiries</span>
                    <a href="mailto:info@mafedschool.com" className="text-[#0C3B2E] hover:underline block">
                      info@mafedschool.com
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-[#D99B26] flex items-center justify-center shrink-0">
                    <Bus className="w-4 h-4 text-[#D99B26]" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 block">Transit Access &amp; Parking</span>
                    <span className="text-slate-600 block">
                      Direct access via Gerji Mebrathail Main Boulevard with dedicated school bus loading bays and guarded visitor parking.
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Campus Security & Access Protocol Card */}
            <div className="bg-[#0C3B2E] rounded-2xl p-5 text-white shadow-sm flex items-start gap-3.5 border border-emerald-800">
              <ShieldCheck className="w-5 h-5 text-[#D99B26] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="text-xs font-bold text-white block uppercase tracking-wider">
                  Visitor Entry Protocol
                </span>
                <p className="text-[11px] text-emerald-100/90 leading-relaxed">
                  All visitors, prospective parents, and vendors must check in at Main Gate Reception with valid Ethiopian National ID (FIDA) or Passport before accessing academic facilities.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
