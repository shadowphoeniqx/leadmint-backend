import { CompanyCandidate, ContactSource, CrawlResult, EnrichedCompany } from '../types/index.js';
import { detectDecisionMakerClues, filterEmailsForWebsite } from '../utils/extractors.js';

export function enrichCompany(company: CompanyCandidate, crawl: CrawlResult): EnrichedCompany {
  const rawEmails = [...new Set(crawl.pages.flatMap((page) => page.emails))];
  const emails = filterEmailsForWebsite(rawEmails, crawl.website || company.website);
  const phones = [...new Set(crawl.pages.flatMap((page) => page.phones))];
  const allLinks = [...new Set(crawl.pages.flatMap((page) => page.links))];
  const allExternalLinks = [...new Set(crawl.pages.flatMap((page) => page.externalLinks))];
  const allText = crawl.pages.map((page) => page.text).join(' ');
  const contactSources: ContactSource[] = [];

  for (const page of crawl.pages) {
    for (const email of page.emails) {
      if (!emails.includes(email)) continue;
      contactSources.push({
        type: 'email',
        value: email,
        sourceUrl: page.url,
        sourceTitle: page.title,
        confidence: 'public_page'
      });
    }

    for (const phone of page.phones) {
      contactSources.push({
        type: 'phone',
        value: phone,
        sourceUrl: page.url,
        sourceTitle: page.title,
        confidence: 'public_page'
      });
    }
  }

  const contactPage = crawl.pages.find((page) => page.url.toLowerCase().includes('contact'))?.url
    || allLinks.find((link) => link.toLowerCase().includes('contact'));

  const socialLinks = allExternalLinks.filter((link) =>
    ['twitter.com', 'x.com', 'facebook.com', 'instagram.com'].some((domain) => link.includes(domain))
  );

  const decisionMakerClues = detectDecisionMakerClues(allText);

  const enrichmentNotes: string[] = [];
  const crawlWarnings = [...crawl.warnings];
  if (!emails.length) enrichmentNotes.push('No public email found on crawled pages.');
  if (!phones.length) enrichmentNotes.push('No public phone number found on crawled pages.');
  if (!contactPage) enrichmentNotes.push('No contact page detected.');
  if (!decisionMakerClues.length) enrichmentNotes.push('No decision-maker role clues found.');
  if (allExternalLinks.some((link) => link.includes('linkedin.com'))) {
    enrichmentNotes.push('LinkedIn links were observed on the website but ignored by policy.');
  }
  if (!crawl.pages.length) enrichmentNotes.push('No public pages were crawled for extraction.');

  return {
    ...company,
    website: crawl.website || company.website,
    emails,
    phones,
    contactPage,
    socialLinks,
    contactSources,
    decisionMakerClues,
    enrichmentNotes,
    crawlWarnings,
    pagesCrawled: crawl.pages.length
  };
}
