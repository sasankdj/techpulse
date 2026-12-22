import * as cheerio from 'cheerio';
import { createRssParser } from './rssIngestor.js';

const USER_AGENT = 'TechPulseRSSAggregator/1.0 (+https://techpulse.app; respectful-feed-reader)';

/**
 * Basic SSRF guard: only allow public http(s) URLs.
 */
export function isSafePublicFeedUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;

  const host = parsed.hostname.toLowerCase();
  if (!host || !host.includes('.')) return false;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;

  // Reject IPv4 loopback, private, link-local, metadata ranges
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    const [a, b] = host.split('.').map(Number);
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
  }

  return true;
}

/**
 * Curated quick-add presets for popular General, India, World, and Tech publishers.
 */
export const SOURCE_PRESETS = [
  // Times of India & Indian News
  {
    name: 'Times of India — Top Stories',
    feed_url: 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms',
    website_url: 'https://timesofindia.indiatimes.com',
    favicon_url: 'https://timesofindia.indiatimes.com/favicon.ico',
    category: 'India News',
    scope: 'general',
    reliability_score: 84,
    group: 'India & General',
  },
  {
    name: 'Times of India — India',
    feed_url: 'https://timesofindia.indiatimes.com/rssfeeds/-2128936835.cms',
    website_url: 'https://timesofindia.indiatimes.com/india',
    favicon_url: 'https://timesofindia.indiatimes.com/favicon.ico',
    category: 'India News',
    scope: 'general',
    reliability_score: 84,
    group: 'India & General',
  },
  {
    name: 'Times of India — World',
    feed_url: 'https://timesofindia.indiatimes.com/rssfeeds/296589292.cms',
    website_url: 'https://timesofindia.indiatimes.com/world',
    favicon_url: 'https://timesofindia.indiatimes.com/favicon.ico',
    category: 'World News',
    scope: 'general',
    reliability_score: 83,
    group: 'India & General',
  },
  {
    name: 'Times of India — Business',
    feed_url: 'https://timesofindia.indiatimes.com/rssfeeds/1898055.cms',
    website_url: 'https://timesofindia.indiatimes.com/business',
    favicon_url: 'https://timesofindia.indiatimes.com/favicon.ico',
    category: 'Business & Economy',
    scope: 'general',
    reliability_score: 83,
    group: 'India & General',
  },
  {
    name: 'Times of India — Sports',
    feed_url: 'https://timesofindia.indiatimes.com/rssfeeds/4719148.cms',
    website_url: 'https://timesofindia.indiatimes.com/sports',
    favicon_url: 'https://timesofindia.indiatimes.com/favicon.ico',
    category: 'Sports',
    scope: 'general',
    reliability_score: 82,
    group: 'India & General',
  },
  {
    name: 'Times of India — Tech',
    feed_url: 'https://timesofindia.indiatimes.com/rssfeeds/66949542.cms',
    website_url: 'https://timesofindia.indiatimes.com/technology',
    favicon_url: 'https://timesofindia.indiatimes.com/favicon.ico',
    category: 'Mobile Technology',
    scope: 'tech',
    reliability_score: 82,
    group: 'Tech & Science',
  },
  {
    name: 'The Hindu — National',
    feed_url: 'https://www.thehindu.com/news/national/feeder/default.rss',
    website_url: 'https://www.thehindu.com',
    favicon_url: 'https://www.thehindu.com/favicon.ico',
    category: 'India News',
    scope: 'general',
    reliability_score: 90,
    group: 'India & General',
  },
  {
    name: 'The Indian Express',
    feed_url: 'https://indianexpress.com/feed/',
    website_url: 'https://indianexpress.com',
    favicon_url: 'https://indianexpress.com/favicon.ico',
    category: 'India News',
    scope: 'general',
    reliability_score: 88,
    group: 'India & General',
  },
  {
    name: 'NDTV — Top Stories',
    feed_url: 'https://feeds.feedburner.com/ndtvnews-top-stories',
    website_url: 'https://www.ndtv.com',
    favicon_url: 'https://www.ndtv.com/favicon.ico',
    category: 'India News',
    scope: 'general',
    reliability_score: 82,
    group: 'India & General',
  },
  {
    name: 'The Economic Times',
    feed_url: 'https://economictimes.indiatimes.com/rssfeedstopstories.cms',
    website_url: 'https://economictimes.indiatimes.com',
    favicon_url: 'https://economictimes.indiatimes.com/favicon.ico',
    category: 'Business & Economy',
    scope: 'general',
    reliability_score: 86,
    group: 'India & General',
  },
  {
    name: 'Livemint — News',
    feed_url: 'https://www.livemint.com/rss/news',
    website_url: 'https://www.livemint.com',
    favicon_url: 'https://www.livemint.com/favicon.ico',
    category: 'Business & Economy',
    scope: 'general',
    reliability_score: 86,
    group: 'India & General',
  },
  // Global News
  {
    name: 'BBC News — World',
    feed_url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    website_url: 'https://www.bbc.com/news/world',
    favicon_url: 'https://www.bbc.com/favicon.ico',
    category: 'World News',
    scope: 'general',
    reliability_score: 93,
    group: 'World News',
  },
  {
    name: 'BBC News — Technology',
    feed_url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
    website_url: 'https://www.bbc.com/news/technology',
    favicon_url: 'https://www.bbc.com/favicon.ico',
    category: 'Big Tech',
    scope: 'tech',
    reliability_score: 92,
    group: 'Tech & Science',
  },
  {
    name: 'Al Jazeera — World',
    feed_url: 'https://www.aljazeera.com/xml/rss/all.xml',
    website_url: 'https://www.aljazeera.com',
    favicon_url: 'https://www.aljazeera.com/favicon.ico',
    category: 'World News',
    scope: 'general',
    reliability_score: 86,
    group: 'World News',
  },
  {
    name: 'The Guardian — World',
    feed_url: 'https://www.theguardian.com/world/rss',
    website_url: 'https://www.theguardian.com/world',
    favicon_url: 'https://www.theguardian.com/favicon.ico',
    category: 'World News',
    scope: 'general',
    reliability_score: 89,
    group: 'World News',
  },
  {
    name: 'NPR — Top News',
    feed_url: 'https://feeds.npr.org/1001/rss.xml',
    website_url: 'https://www.npr.org',
    favicon_url: 'https://www.npr.org/favicon.ico',
    category: 'World News',
    scope: 'general',
    reliability_score: 90,
    group: 'World News',
  },
  {
    name: 'ESPNcricinfo — Cricket',
    feed_url: 'https://www.espncricinfo.com/rss/content/story/feeds/0.xml',
    website_url: 'https://www.espncricinfo.com',
    favicon_url: 'https://www.espncricinfo.com/favicon.ico',
    category: 'Sports',
    scope: 'general',
    reliability_score: 88,
    group: 'Sports & More',
  },
  // Extra Tech
  {
    name: 'TechRadar',
    feed_url: 'https://www.techradar.com/rss',
    website_url: 'https://www.techradar.com',
    favicon_url: 'https://www.techradar.com/favicon.ico',
    category: 'Gadgets',
    scope: 'tech',
    reliability_score: 83,
    group: 'Tech & Science',
  },
  {
    name: 'InfoQ — Engineering',
    feed_url: 'https://feed.infoq.com/',
    website_url: 'https://www.infoq.com',
    favicon_url: 'https://www.infoq.com/favicon.ico',
    category: 'Programming',
    scope: 'tech',
    reliability_score: 90,
    group: 'Tech & Science',
  },
  {
    name: 'DEV Community',
    feed_url: 'https://dev.to/feed',
    website_url: 'https://dev.to',
    favicon_url: 'https://dev.to/favicon.ico',
    category: 'Web Development',
    scope: 'tech',
    reliability_score: 78,
    group: 'Tech & Science',
  },
];

