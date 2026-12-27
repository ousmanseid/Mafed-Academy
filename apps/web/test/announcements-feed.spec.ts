import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AnnouncementsFeed } from '../src/components/landing/announcements-feed';
import { NewsBody, newsBlocks, newsSummary, type NewsItem } from '../src/components/landing/news-content';

const item = (over: Partial<NewsItem> = {}): NewsItem => ({
  id: '33333333-3333-4333-8333-333333333333',
  title: 'Guardian meeting',
  category: 'Academic',
  publishedAt: '2026-12-21T22:30:00.000Z',
  body: 'Guardians are invited to the campus.',
  applyPath: null,
  deadlineDate: null,
  ...over,
});

describe('Public news', () => {
  it('shows each announcement with its Addis Ababa publication date and a link to the full article', () => {
    const html = renderToStaticMarkup(React.createElement(AnnouncementsFeed, { announcements: [item()] }));
    expect(html).toContain('Guardian meeting');
    expect(html).toContain('22 December 2026');
    expect(html).toContain('href="/news/33333333-3333-4333-8333-333333333333"');
    expect(html).toContain('href="/news"');
  });

  it('says so when there is nothing to show', () => {
    const html = renderToStaticMarkup(React.createElement(AnnouncementsFeed, { announcements: [] }));
    expect(html).toContain('No announcements right now');
  });

  it('never outputs markup from an announcement and keeps its lists and details readable', () => {
    const body = '<p>Welcome &amp; hello</p><ul><li>One</li><li>Two</li></ul><img src=x/onerror=alert(1)><svg onload=alert(1)>';
    const html = renderToStaticMarkup(React.createElement(NewsBody, { body }));
    expect(html).not.toMatch(/<img|<svg|onerror|onload/);
    expect(html).toContain('Welcome &amp; hello');
    expect(newsBlocks(body)[1]).toEqual({ kind: 'list', items: ['One', 'Two'] });
    expect(newsBlocks('Intro.\nSubject: Physics\nPositions: 2')[1]).toEqual({
      kind: 'details',
      rows: [['Subject', 'Physics'], ['Positions', '2']],
    });
    expect(newsSummary('word '.repeat(100), 50)).toMatch(/^(word ?)+…$/);
  });
});
