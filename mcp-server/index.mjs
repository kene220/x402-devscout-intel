#!/usr/bin/env node
/**
 * DevScout & Web Audit Intelligence — Stdio MCP Server
 *
 * Exposes all 10 paid x402 endpoints + 1 free info tool to Claude Desktop,
 * Cursor, Windsurf, OpenClaw, and any MCP-compatible AI agent.
 */
import readline from "node:readline";

const BASE_URL = (process.env.DEVSCOUT_API_URL || "https://x402-devscout-intel.xtladf8.workers.dev").replace(/\/+$/, "");
const GATEWAY_CHAIN = process.env.CIRCLE_GATEWAY_CHAIN || "polygon";
const PRIVATE_KEY = process.env.CIRCLE_GATEWAY_PRIVATE_KEY || "";

let gatewayClientPromise = null;
async function getGatewayClient() {
  if (!PRIVATE_KEY) return null;
  if (!gatewayClientPromise) {
    gatewayClientPromise = (async () => {
      const { GatewayClient } = await import("@circle-fin/x402-batching/client");
      return new GatewayClient({
        chain: GATEWAY_CHAIN,
        privateKey: PRIVATE_KEY,
      });
    })();
  }
  return gatewayClientPromise;
}

const TOOLS = [
  {
    name: "devscout_service_info",
    description: "Free health check and pricing catalog for DevScout & Web Audit x402 API (10 endpoints, 6 chains, Circle Nanopayments).",
    inputSchema: { type: "object", properties: {} },
    method: "GET",
    path: "/",
    free: true,
  },
  {
    name: "pkg_npm_intel",
    description: "npm package metadata, weekly/monthly downloads, TypeScript types & npms scores ($0.003 USDC).",
    inputSchema: {
      type: "object",
      required: ["package"],
      properties: {
        package: { type: "string", description: "npm package name (e.g. hono, react, @types/node)" },
      },
    },
    method: "GET",
    path: "/v1/pkg/npm-intel",
  },
  {
    name: "pkg_pypi_intel",
    description: "PyPI Python package version, core dependencies & download stats ($0.003 USDC).",
    inputSchema: {
      type: "object",
      required: ["package"],
      properties: {
        package: { type: "string", description: "PyPI package name (e.g. fastapi, pydantic)" },
      },
    },
    method: "GET",
    path: "/v1/pkg/pypi-intel",
  },
  {
    name: "pkg_crates_intel",
    description: "Rust crates.io downloads, MSRV, license & yanked status ($0.003 USDC).",
    inputSchema: {
      type: "object",
      required: ["crate"],
      properties: {
        crate: { type: "string", description: "Rust crate name (e.g. serde, tokio)" },
      },
    },
    method: "GET",
    path: "/v1/pkg/crates-intel",
  },
  {
    name: "security_osv_audit",
    description: "Live Google OSV.dev CVE/GHSA vulnerability audit across npm, PyPI, crates.io, Go, Maven, etc. ($0.006 USDC).",
    inputSchema: {
      type: "object",
      required: ["ecosystem", "package"],
      properties: {
        ecosystem: { type: "string", enum: ["npm", "PyPI", "crates.io", "Go", "Maven", "NuGet", "RubyGems", "Packagist", "Pub", "Hex"] },
        package: { type: "string", description: "Package name" },
        version: { type: "string", description: "Optional version" },
      },
    },
    method: "GET",
    path: "/v1/security/osv-audit",
  },
  {
    name: "news_hackernews",
    description: "Hacker News top/new/show/ask feeds and keyword search ($0.002 USDC).",
    inputSchema: {
      type: "object",
      properties: {
        feed: { type: "string", enum: ["top", "new", "best", "show", "ask"] },
        query: { type: "string", description: "Optional keyword search" },
        limit: { type: "integer", minimum: 1, maximum: 40 },
      },
    },
    method: "GET",
    path: "/v1/news/hackernews",
  },
  {
    name: "research_arxiv_search",
    description: "Structured arXiv paper search returning titles, authors, abstracts & PDF links ($0.004 USDC).",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Keyword query" },
        category: { type: "string", description: "arXiv category (e.g. cs.AI, cs.LG)" },
        limit: { type: "integer", minimum: 1, maximum: 25 },
        sortBy: { type: "string", enum: ["submittedDate", "lastUpdatedDate", "relevance"] },
      },
    },
    method: "GET",
    path: "/v1/research/arxiv-search",
  },
  {
    name: "oss_repo_intel",
    description: "GitHub open-source repository stars, forks, activity health & latest release ($0.005 USDC).",
    inputSchema: {
      type: "object",
      required: ["repo"],
      properties: {
        repo: { type: "string", description: "GitHub slug owner/repo (e.g. honojs/hono)" },
      },
    },
    method: "GET",
    path: "/v1/oss/repo-intel",
  },
  {
    name: "domain_dns_intel",
    description: "DNS records, SPF/DMARC email security score, mail provider & RDAP lookup ($0.003 USDC).",
    inputSchema: {
      type: "object",
      required: ["domain"],
      properties: {
        domain: { type: "string", description: "Public domain name (e.g. cloudflare.com)" },
      },
    },
    method: "GET",
    path: "/v1/domain/dns-intel",
  },
  {
    name: "web_seo_audit",
    description: "SSRF-safe live website SEO, OpenGraph, JSON-LD & HTTP security header audit ($0.006 USDC).",
    inputSchema: {
      type: "object",
      required: ["url"],
      properties: {
        url: { type: "string", description: "Public HTTP/HTTPS URL" },
      },
    },
    method: "POST",
    path: "/v1/web/seo-audit",
  },
  {
    name: "web_tech_detect",
    description: "SSRF-safe website CDN, framework, analytics & AI-agent readiness fingerprinter ($0.005 USDC).",
    inputSchema: {
      type: "object",
      required: ["url"],
      properties: {
        url: { type: "string", description: "Public HTTP/HTTPS URL" },
      },
    },
    method: "POST",
    path: "/v1/web/tech-detect",
  },
];

