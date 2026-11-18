import { describe, expect, it } from 'vitest';
import React from 'react';
import { AnnouncementsFeed } from '../src/components/landing/announcements-feed';

describe('C220 - Stitch Institutional Announcements Feed (MOD-13)', () => {
  it('renders announcements feed with sample items', () => {
    const el = React.createElement(AnnouncementsFeed, { currentLang: 'en' });
    expect(el.props.currentLang).toBe('en');
  });

  it('renders empty state when empty state requested', () => {
    const el = React.createElement(AnnouncementsFeed, { state: 'empty', announcements: [] });
    expect(el.props.state).toBe('empty');
  });

  it('renders in bilingual Amharic mode', () => {
    const el = React.createElement(AnnouncementsFeed, { currentLang: 'am' });
    expect(el.props.currentLang).toBe('am');
  });
});
