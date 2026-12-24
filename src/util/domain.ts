export interface DomainFilters {
  allow: string[];
  block: string[];
}

export function buildDomainFilters(options: { domain?: string[]; excludeDomain?: string[] }): DomainFilters {
  return {
    allow: (options.domain ?? []).map(cleanDomain).filter(item => item.length > 0),
    block: (options.excludeDomain ?? []).map(cleanDomain).filter(item => item.length > 0),
  };
}

export function matchesDomain(url: string, filters: DomainFilters): boolean {
  if (filters.allow.length === 0 && filters.block.length === 0) return true;
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (filters.block.some(domain => host === domain || host.endsWith(`.${domain}`))) return false;
  return filters.allow.length === 0 || filters.allow.some(domain => host === domain || host.endsWith(`.${domain}`));
}

export function appendDomainQuery(
  query: string,
  options: { domain?: string[]; excludeDomain?: string[] },
): string {
  const parts = [query];
  for (const domain of options.domain ?? []) {
    const clean = cleanDomain(domain);
    if (clean) parts.push(`site:${clean}`);
  }
  for (const domain of options.excludeDomain ?? []) {
    const clean = cleanDomain(domain);
    if (clean) parts.push(`-site:${clean}`);
  }
  return parts.join(" ");
}

function cleanDomain(value: string): string {
  return value.trim().toLowerCase().replace(/^\.+/, "").replace(/\/.*$/, "");
}
