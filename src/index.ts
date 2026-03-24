import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ErrorCode,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import dotenv from "dotenv";
import axios from "axios";
import { GodaddyProvider } from "./providers/godaddy";
import { NamecheapProvider } from "./providers/namecheap";
import { DynadotProvider } from "./providers/dynadot";
import { WixProvider } from "./providers/wix";
import { BaseProvider } from "./providers/base";

dotenv.config();

class DomainBrokerServer {
  private server: Server;
  private providers: BaseProvider[] = [];
  private wixProvider?: WixProvider;

  constructor() {
    this.server = new Server(
      {
        name: "multi-domain-mcp",
        version: "1.0.0",
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    this.initializeProviders();
    this.setupHandlers();
  }

  private async initializeProviders() {
    const { 
      GODADDY_API_KEY, GODADDY_API_SECRET, GODADDY_OTE,
      NAMECHEAP_USER, NAMECHEAP_KEY, NAMECHEAP_CLIENT_IP, NAMECHEAP_SANDBOX,
      DYNADOT_API_KEY,
      WIX_API_KEY, WIX_SITE_ID
    } = process.env;

    if (GODADDY_API_KEY && GODADDY_API_SECRET) {
      this.providers.push(new GodaddyProvider(GODADDY_API_KEY, GODADDY_API_SECRET, GODADDY_OTE === "true"));
    }

    if (NAMECHEAP_USER && NAMECHEAP_KEY && NAMECHEAP_CLIENT_IP) {
      this.providers.push(new NamecheapProvider(NAMECHEAP_USER, NAMECHEAP_KEY, NAMECHEAP_USER, NAMECHEAP_CLIENT_IP, NAMECHEAP_SANDBOX !== "false"));
    }

    if (DYNADOT_API_KEY) {
      this.providers.push(new DynadotProvider(DYNADOT_API_KEY));
    }

    if (WIX_API_KEY && WIX_SITE_ID) {
      this.wixProvider = new WixProvider(WIX_API_KEY, WIX_SITE_ID);
      this.providers.push(this.wixProvider);
    }
  }

  private setupHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: "domains_search",
          description: "Search for domain availability across all registrars",
          inputSchema: {
            type: "object",
            properties: {
              domain: { type: "string", description: "The domain name to check" },
            },
            required: ["domain"],
          },
        },
        {
          name: "account_status",
          description: "Check connectivity and balances for all domain providers",
          inputSchema: {
            type: "object",
            properties: {},
          },
        },
        {
          name: "domains_list",
          description: "List all owned domains across all accounts",
          inputSchema: {
            type: "object",
            properties: {},
          },
        },
        {
          name: "get_public_ip",
          description: "Get the current public IP (needed for registrar whitelisting)",
          inputSchema: {
            type: "object",
            properties: {},
          },
        },
        {
          name: "dns_get_records",
          description: "Get DNS records for a specific domain",
          inputSchema: {
            type: "object",
            properties: {
              domain: { type: "string", description: "The domain name (e.g., example.com)" },
            },
            required: ["domain"],
          },
        },
        {
          name: "dns_update_record",
          description: "Update or create a DNS record",
          inputSchema: {
            type: "object",
            properties: {
              domain: { type: "string", description: "The domain name" },
              type: { type: "string", enum: ["A", "AAAA", "CNAME", "MX", "TXT"], description: "Record type" },
              host: { type: "string", description: "Host/Name (e.g., @, www)" },
              value: { type: "string", description: "Record value (e.g., IP address, target domain)" },
              ttl: { type: "number", description: "TTL in seconds", default: 3600 },
              priority: { type: "number", description: "Priority for MX records" },
            },
            required: ["domain", "type", "host", "value"],
          },
        },
        {
          name: "domains_purchase",
          description: "Purchase a domain using the default registrant profile",
          inputSchema: {
            type: "object",
            properties: {
              domain: { type: "string", description: "The domain name to buy" },
              provider: { type: "string", enum: ["GoDaddy", "Namecheap", "Dynadot"], description: "The registrar to use" },
              years: { type: "number", description: "Registration period in years", default: 1 },
            },
            required: ["domain", "provider"],
          },
        },
        {
          name: "wix_connect_domain",
          description: "Connect an external domain to your Wix site and update DNS records automatically",
          inputSchema: {
            type: "object",
            properties: {
              domain: { type: "string", description: "The domain name to connect" },
            },
            required: ["domain"],
          },
        },
      ],
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        switch (name) {
          case "get_public_ip": {
            const response = await axios.get("https://api.ipify.org?format=json");
            return {
              content: [{ type: "text", text: `Your public IP is: ${response.data.ip}` }],
            };
          }

          case "domains_search": {
            const domain = String(args?.domain);
            const results = await Promise.all(
              this.providers.map((p) => p.search(domain).catch(e => ({ domain, available: false, provider: p.providerName, error: e.message })))
            );
            return {
              content: [{ type: "text", text: JSON.stringify(results, null, 2) }],
            };
          }

          case "account_status": {
            const statuses = await Promise.all(
              this.providers.map((p) => p.getAccountStatus())
            );
            return {
              content: [{ type: "text", text: JSON.stringify(statuses, null, 2) }],
            };
          }

          case "domains_list": {
            const domainLists = await Promise.all(
              this.providers.map((p) => p.listDomains().catch(() => []))
            );
            const flatList = domainLists.flat();
            return {
              content: [{ type: "text", text: JSON.stringify(flatList, null, 2) }],
            };
          }

          case "dns_get_records": {
            const domain = String(args?.domain);
            const provider = await this.findProviderForDomain(domain);
            const records = await provider.getDnsRecords(domain);
            return {
              content: [{ type: "text", text: JSON.stringify(records, null, 2) }],
            };
          }

          case "dns_update_record": {
            const { domain, type, host, value, ttl, priority } = args as any;
            const provider = await this.findProviderForDomain(domain);
            await provider.setDnsRecord(domain, { type, name: host, value, ttl, priority });
            return {
              content: [{ type: "text", text: `DNS record updated successfully on ${provider.providerName}` }],
            };
          }

          case "domains_purchase": {
            const { domain, provider: providerName, years } = args as any;
            const provider = this.providers.find(p => p.providerName === providerName);
            if (!provider) throw new Error(`Provider ${providerName} not configured`);

            const contact = this.getRegistrantProfile();
            await provider.purchase(domain, contact, years || 1);
            return {
              content: [{ type: "text", text: `Domain ${domain} purchased successfully on ${providerName}!` }],
            };
          }

          case "wix_connect_domain": {
            const domain = String(args?.domain);
            if (!this.wixProvider) throw new Error("Wix provider not configured");

            // 1. Identify where the domain is registered
            const registrarProvider = await this.findProviderForDomain(domain);
            
            // 2. Get Wix setup info (A/CNAME records)
            const setupRecords = await this.wixProvider.getWixSetupInfo(domain);

            // 3. Update DNS at the registrar
            for (const record of setupRecords) {
              await registrarProvider.setDnsRecord(domain, record);
            }

            // 4. Tell Wix to expect the domain
            await this.wixProvider.connectExternalDomain(domain);

            return {
              content: [{ type: "text", text: `Successfully pointed ${domain} (at ${registrarProvider.providerName}) to Wix and connected it to your site.` }],
            };
          }

          default:
            throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
        }
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error: ${error.message}` }],
          isError: true,
        };
      }
    });
  }

  private async findProviderForDomain(domain: string): Promise<BaseProvider> {
    // 1. Fetch all domains across all providers
    const allDomains = await Promise.all(
      this.providers.map(async (p) => {
        try {
          const list = await p.listDomains();
          return list.map(d => ({ domain: d.domain, provider: p }));
        } catch {
          return [];
        }
      })
    );

    // 2. Find the provider that owns this domain
    const flat = allDomains.flat();
    const entry = flat.find(e => e.domain === domain);

    if (!entry) {
      throw new Error(`Domain ${domain} not found in any of your configured registrar accounts.`);
    }

    return entry.provider;
  }

  private getRegistrantProfile() {
    return {
      firstName: process.env.REGISTRANT_FIRST_NAME || '',
      lastName: process.env.REGISTRANT_LAST_NAME || '',
      email: process.env.REGISTRANT_EMAIL || '',
      phone: process.env.REGISTRANT_PHONE || '',
      address1: process.env.REGISTRANT_ADDRESS || '',
      city: process.env.REGISTRANT_CITY || '',
      state: process.env.REGISTRANT_STATE || '',
      postalCode: process.env.REGISTRANT_POSTAL_CODE || '',
      country: process.env.REGISTRANT_COUNTRY || 'US',
    };
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error("Domain Broker MCP server running on stdio");
  }
}

const server = new DomainBrokerServer();
server.run().catch(console.error);
