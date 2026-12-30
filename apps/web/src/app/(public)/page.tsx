import React, { Suspense } from 'react';
import { HeroSection } from '../../components/landing/hero-section';
import { WelcomeSection } from '../../components/landing/welcome-section';
import { AcademicsSection } from '../../components/landing/academics-section';
import { FacilitiesSection } from '../../components/landing/facilities-section';
import { SchoolStatsSection } from '../../components/landing/school-stats-section';
import { StudentCommunitySection } from '../../components/landing/student-community-section';
import { StudentLifeSection } from '../../components/landing/student-life-section';
import { AdmissionsBanner } from '../../components/landing/admissions-banner';
import { AnnouncementsFeed } from '../../components/landing/announcements-feed';
import { CampusLocationSection } from '../../components/landing/campus-location-section';
import { KelemeFloatingBot } from '../../components/landing/keleme-floating-bot';

/** Each interactive section stands in its own <Suspense>: React then starts them one at a time instead of all at once. */
export default function PublicLandingPage() {
  return (
    <div className="space-y-0 bg-[#FAF9F6] relative min-h-screen">
      {/* 1. Hero Section matching Stitch Reference (Empowering Education, Building Futures + 5-Feature Bar) */}
      <HeroSection />

      {/* 2. Welcome to Mafed School Management System Section (Exact Multi-Story Campus Facility) */}
      <div id="about">
        <WelcomeSection />
      </div>

      {/* 3. Academics Section (Explore. Learn. Excel. + 2x2 Feature Grid + Holistic Growth) */}
      <div id="academics" className="below-fold">
        <AcademicsSection />
      </div>

      {/* 4. Facilities Section (World-Class Infrastructure + 4 Exact Photo Cards) */}
      <div id="facilities" className="below-fold">
        <FacilitiesSection />
      </div>

      {/* 5. Mafed School at a Glance (Restored Section: Total students, male, female, campuses) */}
      <div className="below-fold">
        <Suspense><SchoolStatsSection /></Suspense>
      </div>

      {/* 6. Our Student Community (Restored Section: Natural Science & Social Science Stream Breakdown) */}
      <div className="below-fold">
        <Suspense><StudentCommunitySection /></Suspense>
      </div>

      {/* 7. Student Life / Gallery Section (Learning Beyond Classrooms + 6 Photo Cards) */}
      <div id="gallery" className="below-fold">
        <Suspense><StudentLifeSection /></Suspense>
      </div>

      {/* 8. Admissions Banner Ribbon (Dynamic Admissions Open / Closed Control) */}
      <div id="admissions-callout" className="below-fold">
        <Suspense><AdmissionsBanner /></Suspense>
      </div>

      {/* 10. Institutional Announcements Noticeboard (Latest News & Announcements) */}
      <div id="announcements" className="below-fold">
        <Suspense><AnnouncementsFeed /></Suspense>
      </div>

      {/* 11. Campus Location & Interactive Map Section (Restored Section: Map, Address, Directions) */}
      <div id="contact" className="below-fold">
        <Suspense><CampusLocationSection /></Suspense>
      </div>

      {/* 12. Keleme AI Grounded Floating Chatbot (Floating at bottom-right corner across scroll) */}
      <Suspense><KelemeFloatingBot /></Suspense>
    </div>
  );
}
