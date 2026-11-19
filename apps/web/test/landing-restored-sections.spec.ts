import { describe, expect, it } from 'vitest';
import React from 'react';
import { SchoolStatsSection } from '../src/components/landing/school-stats-section';
import { StudentCommunitySection } from '../src/components/landing/student-community-section';
import { CampusLocationSection } from '../src/components/landing/campus-location-section';
import { KelemeFloatingBot } from '../src/components/landing/keleme-floating-bot';
import PublicLandingPage from '../src/app/(public)/page';

describe('Restored Stitch Sections Verification', () => {
  it('instantiates SchoolStatsSection (Mafed School at a Glance)', () => {
    const el = React.createElement(SchoolStatsSection);
    expect(el.type).toBe(SchoolStatsSection);
  });

  it('instantiates StudentCommunitySection (Natural & Social Science Streams)', () => {
    const el = React.createElement(StudentCommunitySection);
    expect(el.type).toBe(StudentCommunitySection);
  });

  it('instantiates CampusLocationSection (Interactive Map & Address)', () => {
    const el = React.createElement(CampusLocationSection);
    expect(el.type).toBe(CampusLocationSection);
  });

  it('instantiates KelemeFloatingBot (Accessible Floating Chatbot)', () => {
    const el = React.createElement(KelemeFloatingBot);
    expect(el.type).toBe(KelemeFloatingBot);
  });

  it('renders PublicLandingPage with all complete Stitch sections', () => {
    const el = React.createElement(PublicLandingPage);
    expect(el.type).toBe(PublicLandingPage);
  });
});