/**
 * Tests & previews an RSS/Atom feed URL directly.
 */
export async function testFeedUrl(feedUrl, { parser = createRssParser(10000) } = {}) {
  if (!isSafePublicFeedUrl(feedUrl)) {
    throw new Error('Invalid or unsafe feed URL. Only public http/https URLs are permitted.');
  }

  const feed = await parser.parseURL(feedUrl.trim());
  const items = Array.isArray(feed?.items) ? feed.items : [];

  return {
    feedUrl: feedUrl.trim(),
    title: (feed?.title || '').trim() || 'Untitled Feed',
    description: (feed?.description || '').trim() || '',
    link: (feed?.link || '').trim() || feedUrl.trim(),
    itemCount: items.length,
    sampleItems: items.slice(0, 5).map((item) => ({
      title: (item.title || '').replace(/\s+/g, ' ').trim(),
      link: item.link || item.guid || '',
      pubDate: item.isoDate || item.pubDate || null,
    })),
  };
}

/**
 * Extracts RSS/Atom <link rel="alternate"> feeds from raw HTML string.
 */
export function extractFeedsFromHtml(html, baseUrl) {
  const $ = cheerio.load(html || '');
  const found = [];
  const seen = new Set();

  $('link[rel~="alternate"]').each((_i, el) => {
    const type = String($(el).attr('type') || '').toLowerCase();
    if (!type.includes('rss') && !type.includes('atom') && !type.includes('xml')) {
      return;
    }
    const href = $(el).attr('href');
    if (!href) return;
    try {
      const absolute = new URL(href, baseUrl).toString();
      if (!isSafePublicFeedUrl(absolute) || seen.has(absolute)) return;
      seen.add(absolute);
      found.push({
        title: $(el).attr('title') || 'Discovered Feed',
        feedUrl: absolute,
        type,
      });
    } catch {
      // ignore invalid relative link
    }
  });

  return found;
}

