'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  GraduationCap,
  Users,
  Award,
  Globe,
  Calendar,
  MapPin,
  Clock,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Briefcase,
  Mail,
  Phone,
  Send,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';

interface Story {
  id: string;
  fullName: string;
  graduationYear: number;
  formerGradeOrClass: string;
  currentProfession?: string;
  currentLocation?: string;
  story?: string;
}

interface AlumniEvent {
  id: string;
  title: string;
  date: string;
  time: string;
  location: string;
  category: string;
  description: string;
}

export default function AlumniPage() {
  const [stories, setStories] = useState<Story[]>([]);
  const [events, setEvents] = useState<AlumniEvent[]>([]);
  const [stats, setStats] = useState({
    totalGraduatingCohorts: 10,
    estimatedNetworkSize: '500+',
    verifiedRegistrations: 3,
  });

  // Form State
  const [formData, setFormData] = useState({
    fullName: '',
    graduationYear: '2020',
    formerGradeOrClass: 'Class of 2020 (Natural Science)',
    currentProfession: '',
    email: '',
    phone: '',
    currentLocation: '',
    story: '',
    consent: false,
  });

  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<{
    referenceId: string;
    message: string;
  } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    async function loadAlumniData() {
      try {
        const res = await fetch('/api/alumni');
        if (res.ok) {
          const data = await res.json();
          if (data.stories) setStories(data.stories);
          if (data.events) setEvents(data.events);
          if (data.statistics) {
            setStats({
              totalGraduatingCohorts: data.statistics.totalGraduatingCohorts || 10,
              estimatedNetworkSize: data.statistics.estimatedNetworkSize || '500+',
              verifiedRegistrations: data.statistics.verifiedRegistrations || 3,
            });
          }
        }
      } catch {
        // Fallback default
      }
    }
    loadAlumniData();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!formData.fullName.trim()) {
      setSubmitError('Please enter your full name.');
      return;
    }
    if (!formData.email.trim() || !formData.email.includes('@')) {
      setSubmitError('Please enter a valid email address.');
      return;
    }
    if (!formData.phone.trim()) {
      setSubmitError('Please enter your telephone number.');
      return;
    }
    if (!formData.consent) {
      setSubmitError('Please confirm your consent for official alumni communications.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/alumni', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...formData,
          graduationYear: Number(formData.graduationYear),
        }),
      });

      const result = await res.json();
      if (res.ok && result.success) {
        setSubmitSuccess({
          referenceId: result.registrationId || `ALM-${Date.now()}`,
          message: result.message,
        });
        setFormData({
          fullName: '',
          graduationYear: '2020',
          formerGradeOrClass: '',
          currentProfession: '',
          email: '',
          phone: '',
          currentLocation: '',
          story: '',
          consent: false,
        });
      } else {
        setSubmitError(result.error || 'Failed to submit registration. Please try again.');
      }
    } catch {
      setSubmitError('Network connection issue. Please try again later.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-[#F9FBFA] min-h-screen text-slate-800">
      {/* =========================================================================
          A. ALUMNI HERO SECTION
          ========================================================================= */}
      <section className="relative bg-[#08291F] text-white py-20 lg:py-28 overflow-hidden">
        {/* Subtle Background Pattern & Glow */}
        <div
          className="absolute inset-0 bg-cover bg-center opacity-25 mix-blend-overlay"
          style={{ backgroundImage: "url('/images/hero-full.jpg')" }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#061E17] via-[#08291F]/95 to-[#08291F]/80" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Left Content */}
            <div className="lg:col-span-7 space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/10 text-[#E5A83B] text-xs font-bold uppercase tracking-[0.2em] border border-white/10">
                <GraduationCap className="w-4 h-4 text-[#E5A83B]" />
                <span>Mafed Alumni Association</span>
              </div>

              <h1 className="text-3xl sm:text-5xl lg:text-[52px] font-serif font-black tracking-tight leading-[1.15] text-white">
                Once a Mafed Student, <br />
                <span className="italic font-normal text-[#E5A83B] font-serif">
                  Always Part of Our Community.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-emerald-100/90 font-normal leading-relaxed max-w-2xl">
                Connecting generations of graduates, ethical leaders, and changemakers across
                Ethiopia and the globe who began their academic journey in the halls of Mafed Academy.
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-4">
                <a
                  href="#register"
                  className="inline-flex items-center gap-2 bg-[#E5A83B] hover:bg-[#d99b26] text-[#0C3B2E] font-extrabold text-xs uppercase tracking-wider px-7 py-4 rounded-full transition-all shadow-lg hover:scale-[1.02]"
                >
                  <span>Join Our Alumni Community</span>
                  <ArrowRight className="w-4 h-4 text-[#0C3B2E]" />
                </a>

                <a
                  href="#stories"
                  className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold text-xs uppercase tracking-wider px-6 py-4 rounded-full backdrop-blur-sm transition-all"
                >
                  <span>Explore Alumni Stories</span>
                </a>
              </div>
            </div>

            {/* Right Feature Card */}
            <div className="lg:col-span-5">
              <div className="relative rounded-3xl overflow-hidden shadow-2xl border border-white/15 bg-white/5 backdrop-blur-md p-2">
                <div className="relative h-64 sm:h-80 rounded-2xl overflow-hidden bg-slate-800">
                  <img
                    src="/images/gallery-6.jpg"
                    alt="Mafed Secondary Alumni Cohort"
                    className="w-full h-full object-cover object-center"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
                  <div className="absolute bottom-4 left-4 right-4 text-white">
                    <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#E5A83B] block">
                      GRADUATE FELLOWSHIP
                    </span>
                    <h3 className="text-lg font-serif font-bold text-white leading-snug">
                      Secondary Cohorts Building Tomorrow
                    </h3>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          B. ALUMNI COMMUNITY STATISTICS
          ========================================================================= */}
      <section className="py-14 bg-white border-b border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="p-6 rounded-2xl bg-[#F9FBFA] border border-slate-100 flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 text-[#0B3A2C] flex items-center justify-center shrink-0">
                <GraduationCap className="w-6 h-6 stroke-[2]" />
              </div>
              <div>
                <span className="text-2xl sm:text-3xl font-serif font-black text-[#0B3A2C] block">
                  {stats.totalGraduatingCohorts}+
                </span>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Graduating Cohorts
                </span>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-[#F9FBFA] border border-slate-100 flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 text-[#0B3A2C] flex items-center justify-center shrink-0">
                <Users className="w-6 h-6 stroke-[2]" />
              </div>
              <div>
                <span className="text-2xl sm:text-3xl font-serif font-black text-[#0B3A2C] block">
                  {stats.estimatedNetworkSize}
                </span>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Alumni Network
                </span>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-[#F9FBFA] border border-slate-100 flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 text-[#0B3A2C] flex items-center justify-center shrink-0">
                <Award className="w-6 h-6 stroke-[2]" />
              </div>
              <div>
                <span className="text-2xl sm:text-3xl font-serif font-black text-[#0B3A2C] block">
                  100%
                </span>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Ethical Leadership
                </span>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-[#F9FBFA] border border-slate-100 flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 text-[#0B3A2C] flex items-center justify-center shrink-0">
                <Globe className="w-6 h-6 stroke-[2]" />
              </div>
              <div>
                <span className="text-2xl sm:text-3xl font-serif font-black text-[#0B3A2C] block">
                  Global
                </span>
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  University Pathways
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================================
          C. ALUMNI STORIES & ACHIEVEMENTS
          ========================================================================= */}
      <section id="stories" className="py-20 lg:py-24 bg-[#F9FBFA]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-12">
            <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D48B38]">
              ALUMNI SPOTLIGHT
            </span>
            <h2 className="mt-2 text-3xl sm:text-4xl font-serif font-black text-[#0B3A2C] tracking-tight">
              Stories of Impact &amp; Purpose
            </h2>
            <p className="mt-2 text-sm text-slate-500 max-w-2xl leading-relaxed">
              Approved profiles from former Mafed students demonstrating academic rigor, professional
              distinction, and ethical leadership in Ethiopia and beyond.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {stories.map((story) => (
              <div
                key={story.id}
                className="bg-white rounded-3xl p-7 sm:p-8 shadow-sm border border-slate-100 hover:shadow-md transition-all flex flex-col justify-between space-y-6"
              >
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-[#0B3A2C] text-[#E5A83B] flex items-center justify-center font-serif font-bold text-lg shrink-0 shadow-sm">
                      {story.fullName
                        .split(' ')
                        .map((n) => n[0])
                        .join('')
                        .slice(0, 2)}
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900 text-lg leading-tight">
                        {story.fullName}
                      </h3>
                      <span className="text-xs font-semibold text-[#D48B38] block mt-0.5">
                        Class of {story.graduationYear}
                      </span>
                    </div>
                  </div>

                  {story.currentProfession && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 text-[#0A5C36] text-xs font-medium">
                      <Briefcase className="w-3.5 h-3.5" />
                      <span>{story.currentProfession}</span>
                    </div>
                  )}

                  <p className="text-sm text-slate-600 leading-relaxed italic font-normal">
                    &ldquo;{story.story}&rdquo;
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5" />
                    {story.currentLocation || 'Addis Ababa'}
                  </span>
                  <span className="flex items-center gap-1 text-emerald-700 font-medium">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Verified Alumni
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================================
          D. ALUMNI REGISTRATION FORM
          ========================================================================= */}
      <section id="register" className="py-20 lg:py-24 bg-white border-t border-slate-100">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D48B38]">
              STAY CONNECTED
            </span>
            <h2 className="mt-2 text-3xl sm:text-4xl font-serif font-black text-[#0B3A2C] tracking-tight">
              Register in the Alumni Network
            </h2>
            <p className="mt-2 text-sm text-slate-500 leading-relaxed">
              Reconnect with classmates, receive event invitations, and inspire current Mafed
              students. Submitted profiles are reviewed by the school administration before publication.
            </p>
          </div>

          <div className="bg-[#F9FBFA] rounded-3xl p-8 sm:p-10 border border-slate-200/80 shadow-sm">
            {submitSuccess ? (
              <div className="p-8 text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-serif font-bold text-slate-900">
                  Registration Received Successfully!
                </h3>
                <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                  {submitSuccess.message}
                </p>
                <div className="p-3 bg-white rounded-xl border border-slate-200 text-xs font-mono text-slate-500 max-w-xs mx-auto">
                  Registration Ref: {submitSuccess.referenceId}
                </div>
                <button
                  type="button"
                  onClick={() => setSubmitSuccess(null)}
                  className="mt-4 px-6 py-2.5 rounded-full bg-[#0B3A2C] text-white text-xs font-bold uppercase tracking-wider hover:bg-[#08291F] transition-colors"
                >
                  Register Another Alumnus
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                {submitError && (
                  <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center gap-3">
                    <AlertCircle className="w-5 h-5 shrink-0 text-rose-600" />
                    <span>{submitError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  {/* Full Name */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Almaz Tesfaye"
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3A2C] transition-all"
                    />
                  </div>

                  {/* Graduation Year */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                      Graduation Year *
                    </label>
                    <select
                      value={formData.graduationYear}
                      onChange={(e) => setFormData({ ...formData, graduationYear: e.target.value })}
                      className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3A2C] transition-all"
                    >
                      {Array.from({ length: 15 }, (_, i) => 2026 - i).map((yr) => (
                        <option key={yr} value={yr}>
                          Class of {yr}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Former Grade or Class */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                      Former Grade / Stream
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., Natural Science Stream / Grade 12A"
                      value={formData.formerGradeOrClass}
                      onChange={(e) => setFormData({ ...formData, formerGradeOrClass: e.target.value })}
                      className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3A2C] transition-all"
                    />
                  </div>

                  {/* Current Profession */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                      Current Profession / Higher Education
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., Architect / University Scholar"
                      value={formData.currentProfession}
                      onChange={(e) => setFormData({ ...formData, currentProfession: e.target.value })}
                      className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3A2C] transition-all"
                    />
                  </div>

                  {/* Email */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="your.email@example.com"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3A2C] transition-all"
                    />
                  </div>

                  {/* Phone */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                      Phone Number *
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="+251 9..."
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3A2C] transition-all"
                    />
                  </div>
                </div>

                {/* Current Location */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                    Current Location / City (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Addis Ababa, Ethiopia"
                    value={formData.currentLocation}
                    onChange={(e) => setFormData({ ...formData, currentLocation: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3A2C] transition-all"
                  />
                </div>

                {/* Personal Story */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700">
                    Your Memory / Advice for Current Students (Optional)
                  </label>
                  <textarea
                    rows={3}
                    placeholder="Share a short reflection from your years at Mafed Academy..."
                    value={formData.story}
                    onChange={(e) => setFormData({ ...formData, story: e.target.value })}
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#0B3A2C] transition-all"
                  />
                </div>

                {/* Privacy Consent */}
                <div className="pt-2">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.consent}
                      onChange={(e) => setFormData({ ...formData, consent: e.target.checked })}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-[#0B3A2C] focus:ring-[#0B3A2C]"
                    />
                    <span className="text-xs text-slate-500 leading-relaxed">
                      I consent to Mafed School storing my contact details for official alumni
                      communications. I understand that public directory visibility requires administrator review.
                    </span>
                  </label>
                </div>

                {/* Submit Button */}
                <div className="pt-3">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full sm:w-auto px-8 py-4 rounded-xl bg-[#0B3A2C] hover:bg-[#07241B] text-white font-bold text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-all shadow-md disabled:opacity-50"
                  >
                    {submitting ? (
                      <span>Submitting...</span>
                    ) : (
                      <>
                        <Send className="w-4 h-4 text-[#E5A83B]" />
                        <span>Submit Alumni Registration</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* =========================================================================
          E. ALUMNI EVENTS & NEWS
          ========================================================================= */}
      <section className="py-20 lg:py-24 bg-[#F9FBFA] border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-12">
            <span className="text-xs font-bold uppercase tracking-[0.25em] text-[#D48B38]">
              GATHERINGS &amp; REUNIONS
            </span>
            <h2 className="mt-2 text-3xl sm:text-4xl font-serif font-black text-[#0B3A2C] tracking-tight">
              Upcoming Alumni Events
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {events.map((ev) => (
              <div
                key={ev.id}
                className="bg-white rounded-3xl p-7 sm:p-8 shadow-sm border border-slate-100 flex flex-col justify-between space-y-4 hover:shadow-md transition-shadow"
              >
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-[#0A5C36] text-[11px] font-bold uppercase tracking-wider">
                    <Sparkles className="w-3.5 h-3.5 text-[#D48B38]" />
                    <span>{ev.category}</span>
                  </div>

                  <h3 className="text-lg font-bold text-slate-900 leading-snug">
                    {ev.title}
                  </h3>

                  <p className="text-xs text-slate-500 leading-relaxed font-normal">
                    {ev.description}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-100 space-y-2 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5 text-[#0B3A2C]" />
                    <span>{ev.date}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="w-3.5 h-3.5 text-[#0B3A2C]" />
                    <span>{ev.time}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin className="w-3.5 h-3.5 text-[#0B3A2C]" />
                    <span>{ev.location}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* =========================================================================
          F. CONTACT & ALUMNI RELATIONS
          ========================================================================= */}
      <section className="py-16 bg-white border-t border-slate-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-[#08291F] rounded-3xl p-8 sm:p-12 text-white flex flex-col lg:flex-row items-center justify-between gap-8 shadow-xl">
            <div className="space-y-2 max-w-xl text-center lg:text-left">
              <span className="text-xs font-bold uppercase tracking-[0.22em] text-[#E5A83B]">
                ALUMNI RELATIONS OFFICE
              </span>
              <h3 className="text-2xl sm:text-3xl font-serif font-bold text-white">
                Have questions or want to organize a reunion?
              </h3>
              <p className="text-sm text-emerald-100/90 leading-relaxed">
                Reach out directly to the Mafed Alumni Liaison Coordinator at our Bole Sub-City campus.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-4 shrink-0">
              <a
                href="mailto:info@mafedschool.edu.et"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-white text-[#0B3A2C] font-bold text-xs uppercase tracking-wider hover:bg-emerald-50 transition-colors shadow-sm"
              >
                <Mail className="w-4 h-4" />
                <span>info@mafedschool.edu.et</span>
              </a>

              <a
                href="tel:+251912344908"
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-white/10 text-white border border-white/20 font-bold text-xs uppercase tracking-wider hover:bg-white/20 transition-colors"
              >
                <Phone className="w-4 h-4 text-[#E5A83B]" />
                <span>+251 912 344 908</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
