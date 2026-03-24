import axios, { AxiosInstance } from 'axios';
import { parseStringPromise } from 'xml2js';
import { BaseProvider } from './base';
import { DomainSearchResult, DomainInfo, DnsRecord, AccountStatus, DomainContact } from '../types';

export class DynadotProvider extends BaseProvider {
  providerName = 'Dynadot';
  private client: AxiosInstance;
  private apiKey: string;

  constructor(apiKey: string) {
    super();
    this.apiKey = apiKey;
    this.client = axios.create({
      baseURL: 'https://api.dynadot.com/api3.xml',
    });
  }

  private async request(command: string, params: Record<string, any> = {}): Promise<any> {
    const response = await this.client.get('', {
      params: {
        key: this.apiKey,
        command,
        ...params,
      },
    });

    const result = await parseStringPromise(response.data, { explicitArray: false });
    const apiResponse = result.Results;

    if (apiResponse.Status !== '0') {
      throw new Error(`Dynadot Error: ${apiResponse.Error || 'Unknown error'}`);
    }

    return apiResponse;
  }

  async getAccountStatus(): Promise<AccountStatus> {
    try {
      // Dynadot uses 'get_account_balance' command
      const response = await this.request('get_account_balance');
      return {
        provider: this.providerName,
        connected: true,
        balance: parseFloat(response.AccountBalance.Balance),
        currency: response.AccountBalance.Currency || 'USD',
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
    const response = await this.request('search', { domain0: domain });
    const searchResult = response.SearchHeader.SearchResult;
    
    return {
      domain: searchResult.DomainName,
      available: searchResult.Available === 'yes',
      provider: this.providerName,
    };
  }

  async listDomains(): Promise<DomainInfo[]> {
    const response = await this.request('list_domain');
    const domains = response.ListDomainHeader.DomainDetails;
    const domainList = Array.isArray(domains) ? domains : [domains];

    return domainList.map((d: any) => ({
      domain: d.DomainName,
      registrar: this.providerName,
      expiresAt: d.Expiration,
      autoRenew: d.RenewOption === 'auto',
    }));
  }

  async getDnsRecords(domain: string): Promise<DnsRecord[]> {
    const response = await this.request('get_dns', { domain });
    const dnsInfo = response.GetDnsHeader;
    const records: DnsRecord[] = [];

    if (dnsInfo.DnsRecord) {
      const dnsRecords = Array.isArray(dnsInfo.DnsRecord) ? dnsInfo.DnsRecord : [dnsInfo.DnsRecord];
      dnsRecords.forEach((r: any) => {
        records.push({
          type: r.RecordType as any,
          name: r.SubDomain || '@',
          value: r.Value,
        });
      });
    }

    return records;
  }

  async setDnsRecord(domain: string, record: DnsRecord): Promise<void> {
    // Dynadot set_dns requires setting all records at once or specific commands
    // For simplicity, we'll use 'set_dns2' which allows setting multiple
    const params: Record<string, string> = { domain };
    params['main_record_type0'] = record.type;
    params['main_record_value0'] = record.value;
    
    await this.request('set_dns2', params);
  }

  async purchase(domain: string, contact: DomainContact, years: number): Promise<void> {
    // Dynadot registration requires a lot of parameters
    const params = {
      domain,
      duration: years,
      ...this.mapContact(contact),
    };

    await this.request('register', params);
  }

  private mapContact(contact: DomainContact) {
    return {
      first_name: contact.firstName,
      last_name: contact.lastName,
      email: contact.email,
      phone: contact.phone,
      address1: contact.address1,
      city: contact.city,
      state: contact.state,
      zip_code: contact.postalCode,
      country: contact.country,
    };
  }
}
