export interface DomainContact {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address1: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface DomainSearchResult {
  domain: string;
  available: boolean;
  price?: number;
  currency?: string;
  provider: string;
}

export interface DomainInfo {
  domain: string;
  registrar: string;
  expiresAt: string;
  autoRenew: boolean;
}

export interface DnsRecord {
  type: 'A' | 'AAAA' | 'CNAME' | 'MX' | 'TXT';
  name: string;
  value: string;
  ttl?: number;
  priority?: number;
}

export interface AccountStatus {
  provider: string;
  connected: boolean;
  balance?: number;
  currency?: string;
  error?: string;
}
