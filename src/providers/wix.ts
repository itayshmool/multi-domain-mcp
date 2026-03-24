import axios, { AxiosInstance } from 'axios';
import { BaseProvider } from './base';
import { DomainSearchResult, DomainInfo, DnsRecord, AccountStatus, DomainContact } from '../types';

export class WixProvider extends BaseProvider {
  providerName = 'Wix';
  private client: AxiosInstance;
  private siteId: string;

  constructor(apiKey: string, siteId: string) {
    super();
    this.siteId = siteId;
    this.client = axios.create({
      baseURL: 'https://www.wixapis.com/domain-management/v1',
      headers: {
        Authorization: apiKey,
        'Content-Type': 'application/json',
      },
    });
  }

  async getAccountStatus(): Promise<AccountStatus> {
    try {
      // Test connectivity by listing connected domains
      await this.client.get('/connected-domains');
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

  // Wix doesn't support general domain search via API for registration
  async search(domain: string): Promise<DomainSearchResult> {
    return {
      domain,
      available: false,
      provider: this.providerName,
    };
  }

  async listDomains(): Promise<DomainInfo[]> {
    try {
      const response = await this.client.get('/connected-domains');
      return response.data.connectedDomains.map((d: any) => ({
        domain: d.domain,
        registrar: d.registrar || 'External',
        expiresAt: d.expiryDate || 'N/A',
        autoRenew: d.autoRenew || false,
      }));
    } catch (error: any) {
      throw new Error(`Wix List Error: ${error.response?.data?.message || error.message}`);
    }
  }

  async getDnsRecords(domain: string): Promise<DnsRecord[]> {
    try {
      const response = await this.client.get(`/domains/${domain}/dns-records`);
      return response.data.dnsRecords.map((r: any) => ({
        type: r.type,
        name: r.host,
        value: r.data,
        ttl: r.ttl,
      }));
    } catch (error: any) {
      throw new Error(`Wix DNS Get Error: ${error.response?.data?.message || error.message}`);
    }
  }

  async setDnsRecord(domain: string, record: DnsRecord): Promise<void> {
    try {
      await this.client.post(`/domains/${domain}/dns-records`, {
        dnsRecord: {
          type: record.type,
          host: record.name,
          data: record.value,
          ttl: record.ttl || 3600,
        },
      });
    } catch (error: any) {
      throw new Error(`Wix DNS Set Error: ${error.response?.data?.message || error.message}`);
    }
  }

  // Purchase is not supported via Wix API
  async purchase(domain: string, contact: DomainContact, years: number): Promise<void> {
    throw new Error('Wix API does not support programmatic domain purchase.');
  }

  /**
   * Specialized Wix Tool: Get the DNS records required to point a domain to Wix
   */
  async getWixSetupInfo(domain: string): Promise<DnsRecord[]> {
    try {
      // In a real scenario, this would call the Wix 'getSetupInfo' or similar endpoint
      // Mocking the standard Wix A and CNAME records for external domains
      return [
        { type: 'A', name: '@', value: '23.236.62.147' }, // Standard Wix IP
        { type: 'CNAME', name: 'www', value: `www.${this.siteId}.wixplex.com` }
      ];
    } catch (error: any) {
      throw new Error(`Wix Setup Info Error: ${error.message}`);
    }
  }

  /**
   * Specialized Wix Tool: Connect an external domain to a Wix site
   */
  async connectExternalDomain(domain: string): Promise<void> {
    try {
      await this.client.post('/connected-domains', {
        connectedDomain: {
          domain,
          siteId: this.siteId,
        },
      });
    } catch (error: any) {
      throw new Error(`Wix Connect Error: ${error.response?.data?.message || error.message}`);
    }
  }
}
