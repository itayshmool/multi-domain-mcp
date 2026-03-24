import axios, { AxiosInstance } from 'axios';
import { BaseProvider } from './base';
import { DomainSearchResult, DomainInfo, DnsRecord, AccountStatus, DomainContact } from '../types';

export class GodaddyProvider extends BaseProvider {
  providerName = 'GoDaddy';
  private client: AxiosInstance;
  private isOTE: boolean;

  constructor(apiKey: string, apiSecret: string, isOTE = true) {
    super();
    this.isOTE = isOTE;
    const baseURL = isOTE 
      ? 'https://api.ote-godaddy.com' 
      : 'https://api.godaddy.com';

    this.client = axios.create({
      baseURL,
      headers: {
        Authorization: `sso-key ${apiKey}:${apiSecret}`,
      },
    });
  }

  async getAccountStatus(): Promise<AccountStatus> {
    try {
      // GoDaddy doesn't have a direct "balance" for cards, but we test the API with a simple list call
      await this.client.get('/v1/domains?limit=1');
      return {
        provider: this.providerName,
        connected: true,
      };
    } catch (error: any) {
      return {
        provider: this.providerName,
        connected: false,
        error: error.response?.data?.message || error.message,
      };
    }
  }

  async search(domain: string): Promise<DomainSearchResult> {
    try {
      const response = await this.client.get(`/v1/domains/available`, {
        params: { domain },
      });
      return {
        domain: response.data.domain,
        available: response.data.available,
        price: response.data.price / 1000000, // GoDaddy returns in micro-units
        currency: response.data.currency || 'USD',
        provider: this.providerName,
      };
    } catch (error: any) {
      throw new Error(`GoDaddy Search Error: ${error.response?.data?.message || error.message}`);
    }
  }

  async listDomains(): Promise<DomainInfo[]> {
    try {
      const response = await this.client.get('/v1/domains');
      return response.data.map((d: any) => ({
        domain: d.domain,
        registrar: this.providerName,
        expiresAt: d.expires,
        autoRenew: d.renewAuto,
      }));
    } catch (error: any) {
      throw new Error(`GoDaddy List Error: ${error.response?.data?.message || error.message}`);
    }
  }

  async getDnsRecords(domain: string): Promise<DnsRecord[]> {
    try {
      const response = await this.client.get(`/v1/domains/${domain}/records`);
      return response.data.map((r: any) => ({
        type: r.type,
        name: r.name,
        value: r.data,
        ttl: r.ttl,
        priority: r.priority,
      }));
    } catch (error: any) {
      throw new Error(`GoDaddy DNS Get Error: ${error.response?.data?.message || error.message}`);
    }
  }

  async setDnsRecord(domain: string, record: DnsRecord): Promise<void> {
    try {
      // GoDaddy PATCH records to add/update
      await this.client.patch(`/v1/domains/${domain}/records`, [
        {
          type: record.type,
          name: record.name,
          data: record.value,
          ttl: record.ttl || 3600,
          priority: record.priority,
        },
      ]);
    } catch (error: any) {
      throw new Error(`GoDaddy DNS Set Error: ${error.response?.data?.message || error.message}`);
    }
  }

  async purchase(domain: string, contact: DomainContact, years: number): Promise<void> {
    try {
      // Implementation of purchase flow requires pre-fetching agreements
      const agreementsResponse = await this.client.get('/v1/domains/agreements', {
        params: { tlds: domain.split('.').pop(), privacy: false },
      });
      const agreementKeys = agreementsResponse.data.map((a: any) => a.agreementKey);

      const body = {
        domain,
        consent: {
          agreedAt: new Date().toISOString(),
          agreedBy: '1.1.1.1', // Should be replaced with real IP in production
          agreementKeys,
        },
        contactRegistrant: this.mapContact(contact),
        contactAdmin: this.mapContact(contact),
        contactTech: this.mapContact(contact),
        contactBilling: this.mapContact(contact),
        period: years,
        renewAuto: true,
      };

      await this.client.post('/v1/domains/purchase', body);
    } catch (error: any) {
      throw new Error(`GoDaddy Purchase Error: ${error.response?.data?.message || error.message}`);
    }
  }

  private mapContact(contact: DomainContact) {
    return {
      nameFirst: contact.firstName,
      nameLast: contact.lastName,
      email: contact.email,
      phone: contact.phone,
      addressMailing: {
        address1: contact.address1,
        city: contact.city,
        state: contact.state,
        postalCode: contact.postalCode,
        country: contact.country,
      },
    };
  }
}