async function callTool(name, args = {}) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) {
    return { isError: true, content: [{ type: "text", text: `Unknown tool: ${name}` }] };
  }

  let url = `${BASE_URL}${tool.path}`;
  const init = { method: tool.method, headers: { Accept: "application/json" } };

  if (tool.method === "GET") {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(args || {})) {
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        qs.set(k, String(v));
      }
    }
    const queryStr = qs.toString();
    if (queryStr) url += `?${queryStr}`;
  } else {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(args || {});
  }

  if (!tool.free) {
    const client = await getGatewayClient();
    if (client) {
      const paid = await client.pay(url, init);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              { status: paid.status, settledVia: `Circle Gateway (${GATEWAY_CHAIN})`, data: paid.data },
              null,
              2
            ),
          },
        ],
      };
    }
  }

  const res = await fetch(url, init);
  if (res.status === 402) {
    const header = res.headers.get("PAYMENT-REQUIRED");
    const decoded = header ? JSON.parse(Buffer.from(header, "base64").toString("utf8")) : null;
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              status: 402,
              paymentRequired: true,
              hint: "Set CIRCLE_GATEWAY_PRIVATE_KEY (funded on Arc/Polygon/Optimism/Avalanche) for gasless settlement.",
              chains: decoded?.accepts?.map((a) => ({ network: a.network, amount: a.amount, mode: a.extra?.name || "exact" })) ?? [],
              bazaarSchemaAvailable: Boolean(decoded?.extensions?.bazaar),
            },
            null,
            2
          ),
        },
      ],
    };
  }

  const text = await res.text();
  return {
    isError: !res.ok,
    content: [{ type: "text", text }],
  };
}

function writeMsg(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }

  const { id, method, params } = req;
  if (method === "notifications/initialized") return;

  try {
    if (method === "initialize") {
      writeMsg({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "devscout-intel-mcp", version: "1.0.0" },
        },
      });
    } else if (method === "tools/list") {
      writeMsg({
        jsonrpc: "2.0",
        id,
        result: {
          tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
        },
      });
    } else if (method === "tools/call") {
      const result = await callTool(params?.name, params?.arguments);
      writeMsg({ jsonrpc: "2.0", id, result });
    } else if (id !== undefined) {
      writeMsg({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
    }
  } catch (err) {
    if (id !== undefined) {
      writeMsg({
        jsonrpc: "2.0",
        id,
        error: { code: -32603, message: err instanceof Error ? err.message : String(err) },
      });
    }
  }
});
