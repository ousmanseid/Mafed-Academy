import React from 'react';
import Link from 'next/link';
import { GraduationCap, MapPin, Mail, Phone, Clock, Award, ShieldCheck } from 'lucide-react';

export const PublicFooter: React.FC = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-stitch-primary text-white border-t-4 border-stitch-gold">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 lg:py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 lg:gap-12">
          {/* Institutional Info & Crest */}
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-stitch-gold flex items-center justify-center text-stitch-primary shadow-md">
                <GraduationCap className="w-6 h-6" />
              </div>
              <span className="text-xl font-bold tracking-tight text-white font-heading">
                MAFED ACADEMY
              </span>
            </div>
            <p className="text-sm text-stitch-primary-100 leading-relaxed">
              Institutional School Management Information System (SMIS) providing rigorous academic
              standards, transparent governance, and holistic student development.
            </p>
            <div className="flex items-center gap-2 text-xs text-stitch-gold bg-stitch-primary-900/60 p-2.5 rounded-lg border border-stitch-primary-700">
              <Award className="w-4 h-4 shrink-0 text-stitch-gold" />
              <span>Accredited by Addis Ababa Education Bureau (AAEB) & Ministry of Education</span>
            </div>
          </div>

          {/* Academic Portals & Quick Links */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-stitch-gold mb-4 font-heading">
              Quick Navigation
            </h4>
            <ul className="space-y-2.5 text-sm text-stitch-primary-100">
              <li>
                <Link href="/" className="hover:text-stitch-gold transition-colors">
                  Home
                </Link>
              </li>
              <li>
                <Link href="/#programs" className="hover:text-stitch-gold transition-colors">
                  Academic Streams & Grades
                </Link>
              </li>
              <li>
                <Link href="/admissions/apply" className="hover:text-stitch-gold transition-colors">
                  New Student Admission
                </Link>
              </li>
              <li>
                <Link href="/admissions/status" className="hover:text-stitch-gold transition-colors">
                  Track Application Status
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-stitch-gold transition-colors">
                  Staff & Guardian Portal Login
                </Link>
              </li>
            </ul>
          </div>

          {/* Verification & Compliance */}
          <div>
            <h4 className="text-sm font-semibold uppercase tracking-wider text-stitch-gold mb-4 font-heading">
              Verification Services
            </h4>
            <ul className="space-y-2.5 text-sm text-stitch-primary-100">
              <li>
                <Link href="/verify/id-card/sample" className="hover:text-stitch-gold transition-colors">
                  Verify Student ID Card (QR)
                </Link>
              </li>
              <li>
                <Link href="/verify/receipt/sample" className="hover:text-stitch-gold transition-colors">
                  Verify Official ETB Receipt
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-stitch-gold transition-colors">
                  Data Protection & Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/code-of-conduct" className="hover:text-stitch-gold transition-colors">
                  Institutional Code of Conduct
                </Link>
              </li>
            </ul>
            <div className="mt-4 flex items-center gap-2 text-xs text-stitch-primary-200">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Multi-Factor Dual-Control Security</span>
            </div>
          </div>

          {/* Contact & Campus Location */}
          <div className="space-y-3">
            <h4 className="text-sm font-semibold uppercase tracking-wider text-stitch-gold mb-4 font-heading">
              Campus & Office
            </h4>
            <div className="flex items-start gap-2.5 text-sm text-stitch-primary-100">
              <MapPin className="w-4 h-4 shrink-0 text-stitch-gold mt-1" />
              <span>Bole Sub-City, Woreda 03, Addis Ababa, Ethiopia</span>
            </div>
            <div className="flex items-center gap-2.5 text-sm text-stitch-primary-100">
              <Mail className="w-4 h-4 shrink-0 text-stitch-gold" />
              <span>registrar@mafed.edu.et</span>
            </div>
            <div className="flex items-center gap-2.5 text-sm text-stitch-primary-100">
              <Phone className="w-4 h-4 shrink-0 text-stitch-gold" />
              <span>+251 (0) 11 654 3210</span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-stitch-primary-200 pt-1">
              <Clock className="w-3.5 h-3.5 shrink-0 text-stitch-gold" />
              <span>Mon - Fri: 8:00 AM - 5:00 PM | Sat: 8:30 AM - 12:30 PM</span>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-12 pt-8 border-t border-stitch-primary-700/60 flex flex-col sm:flex-row items-center justify-between text-xs text-stitch-primary-200 gap-4">
          <p>© {currentYear} MAFED Academy. All Rights Reserved. Official Institutional SMIS.</p>
          <div className="flex items-center space-x-6">
            <span>Powered by Next.js & NestJS Enterprise</span>
            <span className="text-stitch-gold">•</span>
            <span>Ethiopian Birr (ETB) Verified</span>
          </div>
        </div>
      </div>
    </footer>
  );
};
