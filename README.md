# DevScout & Web Audit Intelligence x402 API (`v1.0.0`)

An **x402 v2** pay-per-request developer, security, academic, domain, and web-audit intelligence API for autonomous AI agents — running globally on Cloudflare Workers.

- **Live Endpoint**: https://x402-devscout-intel.xtladf8.workers.dev
- **Interactive Docs**: https://x402-devscout-intel.xtladf8.workers.dev/docs
- **OpenAPI 3.1 Spec**: https://x402-devscout-intel.xtladf8.workers.dev/openapi.json
- **Capabilities**: ✅ **Nanopayments** (Circle Gateway Gasless) · ✅ **Multi-chain** (6 Mainnets) · ✅ **Schema in 402** (Bazaar Extension)
- **Payout Address (all 6 EVM mainnets)**: `0xEb3fd321635A09e9e86269598edffA4e66997bEc`

---

## Supported Payment Networks (6 Mainnets · Zero API Key Required)

| Mode | Facilitator | Networks (CAIP-2) |
|---|---|---|
| **Circle Gateway Nanopayments** (`GatewayWalletBatched`, $0 Gas) | `https://gateway-api.circle.com` | Arc (`eip155:5042`), Polygon (`eip155:137`), Optimism (`eip155:10`), Avalanche (`eip155:43114`) |
| **Standard x402 On-Chain** (`exact` USDC) | `https://facilitator.payai.network` | Base (`eip155:8453`), Arbitrum One (`eip155:42161`) |

---

## Paid Endpoints (10 · `$0.002` – `$0.006` USDC / call)

| # | Endpoint | Price | Cache | Description |
|---:|---|---:|---:|---|
| 1 | `GET /v1/pkg/npm-intel` | `$0.003` | 300s | npm package metadata, weekly/monthly downloads, TypeScript types & npms health scores |
| 2 | `GET /v1/pkg/pypi-intel` | `$0.003` | 300s | PyPI Python package version, core dependencies, Python constraints & download stats |
| 3 | `GET /v1/pkg/crates-intel` | `$0.003` | 300s | Rust crates.io downloads, MSRV, license, yanked status & docs links |
| 4 | `GET /v1/security/osv-audit` | `$0.006` | 300s | Live Google OSV.dev CVE/GHSA vulnerability scanner across 10 package ecosystems |
| 5 | `GET /v1/news/hackernews` | `$0.002` | 120s | Hacker News top/new/show/ask feeds & Algolia keyword search |
| 6 | `GET /v1/research/arxiv-search` | `$0.004` | 300s | Structured arXiv paper search returning titles, authors, abstracts & PDF links |
| 7 | `GET /v1/oss/repo-intel` | `$0.005` | 300s | GitHub open-source repository stars, forks, activity health & latest release |
| 8 | `GET /v1/domain/dns-intel` | `$0.003` | 120s | DNS records (A/AAAA/MX/TXT/NS), SPF/DMARC email security score, mail provider & RDAP |
| 9 | `POST /v1/web/seo-audit` | `$0.006` | Live | SSRF-safe live website SEO, OpenGraph, JSON-LD, robots/sitemap & HTTP security header audit |
| 10 | `POST /v1/web/tech-detect` | `$0.005` | Live | SSRF-safe website CDN, framework/CMS, analytics & AI-agent readiness (`llms.txt`/`x402`) fingerprinter |

---

## Free Agent Discovery Endpoints

- `GET /` — Service overview & pricing catalog
- `GET /docs` — Human- & agent-readable documentation
- `GET /openapi.json` — OpenAPI 3.1 specification (with `x-guidance`, `contact`, `externalDocs`)
- `GET /.well-known/x402` — x402scan fan-out discovery manifest
- `GET /.well-known/x402.json` — Extended x402 v2 manifest
- `GET /.well-known/agent-card.json` — A2A v1.0 Agent Card
- `GET /llms.txt` — LLM index
- `GET /health` — Health probe

---

## MCP Server (Remote Streamable HTTP + Local Stdio)

Connect directly with **zero local install** via the hosted remote MCP endpoint:

```json
{
  "mcpServers": {
    "devscout-intel": {
      "url": "https://x402-devscout-intel.xtladf8.workers.dev/mcp"
    }
  }
}
```

Or run the local stdio MCP wrapper in [`mcp-server/`](./mcp-server/README.md) with automatic Circle Gateway Gasless Nanopayments settlement.

---

## Local Verification & Deployment

```bash
npm install
npm run typecheck
npm run verify
npm run deploy
```

## License

MIT
