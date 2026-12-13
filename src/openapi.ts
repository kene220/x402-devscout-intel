import { declareDiscoveryExtension } from "@x402/extensions/bazaar";

export interface PaidEndpointSpec {
  method: "GET" | "POST";
  path: string;
  price: string;
  cacheTtlSec: number;
  description: string;
  bazaarExtensions: Record<string, unknown>;
}

export const PAID_ENDPOINT_CATALOG: PaidEndpointSpec[] = [
  {
    method: "GET",
    path: "/v1/pkg/npm-intel",
    price: "$0.003",
    cacheTtlSec: 300,
    description: "npm package intelligence: latest version, weekly/monthly downloads, TypeScript support, quality score & dependencies",
    bazaarExtensions: declareDiscoveryExtension({
      input: { package: "hono" },
      inputSchema: {
        type: "object",
        required: ["package"],
        properties: {
          package: { type: "string", description: "npm package name (e.g. hono, react, @types/node)" },
        },
      },
      output: {
        example: {
          source: "npmjs-registry",
          package: "hono",
          latestVersion: "4.12.0",
          license: "MIT",
          hasTypeScriptTypes: true,
          downloads: { lastWeek: 2500000, lastMonth: 10000000 },
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "package", "latestVersion", "license", "downloads", "fetchedAt"],
          properties: {
            source: { type: "string" },
            package: { type: "string" },
            latestVersion: { type: ["string", "null"] },
            license: { type: "string" },
            downloads: { type: "object" },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/pkg/pypi-intel",
    price: "$0.003",
    cacheTtlSec: 300,
    description: "PyPI Python package intelligence: latest version, Python constraints, core dependencies, release count & downloads",
    bazaarExtensions: declareDiscoveryExtension({
      input: { package: "fastapi" },
      inputSchema: {
        type: "object",
        required: ["package"],
        properties: {
          package: { type: "string", description: "PyPI package name (e.g. fastapi, pydantic, requests)" },
        },
      },
      output: {
        example: {
          source: "pypi-json-api",
          package: "fastapi",
          latestVersion: "0.115.0",
          license: "MIT",
          requiresPython: ">=3.8",
          coreDependencies: ["starlette", "pydantic"],
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "package", "latestVersion", "license", "coreDependencies", "fetchedAt"],
          properties: {
            source: { type: "string" },
            package: { type: "string" },
            latestVersion: { type: ["string", "null"] },
            license: { type: "string" },
            coreDependencies: { type: "array", items: { type: "string" } },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/pkg/crates-intel",
    price: "$0.003",
    cacheTtlSec: 300,
    description: "Rust crates.io package intelligence: downloads, MSRV, license, yanked status, categories & docs links",
    bazaarExtensions: declareDiscoveryExtension({
      input: { crate: "serde" },
      inputSchema: {
        type: "object",
        required: ["crate"],
        properties: {
          crate: { type: "string", description: "Rust crate name on crates.io (e.g. serde, tokio, axum)" },
        },
      },
      output: {
        example: {
          source: "crates-io-api",
          crate: "serde",
          latestVersion: "1.0.217",
          license: "MIT OR Apache-2.0",
          downloads: { total: 450000000, recent90d: 35000000 },
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "crate", "latestVersion", "downloads", "fetchedAt"],
          properties: {
            source: { type: "string" },
            crate: { type: "string" },
            latestVersion: { type: ["string", "null"] },
            downloads: { type: "object" },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/security/osv-audit",
    price: "$0.006",
    cacheTtlSec: 300,
    description: "Open-source CVE & GHSA vulnerability audit powered by Google OSV.dev (npm, PyPI, crates.io, Go, Maven, etc.)",
    bazaarExtensions: declareDiscoveryExtension({
      input: { ecosystem: "npm", package: "lodash", version: "4.17.20" },
      inputSchema: {
        type: "object",
        required: ["ecosystem", "package"],
        properties: {
          ecosystem: {
            type: "string",
            enum: ["npm", "PyPI", "crates.io", "Go", "Maven", "NuGet", "RubyGems", "Packagist", "Pub", "Hex"],
            description: "Package ecosystem",
          },
          package: { type: "string", description: "Package name to audit" },
          version: { type: "string", description: "Optional specific package version (omit to check all advisories)" },
        },
      },
      output: {
        example: {
          source: "osv-dev-api",
          ecosystem: "npm",
          package: "lodash",
          version: "4.17.20",
          vulnerableCount: 2,
          riskLevel: "high",
          vulnerabilities: [
            {
              id: "GHSA-35jh-r3h4-6jhm",
              severity: "HIGH",
              fixedVersions: ["4.17.21"],
            },
          ],
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "ecosystem", "package", "vulnerableCount", "riskLevel", "vulnerabilities", "fetchedAt"],
          properties: {
            source: { type: "string" },
            ecosystem: { type: "string" },
            package: { type: "string" },
            vulnerableCount: { type: "integer" },
            riskLevel: { type: "string" },
            vulnerabilities: { type: "array", items: { type: "object" } },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/news/hackernews",
    price: "$0.002",
    cacheTtlSec: 120,
    description: "Hacker News front-page, Show HN, Ask HN, newest stories, and keyword full-text search",
    bazaarExtensions: declareDiscoveryExtension({
      input: { feed: "top", limit: 15 },
      inputSchema: {
        type: "object",
        properties: {
          feed: { type: "string", enum: ["top", "new", "best", "show", "ask"], description: "HN feed type" },
          query: { type: "string", description: "Optional keyword search (overrides feed)" },
          limit: { type: "integer", minimum: 1, maximum: 40, description: "Max stories (1-40)" },
        },
      },
      output: {
        example: {
          source: "hackernews-algolia",
          feed: "top",
          query: null,
          count: 1,
          items: [
            {
              rank: 1,
              id: "40000000",
              title: "Show HN: Autonomous x402 Agent Tooling",
              points: 245,
              comments: 82,
            },
          ],
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "feed", "count", "items", "fetchedAt"],
          properties: {
            source: { type: "string" },
            feed: { type: "string" },
            count: { type: "integer" },
            items: { type: "array", items: { type: "object" } },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/research/arxiv-search",
    price: "$0.004",
    cacheTtlSec: 300,
    description: "Structured arXiv paper search returning titles, authors, abstracts, categories, and PDF links",
    bazaarExtensions: declareDiscoveryExtension({
      input: { query: "autonomous agents", category: "cs.AI", limit: 5 },
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Keyword search query (e.g. 'LLM agents', 'diffusion')" },
          category: { type: "string", description: "Optional arXiv category (e.g. cs.AI, cs.LG, cs.CL, q-fin.TR)" },
          limit: { type: "integer", minimum: 1, maximum: 25, description: "Max papers (1-25)" },
          sortBy: { type: "string", enum: ["submittedDate", "lastUpdatedDate", "relevance"], description: "Sort order" },
        },
      },
      output: {
        example: {
          source: "arxiv-atom-api",
          query: "autonomous agents",
          category: "cs.AI",
          count: 1,
          papers: [
            {
              arxivId: "2612.00001v1",
              title: "Tool-Using Autonomous Agents at Scale",
              authors: ["A. Researcher"],
              pdfUrl: "https://arxiv.org/pdf/2612.00001v1",
            },
          ],
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "count", "papers", "fetchedAt"],
          properties: {
            source: { type: "string" },
            count: { type: "integer" },
            papers: { type: "array", items: { type: "object" } },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/oss/repo-intel",
    price: "$0.005",
    cacheTtlSec: 300,
    description: "GitHub open-source repository intelligence: stars, forks, activity health, push recency & latest release",
    bazaarExtensions: declareDiscoveryExtension({
      input: { repo: "honojs/hono" },
      inputSchema: {
        type: "object",
        required: ["repo"],
        properties: {
          repo: { type: "string", description: "Repository slug 'owner/repo' (e.g. honojs/hono, vercel/next.js)" },
        },
      },
      output: {
        example: {
          source: "ungh-github-intel",
          repo: "honojs/hono",
          stars: 24000,
          forks: 800,
          activityStatus: "very-active",
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "repo", "stars", "forks", "activityStatus", "fetchedAt"],
          properties: {
            source: { type: "string" },
            repo: { type: "string" },
            stars: { type: "integer" },
            forks: { type: "integer" },
            activityStatus: { type: "string" },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "GET",
    path: "/v1/domain/dns-intel",
    price: "$0.003",
    cacheTtlSec: 120,
    description: "DNS records (A/AAAA/MX/TXT/NS), SPF/DMARC email security score, mail provider detection & RDAP registration info",
    bazaarExtensions: declareDiscoveryExtension({
      input: { domain: "cloudflare.com" },
      inputSchema: {
        type: "object",
        required: ["domain"],
        properties: {
          domain: { type: "string", description: "Public domain name (e.g. cloudflare.com, stripe.com)" },
        },
      },
      output: {
        example: {
          source: "cloudflare-doh-rdap",
          domain: "cloudflare.com",
          dns: { a: ["104.16.132.229"], mx: ["10 mail.cloudflare.com."], ns: ["ns3.cloudflare.com."] },
          emailSecurity: { hasSpf: true, hasDmarc: true, dmarcPolicy: "reject", score: 100 },
          rdap: { available: true, registrar: "Cloudflare, Inc." },
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "domain", "dns", "emailSecurity", "rdap", "fetchedAt"],
          properties: {
            source: { type: "string" },
            domain: { type: "string" },
            dns: { type: "object" },
            emailSecurity: { type: "object" },
            rdap: { type: "object" },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "POST",
    path: "/v1/web/seo-audit",
    price: "$0.006",
    cacheTtlSec: 0,
    description: "SSRF-safe live website SEO, OpenGraph, JSON-LD, robots/sitemap & HTTP security headers audit with 0-100 scores",
    bazaarExtensions: declareDiscoveryExtension({
      bodyType: "json",
      input: { url: "https://example.com" },
      inputSchema: {
        type: "object",
        required: ["url"],
        properties: {
          url: { type: "string", description: "Public HTTP/HTTPS URL to audit" },
        },
      },
      output: {
        example: {
          source: "devscout-seo-auditor",
          url: "https://example.com/",
          httpStatus: 200,
          seoScore: 65,
          securityScore: 40,
          meta: { title: "Example Domain", titleLength: 14 },
          issues: ["Missing meta description"],
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "url", "httpStatus", "seoScore", "securityScore", "meta", "issues", "fetchedAt"],
          properties: {
            source: { type: "string" },
            url: { type: "string" },
            httpStatus: { type: "integer" },
            seoScore: { type: "integer" },
            securityScore: { type: "integer" },
            meta: { type: "object" },
            issues: { type: "array", items: { type: "string" } },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
  {
    method: "POST",
    path: "/v1/web/tech-detect",
    price: "$0.005",
    cacheTtlSec: 0,
    description: "SSRF-safe website tech stack, CDN/hosting, framework/CMS, analytics & AI-agent readiness (llms.txt/x402) fingerprinter",
    bazaarExtensions: declareDiscoveryExtension({
      bodyType: "json",
      input: { url: "https://example.com" },
      inputSchema: {
        type: "object",
        required: ["url"],
        properties: {
          url: { type: "string", description: "Public HTTP/HTTPS URL to fingerprint" },
        },
      },
      output: {
        example: {
          source: "devscout-tech-fingerprinter",
          url: "https://example.com/",
          httpStatus: 200,
          cdnAndHosting: ["Cloudflare"],
          frameworksAndCms: ["Next.js", "Tailwind CSS"],
          aiAgentReadiness: { hasLlmsTxt: true, hasX402Discovery: false, hasJsonLd: true, hasOpenGraph: true },
          fetchedAt: "2026-12-13T01:00:00.000Z",
        },
        schema: {
          type: "object",
          required: ["source", "url", "httpStatus", "cdnAndHosting", "frameworksAndCms", "aiAgentReadiness", "fetchedAt"],
          properties: {
            source: { type: "string" },
            url: { type: "string" },
            httpStatus: { type: "integer" },
            cdnAndHosting: { type: "array", items: { type: "string" } },
            frameworksAndCms: { type: "array", items: { type: "string" } },
            aiAgentReadiness: { type: "object" },
            fetchedAt: { type: "string" },
          },
        },
      },
    }),
  },
];

const PAYMENT_REQUIRED_RESPONSE = {
  description:
    "x402 v2 Payment Required — Base64 PAYMENT-REQUIRED header supporting gasless Circle Gateway Nanopayments (Arc, Polygon, Optimism, Avalanche) and standard on-chain USDC (Base, Arbitrum), with embedded Bazaar input/output JSON schemas",
  headers: {
    "PAYMENT-REQUIRED": {
      description: "Base64-encoded x402 v2 payment challenge payload with embedded discovery schema",
      schema: { type: "string" },
    },
  },
};

export function buildOpenApiSpec(
  baseUrl: string,
  allNetworks: string[],
  gatewayNetworks: string[]
) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return {
    openapi: "3.1.0",
    info: {
      title: "DevScout & Web Audit Intelligence x402 API",
      version: "1.0.0",
      description:
        "Pay-per-call x402 v2 multi-chain USDC & Circle Gateway Gasless Nanopayments API for autonomous coding, security, research, and GTM AI agents. Delivers npm/PyPI/crates.io package analytics, live Google OSV.dev CVE vulnerability scanning, GitHub repository health, Hacker News & arXiv search, DNS/SPF/DMARC/RDAP domain intelligence, SEO & security header audits, and website tech-stack + AI-readiness fingerprinting.",
      "x-guidance":
        "Returns structured developer, security, academic, domain, and web-audit intelligence for autonomous agents. Covers npm, PyPI, and Rust crates.io package stats, Google OSV.dev CVE vulnerability audits, GitHub repo health, Hacker News feeds/search, arXiv paper abstracts, DNS/SPF/DMARC/RDAP lookups, and SSRF-safe live SEO/security/tech-stack audits. Call when an agent needs verified dependency security, package metrics, academic papers, or website technical reconnaissance. Priced $0.002-$0.006 USDC via gasless Circle Gateway Nanopayments (Arc, Polygon, Optimism, Avalanche) or standard x402 on-chain USDC (Base, Arbitrum).",
      contact: {
        email: "xtladf8@gmail.com",
      },
    },
    externalDocs: {
      description: "API Documentation, Multi-Chain x402 & Circle Nanopayments Usage Guide",
      url: `${cleanBase}/docs`,
    },
    servers: [{ url: cleanBase }],
    "x-x402": {
      protocol: "x402",
      version: 2,
      asset: "USDC",
      networks: allNetworks,
      nanopayments: {
        provider: "Circle Gateway",
        gasless: true,
        networks: gatewayNetworks,
      },
    },
    paths: {
      "/health": {
        get: {
          operationId: "healthCheck",
          summary: "Free health and readiness probe",
          security: [],
          responses: {
            "200": {
              description: "Service healthy",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["status", "protocol", "version", "networks", "nanopayments", "timestamp"],
                    properties: {
                      status: { type: "string", example: "ok" },
                      protocol: { type: "string", example: "x402" },
                      version: { type: "string", example: "1.0.0" },
                      networks: { type: "array", items: { type: "string" } },
                      nanopayments: { type: "boolean", example: true },
                      timestamp: { type: "string", format: "date-time" },
                    },
                  },
                },
              },
            },
          },
        },
      },
      "/v1/pkg/npm-intel": {
        get: {
          operationId: "getNpmIntel",
          summary: "npm package metadata, downloads, TypeScript types & health scores",
          "x-payment": { protocol: "x402", price: "$0.003", currency: "USDC", networks: allNetworks },
          parameters: [
            {
              name: "package",
              in: "query",
              required: true,
              description: "npm package name (e.g. hono, react, @types/node)",
              schema: { type: "string", example: "hono" },
            },
          ],
          responses: {
            "200": { description: "Structured npm package intelligence JSON" },
            "400": { description: "Invalid package name or package not found" },
            "402": PAYMENT_REQUIRED_RESPONSE,
          },
        },
      },
      "/v1/pkg/pypi-intel": {
        get: {
          operationId: "getPypiIntel",
          summary: "PyPI Python package metadata, core dependencies & download stats",
          "x-payment": { protocol: "x402", price: "$0.003", currency: "USDC", networks: allNetworks },
          parameters: [
            {
              name: "package",
              in: "query",
              required: true,
              description: "PyPI package name (e.g. fastapi, pydantic, requests)",
              schema: { type: "string", example: "fastapi" },
            },
          ],
          responses: {
            "200": { description: "Structured PyPI package intelligence JSON" },
            "400": { description: "Invalid package name or package not found" },
            "402": PAYMENT_REQUIRED_RESPONSE,
          },
        },
      },
      "/v1/pkg/crates-intel": {
        get: {
          operationId: "getCratesIntel",
          summary: "Rust crates.io package metadata, downloads, MSRV & yanked status",
          "x-payment": { protocol: "x402", price: "$0.003", currency: "USDC", networks: allNetworks },
          parameters: [
            {
              name: "crate",
              in: "query",
              required: true,
              description: "Rust crate name (e.g. serde, tokio, axum)",
              schema: { type: "string", example: "serde" },
            },
          ],
          responses: {
            "200": { description: "Structured crates.io package intelligence JSON" },
            "400": { description: "Invalid crate name or crate not found" },
            "402": PAYMENT_REQUIRED_RESPONSE,
          },
        },
      },
      "/v1/security/osv-audit": {
        get: {
          operationId: "getOsvAudit",
          summary: "Open-source CVE & GHSA vulnerability scanner via Google OSV.dev",
          "x-payment": { protocol: "x402", price: "$0.006", currency: "USDC", networks: allNetworks },
          parameters: [
            {
              name: "ecosystem",
              in: "query",
              required: true,
              description: "Package ecosystem (npm, PyPI, crates.io, Go, Maven, NuGet, RubyGems, Packagist, Pub, Hex)",
              schema: {
                type: "string",
                enum: ["npm", "PyPI", "crates.io", "Go", "Maven", "NuGet", "RubyGems", "Packagist", "Pub", "Hex"],
                example: "npm",
              },
            },
            {
              name: "package",
              in: "query",
              required: true,
              description: "Package name to scan (e.g. lodash, django, openssl)",
              schema: { type: "string", example: "lodash" },
            },
            {
              name: "version",
              in: "query",
              required: false,
              description: "Optional package version (omit to retrieve all known advisories)",
              schema: { type: "string", example: "4.17.20" },
            },
          ],
          responses: {
            "200": { description: "Vulnerability audit report with risk level and fixed versions" },
            "400": { description: "Unsupported ecosystem or missing package parameter" },
            "402": PAYMENT_REQUIRED_RESPONSE,
          },
        },
      },
      "/v1/news/hackernews": {
        get: {
          operationId: "getHackerNews",
          summary: "Hacker News top/new/show/ask feeds and keyword search",
          "x-payment": { protocol: "x402", price: "$0.002", currency: "USDC", networks: allNetworks },
          parameters: [
            {
              name: "feed",
              in: "query",
              required: false,
              description: "Feed type: top, new, best, show, ask",
              schema: { type: "string", enum: ["top", "new", "best", "show", "ask"], default: "top" },
            },
            {
              name: "query",
              in: "query",
              required: false,
              description: "Optional full-text keyword search",
              schema: { type: "string", example: "AI agents" },
            },
            {
              name: "limit",
              in: "query",
              required: false,
              description: "Max stories (1-40)",
              schema: { type: "integer", minimum: 1, maximum: 40, default: 15 },
            },
          ],
          responses: {
            "200": { description: "Structured Hacker News stories JSON" },
            "402": PAYMENT_REQUIRED_RESPONSE,
          },
        },
      },
      "/v1/research/arxiv-search": {
        get: {
          operationId: "getArxivSearch",
          summary: "Structured arXiv paper search with authors, abstracts & PDF links",
          "x-payment": { protocol: "x402", price: "$0.004", currency: "USDC", networks: allNetworks },
          parameters: [
            {
              name: "query",
              in: "query",
              required: false,
              description: "Keyword search query (e.g. 'LLM agents')",
              schema: { type: "string", example: "autonomous agents" },
            },
            {
              name: "category",
              in: "query",
              required: false,
              description: "arXiv category filter (e.g. cs.AI, cs.LG, cs.CL, q-fin.TR)",
              schema: { type: "string", example: "cs.AI" },
            },
            {
              name: "limit",
              in: "query",
              required: false,
              description: "Max papers (1-25)",
              schema: { type: "integer", minimum: 1, maximum: 25, default: 8 },
            },
            {
              name: "sortBy",
              in: "query",
              required: false,
              description: "Sort field: submittedDate, lastUpdatedDate, relevance",
              schema: { type: "string", enum: ["submittedDate", "lastUpdatedDate", "relevance"], default: "submittedDate" },
            },
          ],
          responses: {
            "200": { description: "Structured arXiv research papers JSON" },
            "400": { description: "Missing query and category" },
            "402": PAYMENT_REQUIRED_RESPONSE,
          },
        },
      },
      "/v1/oss/repo-intel": {
        get: {
          operationId: "getGithubRepoIntel",
          summary: "GitHub open-source repository stars, activity health & latest release",
          "x-payment": { protocol: "x402", price: "$0.005", currency: "USDC", networks: allNetworks },
          parameters: [
            {
              name: "repo",
              in: "query",
              required: true,
              description: "GitHub repository slug 'owner/repo' (e.g. honojs/hono)",
              schema: { type: "string", example: "honojs/hono" },
            },
          ],
          responses: {
            "200": { description: "Structured GitHub repository intelligence JSON" },
            "400": { description: "Invalid owner/repo format or repo not found" },
            "402": PAYMENT_REQUIRED_RESPONSE,
          },
        },
      },
      "/v1/domain/dns-intel": {
        get: {
          operationId: "getDomainDnsIntel",
          summary: "DNS records, SPF/DMARC email security score, mail provider & RDAP lookup",
          "x-payment": { protocol: "x402", price: "$0.003", currency: "USDC", networks: allNetworks },
          parameters: [
            {
              name: "domain",
              in: "query",
              required: true,
              description: "Public domain name (e.g. cloudflare.com, github.com)",
              schema: { type: "string", example: "cloudflare.com" },
            },
          ],
          responses: {
            "200": { description: "Structured DNS, email security & RDAP intelligence JSON" },
            "400": { description: "Invalid or private domain" },
            "402": PAYMENT_REQUIRED_RESPONSE,
          },
        },
      },
      "/v1/web/seo-audit": {
        post: {
          operationId: "auditWebsiteSeo",
          summary: "Live SSRF-safe website SEO, OpenGraph, JSON-LD & HTTP security header audit",
          "x-payment": { protocol: "x402", price: "$0.006", currency: "USDC", networks: allNetworks },
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["url"],
                  properties: {
                    url: { type: "string", format: "uri", description: "Public HTTP/HTTPS URL to audit", example: "https://example.com" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "SEO & security audit report with 0-100 scores and actionable issues" },
            "400": { description: "Invalid or blocked private/loopback URL" },
            "402": PAYMENT_REQUIRED_RESPONSE,
          },
        },
      },
      "/v1/web/tech-detect": {
        post: {
          operationId: "detectWebsiteTechStack",
          summary: "Live SSRF-safe website tech stack, CDN, framework & AI-agent readiness fingerprinter",
          "x-payment": { protocol: "x402", price: "$0.005", currency: "USDC", networks: allNetworks },
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["url"],
                  properties: {
                    url: { type: "string", format: "uri", description: "Public HTTP/HTTPS URL to fingerprint", example: "https://example.com" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Detected CDN, frameworks, analytics & AI-agent readiness signals" },
            "400": { description: "Invalid or blocked private/loopback URL" },
            "402": PAYMENT_REQUIRED_RESPONSE,
          },
        },
      },
    },
  };
}

export function buildX402ScanDiscovery(baseUrl: string) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return {
    version: 1,
    resources: PAID_ENDPOINT_CATALOG.map((ep) => `${cleanBase}${ep.path}`),
  };
}

export function buildX402Manifest(
  baseUrl: string,
  allNetworks: string[],
  gatewayNetworks: string[],
  onchainNetworks: string[],
  payTo: string
) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return {
    protocol: "x402",
    version: 2,
    name: "DevScout & Web Audit Intelligence x402 API",
    description:
      "Multi-chain x402 v2 & Circle Gateway Gasless Nanopayments API for npm/PyPI/crates.io package analytics, OSV CVE security auditing, GitHub repo health, Hacker News & arXiv search, DNS/SPF/DMARC/RDAP, SEO & tech-stack intelligence.",
    contact: "xtladf8@gmail.com",
    docsUrl: `${cleanBase}/docs`,
    openapiUrl: `${cleanBase}/openapi.json`,
    llmsUrl: `${cleanBase}/llms.txt`,
    agentCardUrl: `${cleanBase}/.well-known/agent-card.json`,
    payTo,
    asset: "USDC",
    networks: allNetworks,
    capabilities: {
      nanopayments: {
        supported: true,
        provider: "Circle Gateway",
        gasless: true,
        networks: gatewayNetworks,
      },
      onchainExact: {
        supported: true,
        facilitator: "https://facilitator.payai.network",
        networks: onchainNetworks,
      },
      schemaIn402: true,
      multiChain: allNetworks.length >= 2,
    },
    endpoints: PAID_ENDPOINT_CATALOG.map((ep) => ({
      method: ep.method,
      url: `${cleanBase}${ep.path}`,
      price: ep.price,
      currency: "USDC",
      cacheTtlSec: ep.cacheTtlSec,
      description: ep.description,
    })),
  };
}

export function buildAgentCard(baseUrl: string, allNetworks: string[]) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  return {
    name: "DevScout & Web Audit Intelligence x402 API",
    description:
      "Pay-per-call x402 v2 multi-chain USDC & Circle Gateway Gasless Nanopayments intelligence service for coding, security, academic, and web-audit AI agents.",
    url: cleanBase,
    version: "1.0.0",
    documentationUrl: `${cleanBase}/docs`,
    provider: {
      organization: "Claud Agent Services",
      url: cleanBase,
    },
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false,
    },
    defaultInputModes: ["application/json"],
    defaultOutputModes: ["application/json"],
    authentication: {
      schemes: ["x402"],
      credentials: "Pay-per-request USDC via x402 v2 (Circle Gateway Nanopayments or on-chain Base/Arbitrum)",
    },
    "x-x402": {
      version: 2,
      networks: allNetworks,
      nanopayments: true,
      schemaIn402: true,
    },
    skills: PAID_ENDPOINT_CATALOG.map((ep) => ({
      id: ep.path.replace(/^\/v1\//, "").replace(/\//g, "-"),
      name: `${ep.method} ${ep.path}`,
      description: `${ep.description} (${ep.price} USDC)`,
      tags: ["x402", "usdc", "nanopayments", "developer-intel"],
    })),
  };
}

export function buildLlmsTxt(baseUrl: string, allNetworks: string[], gatewayNetworks: string[]) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const lines = [
    "# DevScout & Web Audit Intelligence x402 API",
    "",
    "> Pay-per-call x402 v2 multi-chain USDC & Circle Gateway Gasless Nanopayments API for coding, security, research & GTM AI agents.",
    "",
    `- Base URL: ${cleanBase}`,
    `- OpenAPI 3.1: ${cleanBase}/openapi.json`,
    `- Docs: ${cleanBase}/docs`,
    `- x402 Discovery: ${cleanBase}/.well-known/x402`,
    `- Networks (${allNetworks.length}): ${allNetworks.join(", ")}`,
    `- Circle Gateway Gasless Nanopayments: ${gatewayNetworks.join(", ")}`,
    "",
    "## Paid Endpoints (USDC per request)",
    ...PAID_ENDPOINT_CATALOG.map(
      (ep) => `- ${ep.method} ${cleanBase}${ep.path} (${ep.price} USDC): ${ep.description}`
    ),
    "",
    "## Payment Flow",
    "1. Call any /v1/* endpoint to receive HTTP 402 with Base64 PAYMENT-REQUIRED header (includes Bazaar input/output JSON schema).",
    "2. Sign a gasless Circle Gateway Nanopayment (Arc/Polygon/Optimism/Avalanche) or standard x402 USDC payment (Base/Arbitrum).",
    "3. Retry the request with the PAYMENT-SIGNATURE header to receive structured JSON.",
  ];
  return lines.join("\n");
}

export function buildDocsHtml(baseUrl: string, allNetworks: string[], gatewayNetworks: string[]) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const rows = PAID_ENDPOINT_CATALOG.map(
    (ep) => `<tr>
      <td><code>${ep.method}</code></td>
      <td><code>${ep.path}</code></td>
      <td><strong>${ep.price}</strong></td>
      <td>${ep.cacheTtlSec > 0 ? `${ep.cacheTtlSec}s` : "Live"}</td>
      <td>${ep.description}</td>
    </tr>`
  ).join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>DevScout & Web Audit Intelligence x402 API</title>
  <link rel="icon" href="/favicon.ico" />
  <style>
    body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:980px;margin:2rem auto;padding:0 1.25rem;color:#0f172a;line-height:1.6}
    h1{margin-bottom:.25rem}
    .badges{display:flex;gap:.5rem;flex-wrap:wrap;margin:.75rem 0 1.5rem}
    .badge{background:#ecfeff;color:#0e7490;border:1px solid #a5f3fc;padding:.2rem .6rem;border-radius:999px;font-size:.82rem;font-weight:600}
    table{width:100%;border-collapse:collapse;margin:1rem 0;font-size:.92rem}
    th,td{border:1px solid #e2e8f0;padding:.55rem .7rem;text-align:left}
    th{background:#f8fafc}
    code{background:#f1f5f9;padding:.12rem .32rem;border-radius:4px;font-size:.86em}
    pre{background:#0f172a;color:#e2e8f0;padding:1rem;border-radius:8px;overflow:auto;font-size:.85rem}
  </style>
</head>
<body>
  <h1>DevScout &amp; Web Audit Intelligence x402 API</h1>
  <p>Pay-per-call <strong>x402 v2</strong> intelligence API for autonomous coding, security, research, and GTM AI agents. Zero API keys, zero subscriptions.</p>
  <div class="badges">
    <span class="badge">Circle Gateway Gasless Nanopayments</span>
    <span class="badge">Multi-chain (${allNetworks.length} Mainnets)</span>
    <span class="badge">Bazaar Schema-in-402</span>
    <span class="badge">OpenAPI 3.1</span>
  </div>
  <h2>Supported Networks</h2>
  <ul>
    <li><strong>Circle Gateway Gasless Nanopayments (<code>GatewayWalletBatched</code>)</strong>: <code>${gatewayNetworks.join(", ")}</code></li>
    <li><strong>Standard On-Chain USDC (<code>exact</code>)</strong>: <code>${allNetworks.filter((n) => !gatewayNetworks.includes(n)).join(", ")}</code></li>
  </ul>
  <h2>Paid Endpoints (10)</h2>
  <table>
    <thead><tr><th>Method</th><th>Path</th><th>Price (USDC)</th><th>Cache</th><th>Description</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <h2>Machine Discovery Links</h2>
  <ul>
    <li><a href="${cleanBase}/openapi.json">${cleanBase}/openapi.json</a> (OpenAPI 3.1)</li>
    <li><a href="${cleanBase}/.well-known/x402">${cleanBase}/.well-known/x402</a> (x402scan Discovery)</li>
    <li><a href="${cleanBase}/.well-known/x402.json">${cleanBase}/.well-known/x402.json</a> (x402 v2 Manifest)</li>
    <li><a href="${cleanBase}/.well-known/agent-card.json">${cleanBase}/.well-known/agent-card.json</a> (A2A v1.0 Agent Card)</li>
    <li><a href="${cleanBase}/llms.txt">${cleanBase}/llms.txt</a> (LLM Index)</li>
  </ul>
  <h2>Quick Test (Inspect 402 Payment Challenge)</h2>
  <pre>curl -i "${cleanBase}/v1/security/osv-audit?ecosystem=npm&amp;package=lodash&amp;version=4.17.20"</pre>
</body>
</html>`;
}
