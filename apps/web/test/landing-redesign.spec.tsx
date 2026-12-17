import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PublicHeader } from '../src/components/layout/public-header';
import { PublicFooter } from '../src/components/layout/public-footer';
import { HeroSection } from '../src/components/landing/hero-section';
import { FacilitiesSection } from '../src/components/landing/facilities-section';
import { StudentLifeSection } from '../src/components/landing/student-life-section';
import { AdmissionsBanner } from '../src/components/landing/admissions-banner';
import { CampusLocationSection } from '../src/components/landing/campus-location-section';
import ContactPage from '../src/app/(public)/contact/page';

describe('MAFED Academy Redesign & Brand Identity Verification', () => {
  it('renders the two-level header: contact top bar, crest, navigation and login', () => {
    const html = renderToStaticMarkup(React.createElement(PublicHeader, { currentLang: 'en' }));
    // Contact details now live only on the contact page and footer.
    expect(html).toContain('href="mailto:mafedacademyteam@gmail.com"');
    expect(html).toContain('href="tel:+251912344908"');
    expect(html).toContain('Addis Ababa, Bole Bulbula');
    expect(html).toContain('News &amp; Events');
    expect(html).toContain('href="/vacancies/track"');
    expect(html).toContain('MAFED Academy Crest');
    expect(html).toContain('Main Navigation');
    expect(html).toContain('ACADEMICS');
    expect(html).toContain('href="/login"');
    expect(html).toContain('href="/contact"');
    expect(html).toContain('Toggle navigation menu');
    expect(html).not.toContain('Mon–Fri');
    expect(html).not.toContain('Saris');
    expect(html).not.toContain('mafedacademysupport@gmail.com');
  });

  it('renders HeroSection without MoE Accredited badge and without legacy green hexes', () => {
    const html = renderToStaticMarkup(React.createElement(HeroSection, { currentLang: 'en' }));
    expect(html).not.toContain('MoE Accredited');
    expect(html).not.toContain('#0C3B2E');
    expect(html).toContain('#0B1843');
    expect(html).toContain('#540518');
  });

  it('renders FacilitiesSection without clipped negative bottom offset overlay inside overflow-hidden', () => {
    const html = renderToStaticMarkup(React.createElement(FacilitiesSection));
    expect(html).toContain('Smart Classrooms');
    expect(html).toContain('Science Laboratories');
    expect(html).toContain('Library');
    expect(html).toContain('Transport');
    expect(html).not.toContain('-bottom-5');
    expect(html).toContain('aspect-[16/10]');
  });

  it('renders StudentLifeSection as single showcase stage without Pause/Play, Fullscreen, or thumbnail grid', () => {
    const html = renderToStaticMarkup(React.createElement(StudentLifeSection));
    expect(html).toContain('Learning Beyond Classrooms');
    expect(html).not.toMatch(/Pause/i);
    expect(html).not.toMatch(/Fullscreen/i);
    expect(html).not.toContain('Step 01');
  });

  it('renders AdmissionsBanner without Academic Year 2025–2026 or Saris references', () => {
    const html = renderToStaticMarkup(React.createElement(AdmissionsBanner));
    expect(html).not.toContain('Academic Year 2025');
    expect(html).not.toContain('Saris');
    expect(html).toContain('mafedacademyteam@gmail.com');
  });

  it('renders CampusLocationSection and ContactPage with single campus and without removed blocks', () => {
    const sectionHtml = renderToStaticMarkup(React.createElement(CampusLocationSection));
    const pageHtml = renderToStaticMarkup(React.createElement(ContactPage));

    for (const html of [sectionHtml, pageHtml]) {
      expect(html).toContain('Find Our Campus');
      expect(html).toContain('Bole Bulbula');
      // The whole system uses the one official address (mafedacademyteam@gmail.com) since 2026-12-16.
      expect(html).toContain('mafedacademyteam@gmail.com');
      expect(html).not.toContain('Find Our Campuses');
      expect(html).not.toContain('Saris');
      expect(html).not.toContain('XQ2R+79X');
      expect(html).not.toContain('Administrative Office Hours');
      expect(html).not.toContain('Monday – Friday');
      expect(html).not.toContain('Saturday:');
      expect(html).not.toContain('Primary Contact Method');
      expect(html).not.toContain('Transit Routes');
    }
  });

  it('renders PublicFooter with crest colors, official email, single campus, and no Plus Code', () => {
    const html = renderToStaticMarkup(React.createElement(PublicFooter));
    expect(html).toContain('mafedacademyteam@gmail.com');
    expect(html).toContain('Bole Bulbula');
    expect(html).toContain('#540518');
    expect(html).not.toContain('XQ2R+79X');
    expect(html).not.toContain('Saris');
    expect(html).not.toContain('mafedacademysupport@gmail.com');
  });
});
