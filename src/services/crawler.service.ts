import * as cheerio from 'cheerio';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const robotsParser = require('robots-parser');
import { env } from '../config/env.js';
import { CrawledPage, CrawlResult, CrawlRobotsCheck, CrawlSkipped } from '../types/index.js';
import { compactText, extractEmails, extractPhones } from '../utils/extractors.js';
import { fetchWithTimeout, normalizePublicHttpUrl, sameHost, sleep } from '../utils/http.js';

type RobotsPolicy = {
  robotsUrl: string;
  status: CrawlRobotsCheck['status'];
  parser?: {
    isAllowed: (url: string, userAgent: string) => boolean | undefined;
    getCrawlDelay?: (userAgent: string) => number | null;
  };
};

type PageFetchResult = {
  page?: CrawledPage;
  skipped?: CrawlSkipped;
  links?: string[];
};

const robotsCache = new Map<string, Promise<RobotsPolicy>>();

const PRIORITY_WORDS = ['contact', 'about', 'team', 'people', 'staff', 'services', 'leadership', 'management'];
const PRIVATE_PATH_PARTS = [
  '/login',
  '/signin',
  '/sign-in',
  '/account',
  '/admin',
  '/wp-admin',
  '/cart',
  '/checkout',
  '/portal',
  '/user'
];

function emptyCrawlResult(website: string, partial: Partial<CrawlResult> = {}): CrawlResult {
  return {
    website,
    pages: [],
    skipped: [],
    robots: [],
    warnings: [],
    policy: {
      userAgent: env.CRAWLER_USER_AGENT,
      maxPages: env.CRAWLER_MAX_PAGES_PER_COMPANY,
      timeoutMs: env.CRAWLER_TIMEOUT_MS,
      delayMs: env.CRAWLER_DELAY_MS,
      maxBytes: env.CRAWLER_MAX_BYTES
    },
    ...partial
  };
}

function isPrivatePath(targetUrl: string): boolean {
  const url = new URL(targetUrl);
  const lowerPath = url.pathname.toLowerCase();
  return PRIVATE_PATH_PARTS.some((part) => lowerPath.includes(part));
}

async function getRobotsPolicy(targetUrl: string): Promise<RobotsPolicy> {
  const url = new URL(targetUrl);
  const origin = `${url.protocol}//${url.host}`;
  const cached = robotsCache.get(origin);
  if (cached) return cached;

  const robotsUrl = `${origin}/robots.txt`;
  const policyPromise = (async (): Promise<RobotsPolicy> => {
    try {
      const response = await fetchWithTimeout(robotsUrl, {
        headers: { 'User-Agent': env.CRAWLER_USER_AGENT }
      }, Math.min(env.CRAWLER_TIMEOUT_MS, 5000));

      if (response.status === 404 || response.status === 410) {
        return { robotsUrl, status: 'not_found' };
      }

      if (!response.ok) {
        return { robotsUrl, status: 'unavailable' };
      }

      const robotsTxt = await response.text();
      return { robotsUrl, status: 'allowed', parser: robotsParser(robotsUrl, robotsTxt) };
    } catch {
      return { robotsUrl, status: 'error' };
    }
  })();

  robotsCache.set(origin, policyPromise);
  return policyPromise;
}

async function checkRobots(targetUrl: string): Promise<CrawlRobotsCheck> {
  const policy = await getRobotsPolicy(targetUrl);

  if (policy.status === 'not_found') {
    return {
      url: targetUrl,
      robotsUrl: policy.robotsUrl,
      allowed: true,
      status: 'not_found'
    };
  }

  if (policy.status === 'unavailable' || policy.status === 'error') {
    return {
      url: targetUrl,
      robotsUrl: policy.robotsUrl,
      allowed: false,
      status: policy.status
    };
  }

  const allowed = policy.parser?.isAllowed(targetUrl, env.CRAWLER_USER_AGENT) ?? true;
  const crawlDelaySeconds = policy.parser?.getCrawlDelay?.(env.CRAWLER_USER_AGENT);
  return {
    url: targetUrl,
    robotsUrl: policy.robotsUrl,
    allowed,
    status: allowed ? 'allowed' : 'disallowed',
    crawlDelayMs: crawlDelaySeconds ? crawlDelaySeconds * 1000 : undefined
  };
}

function extractLinks(baseUrl: string, html: string): { internalLinks: string[]; externalLinks: string[] } {
  const $ = cheerio.load(html);
  const internalLinks = new Set<string>();
  const externalLinks = new Set<string>();

  $('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    if (!href || href.startsWith('mailto:') || href.startsWith('tel:')) return;

    try {
      const absoluteUrl = new URL(href, baseUrl);
      absoluteUrl.hash = '';
      const absolute = absoluteUrl.toString();
      const safe = normalizePublicHttpUrl(absolute);
      if (!safe) return;

      if (sameHost(baseUrl, safe)) {
        const lower = safe.toLowerCase();
        if (PRIORITY_WORDS.some((word) => lower.includes(word)) && !isPrivatePath(safe)) {
          internalLinks.add(safe);
        }
      } else {
        externalLinks.add(safe);
      }
    } catch {
      return;
    }
  });

  return {
    internalLinks: [...internalLinks].slice(0, Math.max(0, env.CRAWLER_MAX_PAGES_PER_COMPANY - 1)),
    externalLinks: [...externalLinks].slice(0, 50)
  };
}

