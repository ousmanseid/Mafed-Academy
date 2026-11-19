'use client';

import React from 'react';
import { HeroSection } from '../../components/landing/hero-section';
import { WelcomeSection } from '../../components/landing/welcome-section';
import { AcademicsSection } from '../../components/landing/academics-section';
import { FacilitiesSection } from '../../components/landing/facilities-section';
import { SchoolStatsSection } from '../../components/landing/school-stats-section';
import { StudentCommunitySection } from '../../components/landing/student-community-section';
import { StudentLifeSection } from '../../components/landing/student-life-section';
import { AlumniSpotlightSection } from '../../components/landing/alumni-spotlight-section';
import { AdmissionsBanner } from '../../components/landing/admissions-banner';
import { AnnouncementsFeed } from '../../components/landing/announcements-feed';
import { CampusLocationSection } from '../../components/landing/campus-location-section';
import { KelemeFloatingBot } from '../../components/landing/keleme-floating-bot';

export default function PublicLandingPage() {
  return (
    <div className="space-y-0 bg-[#FDFBF7] relative min-h-screen">
      {/* 1. Hero Section matching Stitch Reference (Empowering Education, Building Futures + 5-Feature Bar) */}
      <HeroSection />

      {/* 2. Welcome to Mafed School Management System Section (Exact Multi-Story Campus Facility) */}
      <div id="about">
        <WelcomeSection />
      </div>

      {/* 3. Academics Section (Explore. Learn. Excel. + 2x2 Feature Grid + Holistic Growth) */}
      <div id="academics">
        <AcademicsSection />
      </div>

      {/* 4. Facilities Section (World-Class Infrastructure + 4 Exact Photo Cards) */}
      <div id="facilities">
        <FacilitiesSection />
      </div>

      {/* 5. Mafed School at a Glance (Restored Section: Total students, male, female, campuses) */}
      <SchoolStatsSection />

      {/* 6. Our Student Community (Restored Section: Natural Science & Social Science Stream Breakdown) */}
      <StudentCommunitySection />

      {/* 7. Student Life / Gallery Section (Learning Beyond Classrooms + 6 Photo Cards) */}
      <div id="gallery">
        <StudentLifeSection />
      </div>

      {/* 8. Alumni Community Spotlight (Once a Mafed Student, Always Part of Our Community) */}
      <AlumniSpotlightSection />

      {/* 9. Admissions Banner Ribbon (Dynamic Admissions Open / Closed Control) */}
      <div id="admissions-callout">
        <AdmissionsBanner />
      </div>

      {/* 10. Institutional Announcements Noticeboard (Latest News & Announcements) */}
      <div id="announcements">
        <AnnouncementsFeed />
      </div>

      {/* 11. Campus Location & Interactive Map Section (Restored Section: Map, Address, Directions) */}
      <div id="contact">
        <CampusLocationSection />
      </div>

      {/* 12. Keleme AI Grounded Floating Chatbot (Floating at bottom-right corner across scroll) */}
      <KelemeFloatingBot />
    </div>
  );
}
