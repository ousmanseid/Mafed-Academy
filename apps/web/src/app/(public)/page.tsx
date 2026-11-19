'use client';

import React from 'react';
import { HeroSection } from '../../components/landing/hero-section';
import { WelcomeSection } from '../../components/landing/welcome-section';
import { AcademicsSection } from '../../components/landing/academics-section';
import { FacilitiesSection } from '../../components/landing/facilities-section';
import { StudentLifeSection } from '../../components/landing/student-life-section';
import { AdmissionsBanner } from '../../components/landing/admissions-banner';
import { AnnouncementsFeed } from '../../components/landing/announcements-feed';

export default function PublicLandingPage() {
  return (
    <div className="space-y-0 bg-[#FDFBF7]">
      {/* 1. Hero Section matching Stitch Reference (Empowering Education, Building Futures + 5-Feature Bar) */}
      <HeroSection />

      {/* 2. Welcome to Mafed School Management System Section (Exact Multi-Story Campus Facility) */}
      <WelcomeSection />

      {/* 3. Academics Section (Explore. Learn. Excel. + 2x2 Feature Grid + Holistic Growth) */}
      <AcademicsSection />

      {/* 4. Facilities Section (World-Class Infrastructure + 4 Exact Photo Cards) */}
      <FacilitiesSection />

      {/* 5. Student Life / Gallery Section (Learning Beyond Classrooms + 5 Exact Photos) */}
      <StudentLifeSection />

      {/* 6. Admissions Banner Ribbon (Dynamic Admissions Open / Closed Control) */}
      <AdmissionsBanner />

      {/* 7. Institutional Announcements Noticeboard */}
      <div id="announcements">
        <AnnouncementsFeed />
      </div>
    </div>
  );
}