/**
 * Attempts to auto-discover RSS/Atom feeds from any public news website URL.
 */
export async function discoverFeedsFromWebsite(websiteUrl, { fetchFn = fetch, parser = createRssParser(7000) } = {}) {
  const normalized = websiteUrl.trim().startsWith('http')
    ? websiteUrl.trim()
    : `https://${websiteUrl.trim()}`;

  if (!isSafePublicFeedUrl(normalized)) {
    throw new Error('Invalid or unsafe website URL. Only public http/https URLs are permitted.');
  }

  // If the user pasted a feed URL directly, validate it right away
  try {
    const direct = await testFeedUrl(normalized, { parser });
    if (direct.itemCount > 0) {
      return {
        websiteUrl: direct.link || normalized,
        feeds: [{ title: direct.title, feedUrl: direct.feedUrl, type: 'application/rss+xml', itemCount: direct.itemCount }],
      };
    }
  } catch {
    // Not directly a feed — proceed to HTML discovery
  }

  const discovered = [];
  const seen = new Set();
  const origin = new URL(normalized).origin;

  // 1. Parse homepage HTML for <link rel="alternate" type="application/rss+xml">
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetchFn(normalized, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
      signal: controller.signal,
    });
    if (res.ok) {
      const html = await res.text();
      for (const feed of extractFeedsFromHtml(html, res.url || normalized)) {
        if (!seen.has(feed.feedUrl)) {
          seen.add(feed.feedUrl);
          discovered.push(feed);
        }
      }
    }
  } catch {
    // continue with common paths fallback
  } finally {
    clearTimeout(timer);
  }

  // 2. Try common RSS paths if nothing found in <link> tags
  if (discovered.length === 0) {
    const commonPaths = ['/feed/', '/rss/', '/rss.xml', '/atom.xml', '/rssfeedstopstories.cms'];
    for (const p of commonPaths) {
      const candidate = `${origin}${p}`;
      if (seen.has(candidate)) continue;
      try {
        const preview = await testFeedUrl(candidate, { parser });
        if (preview.itemCount > 0) {
          seen.add(candidate);
          discovered.push({
            title: preview.title,
            feedUrl: candidate,
            type: 'application/rss+xml',
            itemCount: preview.itemCount,
          });
        }
      } catch {
        // skip non-existent path
      }
    }
  }

  return {
    websiteUrl: origin,
    feeds: discovered,
  };
}
