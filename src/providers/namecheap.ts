import axios, { AxiosInstance } from 'axios';
import { parseStringPromise } from 'xml2js';
import { BaseProvider } from './base';
import { DomainSearchResult, DomainInfo, DnsRecord, AccountStatus, DomainContact } from '../types';

export class NamecheapProvider extends BaseProvider {
  providerName = 'Namecheap';
  private client: AxiosInstance;
  private apiUser: string;
  private apiKey: string;
  private userName: string;
  private clientIp: string;

  constructor(apiUser: string, apiKey: string, userName: string, clientIp: string, isSandbox = true) {
    super();
    this.apiUser = apiUser;
    this.apiKey = apiKey;
    this.userName = userName;
    this.clientIp = clientIp;

    const baseURL = isSandbox
      ? 'https://api.sandbox.namecheap.com/xml.response'
      : 'https://api.namecheap.com/xml.response';

    this.client = axios.create({ baseURL });
  }

  private async request(command: string, params: Record<string, any> = {}): Promise<any> {
    const response = await this.client.get('', {
      params: {
        ApiUser: this.apiUser,
        ApiKey: this.apiKey,
        UserName: this.userName,
        ClientIp: this.clientIp,
        Command: command,
        ...params,
      },
    });

    const result = await parseStringPromise(response.data, { explicitArray: false });
    
    if (result.ApiResponse.$.Status === 'ERROR') {
      const error = result.ApiResponse.Errors.Error;
      throw new Error(`Namecheap Error: ${typeof error === 'string' ? error : error._ || JSON.stringify(error)}`);
    }

    return result.ApiResponse.CommandResponse;
  }

  async getAccountStatus(): Promise<AccountStatus> {
    try {
      const response = await this.request('namecheap.users.getBalances');
      const balance = response.UserGetBalancesResult.$;
      return {
        provider: this.providerName,
        connected: true,
        balance: parseFloat(balance.AvailableBalance),
        currency: balance.Currency || 'USD',
      };
    } catch (error: any) {
      return {
        provider: this.providerName,
        connected: false,
        error: error.message,
      };
    }
  }

  async search(domain: string): Promise<DomainSearchResult> {
    const response = await this.request('namecheap.domains.check', { DomainList: domain });
    const result = response.DomainCheckResult.$;
    return {
      domain: result.Domain,
      available: result.Available === 'true',
      // Namecheap check API doesn't return price directly, requires namecheap.users.getPricing
      // For simplicity in this phase, we flag availability
      provider: this.providerName,
    };
  }

  async listDomains(): Promise<DomainInfo[]> {
    const response = await this.request('namecheap.domains.getList');
    const domains = response.PagingRetriever.DomainGetListResult.Domain;
    const domainList = Array.isArray(domains) ? domains : [domains];

    return domainList.map((d: any) => ({
      domain: d.$.Name,
      registrar: this.providerName,
      expiresAt: d.$.Expires,
      autoRenew: d.$.IsExpired === 'false',
    }));
  }

  async getDnsRecords(domain: string): Promise<DnsRecord[]> {
    const [sld, tld] = domain.split('.');
    const response = await this.request('namecheap.domains.dns.getHosts', { SLD: sld, TLD: tld });
    const hosts = response.DomainDNSGetHostsResult.host;
    const hostList = Array.isArray(hosts) ? hosts : [hosts];

    return hostList.map((h: any) => ({
      type: h.$.Type,
      name: h.$.Name,
      value: h.$.Address,
      ttl: parseInt(h.$.MXPref) || 3600,
    }));
  }

  async setDnsRecord(domain: string, record: DnsRecord): Promise<void> {
    // Namecheap setHosts is destructive (overwrites all), so we must fetch existing first
    const [sld, tld] = domain.split('.');
    const existing = await this.getDnsRecords(domain);
    
    // Add or update the record
    const updated = existing.filter(r => !(r.type === record.type && r.name === record.name));
    updated.push(record);

    const params: Record<string, string> = { SLD: sld, TLD: tld };
    updated.forEach((r, i) => {
      params[`HostName${i + 1}`] = r.name;
      params[`RecordType${i + 1}`] = r.type;
      params[`Address${i + 1}`] = r.value;
      params[`TTL${i + 1}`] = (r.ttl || 3600).toString();
    });

    await this.request('namecheap.domains.dns.setHosts', params);
  }

  async purchase(domain: string, contact: DomainContact, years: number): Promise<void> {
    const params = {
      DomainName: domain,
      Years: years,
      ...this.mapContact(contact, 'Registrant'),
      ...this.mapContact(contact, 'Tech'),
      ...this.mapContact(contact, 'Admin'),
      ...this.mapContact(contact, 'AuxBilling'),
    };

    await this.request('namecheap.domains.create', params);
  }

  private mapContact(contact: DomainContact, prefix: string) {
    return {
      [`${prefix}FirstName`]: contact.firstName,
      [`${prefix}LastName`]: contact.lastName,
      [`${prefix}Address1`]: contact.address1,
      [`${prefix}City`]: contact.city,
      [`${prefix}StateProvince`]: contact.state,
      [`${prefix}PostalCode`]: contact.postalCode,
      [`${prefix}Country`]: contact.country,
      [`${prefix}Phone`]: contact.phone,
      [`${prefix}EmailAddress`]: contact.email,
    };
  }
}
