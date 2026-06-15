const EMAIL_REGEX = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_REGEX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{3,5}\b/g;

const BLOCKED_EMAIL_PARTS = [
  'example.com',
  'domain.com',
  'email.com',
  'yourname',
  'sentry.io',
  'wixpress.com',
  'schema.org',
  'wordpress.org'
];

const BLOCKED_EMAIL_PREFIXES = [
  'test@',
  'demo@',
  'name@',
  'user@',
  'you@',
  'webmaster@',
  'postmaster@',
  'hostmaster@',
  'noreply@',
  'no-reply@'
];

const PUBLIC_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
  'me.com',
  'yahoo.com',
  'aol.com',
  'proton.me',
  'protonmail.com'
]);

const TWO_PART_PUBLIC_SUFFIXES = new Set([
  'ac.uk',
  'co.uk',
  'gov.uk',
  'ltd.uk',
  'me.uk',
  'net.uk',
  'nhs.uk',
  'org.uk',
  'plc.uk'
]);

function hostnameFromUrl(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

function registrableDomain(hostname: string): string {
  const parts = hostname.toLowerCase().replace(/^www\./, '').split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');

  const suffix = parts.slice(-2).join('.');
  if (TWO_PART_PUBLIC_SUFFIXES.has(suffix)) return parts.slice(-3).join('.');
  return parts.slice(-2).join('.');
}

export function extractEmails(text: string): string[] {
  const normalizedText = text
    .replace(/\\?u003e/gi, ' ')
    .replace(/\\?u003c/gi, ' ');
  const matches = normalizedText.match(EMAIL_REGEX) ?? [];
  const cleaned = [...new Set(matches.map((x) => x.toLowerCase())
    .map((email) => email.replace(/(\.co\.uk|\.org\.uk|\.ac\.uk|\.gov\.uk)contact$/i, '$1'))
    .filter((email) => !BLOCKED_EMAIL_PARTS.some((blocked) => email.includes(blocked)))
    .filter((email) => !BLOCKED_EMAIL_PREFIXES.some((blocked) => email.startsWith(blocked)))
    .filter((email) => !/\.(png|jpg|jpeg|gif|webp|svg)$/i.test(email)))];

  return cleaned.filter((email) => !cleaned.some((other) => other !== email && other.startsWith(`${email}.`)));
}

export function extractPhones(text: string): string[] {
  const matches = text.match(PHONE_REGEX) ?? [];
  return [...new Set(matches.map((x) => x.trim().replace(/\s+/g, ' ')))]
    .filter((phone) => {
      const digits = phone.replace(/\D/g, '');
      if (digits.length < 9 || digits.length > 15) return false;
      if (!phone.startsWith('+') && !digits.startsWith('0') && !/[\s().-]/.test(phone)) return false;
      if (!phone.startsWith('+') && !/[\s().-]/.test(phone) && digits.length > 11) return false;
      if (/^(\d)\1+$/.test(digits)) return false;
      return true;
    });
}

export function filterEmailsForWebsite(emails: string[], website?: string): string[] {
  const uniqueEmails = [...new Set(emails.map((email) => email.toLowerCase()))];
  if (!website) return uniqueEmails;

  const hostname = hostnameFromUrl(website);
  if (!hostname) return uniqueEmails;

  const websiteDomain = registrableDomain(hostname);
  const companyDomainEmails = uniqueEmails.filter((email) => {
    const emailDomain = email.split('@')[1];
    if (!emailDomain) return false;
    const normalizedEmailDomain = registrableDomain(emailDomain);
    return normalizedEmailDomain === websiteDomain;
  });

  if (companyDomainEmails.length) return companyDomainEmails;

  return uniqueEmails.filter((email) => {
    const emailDomain = email.split('@')[1];
    return emailDomain ? PUBLIC_EMAIL_DOMAINS.has(emailDomain) : false;
  });
}

export function detectDecisionMakerClues(text: string): string[] {
  const clues = [
    'owner', 'founder', 'director', 'managing director', 'operations manager',
    'practice manager', 'office manager', 'head of', 'partner', 'principal'
  ];
  const lower = text.toLowerCase();
  return clues.filter((clue) => lower.includes(clue));
}

export function compactText(text: string, maxLength = 6000): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function looksGenericEmail(email: string): boolean {
  return /^(hello|hi|info|contact|sales|support|office|admin|enquiries|inquiries)@/i.test(email);
}
