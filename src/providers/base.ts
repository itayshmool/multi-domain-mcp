import { DomainSearchResult, DomainInfo, DnsRecord, AccountStatus, DomainContact } from '../types';

export abstract class BaseProvider {
  abstract providerName: string;

  /**
   * Check connection and account balance
   */
  abstract getAccountStatus(): Promise<AccountStatus>;

  /**
   * Search for a domain's availability and price
   */
  abstract search(domain: string): Promise<DomainSearchResult>;

  /**
   * List all domains owned by the account
   */
  abstract listDomains(): Promise<DomainInfo[]>;

  /**
   * Get DNS records for a domain
   */
  abstract getDnsRecords(domain: string): Promise<DnsRecord[]>;

  /**
   * Update or create a DNS record
   */
  abstract setDnsRecord(domain: string, record: DnsRecord): Promise<void>;

  /**
   * Purchase a domain
   */
  abstract purchase(domain: string, contact: DomainContact, years: number): Promise<void>;
}
