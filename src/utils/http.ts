export async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const BLOCKED_HOSTS = [
  'linkedin.com',
  'www.linkedin.com',
  'm.linkedin.com'
];

const PRIVATE_HOST_SUFFIXES = ['.local', '.internal', '.localhost', '.test', '.invalid'];

export function normalizeUrl(input: string): string | null {
  try {
    const withProtocol = /^https?:\/\//i.test(input) ? input : `https://${input}`;
    const url = new URL(withProtocol);
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

export function hostnameWithoutWww(input: string): string {
  return input.toLowerCase().replace(/^www\./, '');
}

function isPrivateIPv4(hostname: string): boolean {
  const parts = hostname.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }

  const [first, second] = parts;
  return first === 10
    || first === 127
    || (first === 172 && second >= 16 && second <= 31)
    || (first === 192 && second === 168)
    || (first === 169 && second === 254)
    || first === 0;
}

export function isBlockedHost(hostname: string): boolean {
  const normalized = hostnameWithoutWww(hostname);
  return BLOCKED_HOSTS.some((host) => {
    const blocked = hostnameWithoutWww(host);
    return normalized === blocked || normalized.endsWith(`.${blocked}`);
  });
}

export function normalizePublicHttpUrl(input: string): string | null {
  const normalized = normalizeUrl(input);
  if (!normalized) return null;

  try {
    const url = new URL(normalized);
    const hostname = url.hostname.toLowerCase();
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    if (!hostname || hostname === 'localhost' || hostname === '::1') return null;
    if (hostname.includes(':')) return null;
    if (PRIVATE_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) return null;
    if (isPrivateIPv4(hostname)) return null;
    if (isBlockedHost(hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function originUrl(input: string): string | null {
  const normalized = normalizePublicHttpUrl(input);
  if (!normalized) return null;
  const url = new URL(normalized);
  url.pathname = '/';
  url.search = '';
  url.hash = '';
  return url.toString();
}

export function sameHost(a: string, b: string): boolean {
  try {
    return hostnameWithoutWww(new URL(a).hostname) === hostnameWithoutWww(new URL(b).hostname);
  } catch {
    return false;
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