async function crawlPage(url: string): Promise<PageFetchResult> {
  if (isPrivatePath(url)) {
    return { skipped: { url, reason: 'login_or_private', detail: 'Skipped login, account, admin, cart, or portal-like URL.' } };
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(url, {
      headers: {
        'User-Agent': env.CRAWLER_USER_AGENT,
        'Accept': 'text/html,application/xhtml+xml'
      },
      redirect: 'follow'
    }, env.CRAWLER_TIMEOUT_MS);
  } catch (error) {
    return {
      skipped: {
        url,
        reason: 'fetch_failed',
        detail: error instanceof Error ? error.message : 'Fetch failed.'
      }
    };
  }

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    return { skipped: { url, reason: 'fetch_failed', detail: `HTTP ${response.status}` } };
  }

  if (!contentType.toLowerCase().includes('text/html')) {
    return { skipped: { url, reason: 'non_html', detail: contentType || 'Missing content type.' } };
  }

  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > env.CRAWLER_MAX_BYTES) {
    return { skipped: { url, reason: 'too_large', detail: `Content-Length ${contentLength} exceeds ${env.CRAWLER_MAX_BYTES}.` } };
  }

  const html = await response.text();
  if (html.length > env.CRAWLER_MAX_BYTES) {
    return { skipped: { url, reason: 'too_large', detail: `HTML length ${html.length} exceeds ${env.CRAWLER_MAX_BYTES}.` } };
  }

  const $ = cheerio.load(html);
  $('script, style, noscript, svg, iframe').remove();
  const title = $('title').first().text().trim();
  const text = compactText($('body').text(), 12000);
  const { internalLinks, externalLinks } = extractLinks(url, html);

  return {
    page: {
      url,
      title,
      text,
      emails: extractEmails(html + ' ' + text),
      phones: extractPhones(text),
      links: internalLinks,
      externalLinks,
      statusCode: response.status,
      contentType,
      bytesRead: html.length
    },
    links: internalLinks
  };
}

export async function crawlWebsite(website: string): Promise<CrawlResult> {
  const startUrl = normalizePublicHttpUrl(website);
  if (!startUrl) {
    return emptyCrawlResult(website, {
      skipped: [{ url: website, reason: 'invalid_url', detail: 'Website must be a public http(s) URL and cannot be LinkedIn or a private host.' }],
      warnings: ['Website was not crawled because it is not a safe public website URL.']
    });
  }

  const result = emptyCrawlResult(startUrl);
  const queue = [startUrl];
  const seen = new Set<string>();

  while (queue.length && result.pages.length < env.CRAWLER_MAX_PAGES_PER_COMPANY) {
    const current = queue.shift();
    if (!current) break;
    if (seen.has(current)) {
      result.skipped.push({ url: current, reason: 'duplicate' });
      continue;
    }
    seen.add(current);

    const normalized = normalizePublicHttpUrl(current);
    if (!normalized || !sameHost(startUrl, normalized)) {
      result.skipped.push({ url: current, reason: 'unsafe_url', detail: 'Skipped non-public or external URL.' });
      continue;
    }

    const robots = await checkRobots(normalized);
    result.robots.push(robots);
    if (!robots.allowed) {
      result.skipped.push({
        url: normalized,
        reason: robots.status === 'disallowed' ? 'blocked_by_robots' : 'robots_unavailable',
        detail: `robots.txt status: ${robots.status}`
      });
      continue;
    }

    if (result.pages.length > 0) {
      await sleep(Math.max(env.CRAWLER_DELAY_MS, robots.crawlDelayMs ?? 0));
    }

    const pageResult = await crawlPage(normalized);
    if (pageResult.skipped) {
      result.skipped.push(pageResult.skipped);
      continue;
    }

    if (!pageResult.page) continue;
    result.pages.push(pageResult.page);

    for (const link of pageResult.links ?? []) {
      if (result.pages.length + queue.length >= env.CRAWLER_MAX_PAGES_PER_COMPANY) {
        result.skipped.push({ url: link, reason: 'page_limit', detail: 'Crawler page limit reached.' });
        continue;
      }
      if (!seen.has(link)) queue.push(link);
    }
  }

  if (!result.pages.length) {
    result.warnings.push('No public HTML pages were crawled. Check robots.txt, content type, and website availability.');
  }

  if (result.skipped.some((skipped) => skipped.reason === 'blocked_by_robots' || skipped.reason === 'robots_unavailable')) {
    result.warnings.push('Some pages were skipped because robots.txt disallowed crawling or could not be checked safely.');
  }

  return result;
}
