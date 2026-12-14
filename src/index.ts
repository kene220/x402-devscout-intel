import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { HTTPFacilitatorClient, type FacilitatorClient } from "@x402/core/server";
import { bazaarResourceServerExtension } from "@x402/extensions/bazaar";
import { BatchFacilitatorClient, GatewayEvmScheme } from "@circle-fin/x402-batching/server";
import type { Network } from "@x402/core/types";
import { withEdgeCache } from "./cache.ts";
import { createMcpHandlers } from "./mcp.ts";
import {
  PAID_ENDPOINT_CATALOG,
  buildAgentCard,
  buildDocsHtml,
  buildLlmsTxt,
  buildOpenApiSpec,
  buildX402Manifest,
  buildX402ScanDiscovery,
} from "./openapi.ts";
import {
  ProviderValidationError,
  fetchArxivSearch,
  fetchCratesIntel,
  fetchDomainDnsIntel,
  fetchGithubRepoIntel,
  fetchHackerNews,
  fetchNpmIntel,
  fetchOsvAudit,
  fetchPypiIntel,
  fetchWebSeoAudit,
  fetchWebTechDetect,
} from "./providers.ts";

export interface Bindings {
  X402_GATEWAY_NETWORKS?: string;
  CIRCLE_GATEWAY_URL?: string;
  X402_ONCHAIN_NETWORKS?: string;
  X402_FACILITATOR_URL?: string;
  PAY_TO_ADDRESS?: string;
  SERVICE_PUBLIC_URL?: string;
  SELF_TEST_KEY?: string;
}

const DEFAULT_GATEWAY_NETWORKS: Network[] = [
  "eip155:5042", // Arc Mainnet (Circle Gateway Gasless Nanopayments)
  "eip155:137", // Polygon Mainnet
  "eip155:10", // Optimism Mainnet
  "eip155:43114", // Avalanche C-Chain
];
const DEFAULT_ONCHAIN_NETWORKS: Network[] = [
  "eip155:8453", // Base Mainnet
  "eip155:42161", // Arbitrum One
];
const DEFAULT_GATEWAY_URL = "https://gateway-api.circle.com";
const DEFAULT_FACILITATOR_URL = "https://facilitator.payai.network";
const DEFAULT_PAY_TO = "0xEb3fd321635A09e9e86269598edffA4e66997bEc";

const app = new Hono<{ Bindings: Bindings }>();

app.use(
  "*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type", "PAYMENT-SIGNATURE", "X-PAYMENT", "Authorization", "Mcp-Session-Id", "MCP-Protocol-Version"],
    exposeHeaders: ["PAYMENT-REQUIRED", "PAYMENT-RESPONSE", "X-PAYMENT-RESPONSE", "X-Cache", "Mcp-Session-Id"],
  })
);

function parseNetworks(raw: string | undefined, fallback: Network[]): Network[] {
  const list = (raw || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is Network => s.includes(":"));
  return list.length > 0 ? Array.from(new Set(list)) : fallback;
}

function scopeFacilitator(inner: FacilitatorClient, allowedNetworks: Set<string>): FacilitatorClient {
  return {
    verify: (payload, requirements) => inner.verify(payload, requirements),
    settle: (payload, requirements) => inner.settle(payload, requirements),
    getSupported: async () => {
      const supported = await inner.getSupported();
      return {
        ...supported,
        kinds: supported.kinds.filter((k) => allowedNetworks.has(k.network)),
      };
    },
  };
}

let cachedMiddlewareKey = "";
let cachedMiddleware: ReturnType<typeof paymentMiddleware> | null = null;

function getPaywallMiddleware(env: Bindings) {
  const gatewayUrl = (env.CIRCLE_GATEWAY_URL || DEFAULT_GATEWAY_URL).trim();
  const facilitatorUrl = (env.X402_FACILITATOR_URL || DEFAULT_FACILITATOR_URL).trim();
  const gatewayNetworks = parseNetworks(env.X402_GATEWAY_NETWORKS, DEFAULT_GATEWAY_NETWORKS);
  const onchainNetworks = parseNetworks(env.X402_ONCHAIN_NETWORKS, DEFAULT_ONCHAIN_NETWORKS).filter(
    (n) => !gatewayNetworks.includes(n)
  );
  const payTo = (env.PAY_TO_ADDRESS || DEFAULT_PAY_TO).trim();

  const key = `${gatewayUrl}|${facilitatorUrl}|${gatewayNetworks.join(",")}|${onchainNetworks.join(",")}|${payTo}`;
  if (cachedMiddleware && cachedMiddlewareKey === key) {
    return cachedMiddleware;
  }

  const facilitators: FacilitatorClient[] = [];
  if (gatewayNetworks.length > 0) {
    const circleBatch = new BatchFacilitatorClient({ url: gatewayUrl }) as unknown as FacilitatorClient;
    facilitators.push(scopeFacilitator(circleBatch, new Set(gatewayNetworks)));
  }
  if (onchainNetworks.length > 0) {
    const onchainClient = new HTTPFacilitatorClient({ url: facilitatorUrl });
    facilitators.push(scopeFacilitator(onchainClient, new Set(onchainNetworks)));
  }

  const server = new x402ResourceServer(facilitators);
  server.registerExtension(bazaarResourceServerExtension);

  const gatewayScheme = new GatewayEvmScheme();
  for (const net of gatewayNetworks) {
    server.register(net, gatewayScheme);
  }
  const exactScheme = new ExactEvmScheme();
  for (const net of onchainNetworks) {
    server.register(net, exactScheme);
  }

  const allNetworks = [...gatewayNetworks, ...onchainNetworks];
  const routes: Record<string, any> = {};
  for (const ep of PAID_ENDPOINT_CATALOG) {
    routes[`${ep.method} ${ep.path}`] = {
      accepts: allNetworks.map((net) => ({
        scheme: "exact" as const,
        price: ep.price,
        network: net,
        payTo,
      })),
      description: ep.description,
      mimeType: "application/json",
      extensions: ep.bazaarExtensions,
    };
  }

  cachedMiddlewareKey = key;
  cachedMiddleware = paymentMiddleware(routes, server);
  return cachedMiddleware;
}

function resolveBaseUrl(c: Context<{ Bindings: Bindings }>): string {
  if (c.env?.SERVICE_PUBLIC_URL && c.env.SERVICE_PUBLIC_URL.trim().length > 0) {
    return c.env.SERVICE_PUBLIC_URL.trim().replace(/\/+$/, "");
  }
  const url = new URL(c.req.url);
  return `${url.protocol}//${url.host}`;
}

function getNetworkSummary(env: Bindings) {
  const gatewayNetworks = parseNetworks(env.X402_GATEWAY_NETWORKS, DEFAULT_GATEWAY_NETWORKS);
  const onchainNetworks = parseNetworks(env.X402_ONCHAIN_NETWORKS, DEFAULT_ONCHAIN_NETWORKS).filter(
    (n) => !gatewayNetworks.includes(n)
  );
  return {
    gatewayNetworks,
    onchainNetworks,
    allNetworks: [...gatewayNetworks, ...onchainNetworks],
  };
}

// ============================================================================
// Free Discovery, Icon, Docs & Health Endpoints
// ============================================================================

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#10b981"/><stop offset="100%" stop-color="#0284c7"/></linearGradient></defs><rect width="64" height="64" rx="14" fill="url(#g)"/><path d="M22 22L12 32l10 10M42 22l10 10-10 10M35 16l-6 32" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

app.get("/favicon.ico", (c) => {
  return c.body(FAVICON_SVG, 200, {
    "Content-Type": "image/svg+xml",
    "Cache-Control": "public, max-age=86400",
  });
});

app.get("/favicon.svg", (c) => {
  return c.body(FAVICON_SVG, 200, {
    "Content-Type": "image/svg+xml",
    "Cache-Control": "public, max-age=86400",
  });
});

app.get("/", (c) => {
  const baseUrl = resolveBaseUrl(c);
  const { allNetworks, gatewayNetworks } = getNetworkSummary(c.env);
  return c.json({
    service: "DevScout & Web Audit Intelligence x402 API",
    version: "1.0.0",
    protocol: "x402",
    nanopayments: true,
    schemaIn402: true,
    networks: allNetworks,
    circleGatewayNanopaymentsNetworks: gatewayNetworks,
    docs: {
      html: `${baseUrl}/docs`,
      mcp: `${baseUrl}/mcp`,
      openapi: `${baseUrl}/openapi.json`,
      x402Scan: `${baseUrl}/.well-known/x402`,
      manifest: `${baseUrl}/.well-known/x402.json`,
      agentCard: `${baseUrl}/.well-known/agent-card.json`,
      llms: `${baseUrl}/llms.txt`,
      health: `${baseUrl}/health`,
    },
    endpoints: PAID_ENDPOINT_CATALOG.map((ep) => ({
      method: ep.method,
      path: ep.path,
      price: `${ep.price} USDC`,
      description: ep.description,
    })),
  });
});

app.get("/docs", (c) => {
  const baseUrl = resolveBaseUrl(c);
  const { allNetworks, gatewayNetworks } = getNetworkSummary(c.env);
  return c.html(buildDocsHtml(baseUrl, allNetworks, gatewayNetworks));
});

app.get("/health", (c) => {
  const { allNetworks, gatewayNetworks } = getNetworkSummary(c.env);
  return c.json({
    status: "ok",
    protocol: "x402",
    version: "1.0.0",
    networks: allNetworks,
    nanopayments: gatewayNetworks.length > 0,
    timestamp: new Date().toISOString(),
  });
});

app.get("/openapi.json", (c) => {
  const baseUrl = resolveBaseUrl(c);
  const { allNetworks, gatewayNetworks } = getNetworkSummary(c.env);
  return c.json(buildOpenApiSpec(baseUrl, allNetworks, gatewayNetworks));
});

app.get("/.well-known/x402", (c) => {
  const baseUrl = resolveBaseUrl(c);
  return c.json(buildX402ScanDiscovery(baseUrl));
});

app.get("/.well-known/x402.json", (c) => {
  const baseUrl = resolveBaseUrl(c);
  const { allNetworks, gatewayNetworks, onchainNetworks } = getNetworkSummary(c.env);
  const payTo = (c.env?.PAY_TO_ADDRESS || DEFAULT_PAY_TO).trim();
  return c.json(buildX402Manifest(baseUrl, allNetworks, gatewayNetworks, onchainNetworks, payTo));
});

app.get("/.well-known/402index-verify.txt", (c) =>
  c.text("40cc14fc1a6119c45800da5e3f7b53b75a9f4d752ff95e0d9c96118952ddb02f", 200, { "Content-Type": "text/plain; charset=utf-8" })
);

app.get("/.well-known/agent-card.json", (c) => {
  const baseUrl = resolveBaseUrl(c);
  const { allNetworks } = getNetworkSummary(c.env);
  return c.json(buildAgentCard(baseUrl, allNetworks));
});

app.get("/llms.txt", (c) => {
  const baseUrl = resolveBaseUrl(c);
  const { allNetworks, gatewayNetworks } = getNetworkSummary(c.env);
  return c.text(buildLlmsTxt(baseUrl, allNetworks, gatewayNetworks), 200, {
    "Content-Type": "text/plain; charset=utf-8",
  });
});

const mcpHandlers = createMcpHandlers({
  serverName: "devscout-intel-mcp",
  serverVersion: "1.0.0",
  serviceTitle: "DevScout & Web Audit Intelligence x402 API",
  infoToolName: "devscout_service_info",
  catalog: PAID_ENDPOINT_CATALOG,
  resolveBaseUrl,
  appFetch: (req, env) => app.fetch(req, env),
});

app.get("/mcp", mcpHandlers.handleGetInfo);
app.post("/mcp", mcpHandlers.handlePostRpc);

// ============================================================================
// Secret-Gated Edge Diagnostic Probe (returns 404 unless SELF_TEST_KEY matches)
// ============================================================================

app.get("/_internal/self-test", async (c) => {
  const expectedKey = (c.env?.SELF_TEST_KEY || "").trim();
  const providedKey = (c.req.header("x-self-test-key") || "").trim();
  if (!expectedKey || providedKey !== expectedKey) {
    return c.json({ error: "Not Found" }, 404);
  }

  const tests: Array<{ name: string; fn: () => Promise<unknown> }> = [
    { name: "1_npm_intel", fn: () => fetchNpmIntel("hono") },
    { name: "2_pypi_intel", fn: () => fetchPypiIntel("fastapi") },
    { name: "3_crates_intel", fn: () => fetchCratesIntel("serde") },
    { name: "4_osv_audit", fn: () => fetchOsvAudit("npm", "lodash", "4.17.20") },
    { name: "5_hackernews", fn: () => fetchHackerNews("top", "", 3) },
    { name: "6_arxiv_search", fn: () => fetchArxivSearch("autonomous agents", "cs.AI", 2) },
    { name: "7_github_repo", fn: () => fetchGithubRepoIntel("honojs/hono") },
    { name: "8_dns_intel", fn: () => fetchDomainDnsIntel("cloudflare.com") },
    { name: "9_seo_audit", fn: () => fetchWebSeoAudit("https://example.com") },
    { name: "10_tech_detect", fn: () => fetchWebTechDetect("https://example.com") },
  ];

  const results = await Promise.all(
    tests.map(async (t) => {
      const start = Date.now();
      try {
        const data = await t.fn();
        return {
          name: t.name,
          ok: true,
          ms: Date.now() - start,
          sample: JSON.stringify(data).slice(0, 180),
        };
      } catch (err) {
        return {
          name: t.name,
          ok: false,
          ms: Date.now() - start,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    })
  );

  const passed = results.filter((r) => r.ok).length;
  const colo = (c.req.raw as unknown as { cf?: { colo?: string } })?.cf?.colo ?? "local";
  return c.json({ colo, passed, total: results.length, results });
});

// ============================================================================
// x402 v2 Multi-Chain + Circle Gateway Nanopayments Paywall for /v1/*
// ============================================================================

app.use("/v1/*", async (c, next) => {
  const mw = getPaywallMiddleware(c.env ?? {});
  return mw(c, next);
});

async function handleProvider<T>(
  c: Context<{ Bindings: Bindings }>,
  cacheKey: string | null,
  cacheTtlSec: number,
  producer: () => Promise<T>
) {
  try {
    if (cacheKey && cacheTtlSec > 0) {
      const { data, cacheHit } = await withEdgeCache(cacheKey, cacheTtlSec, producer);
      c.header("X-Cache", cacheHit ? "HIT" : "MISS");
      return c.json(data);
    }
    const data = await producer();
    c.header("X-Cache", "BYPASS");
    return c.json(data);
  } catch (err) {
    if (err instanceof ProviderValidationError) {
      return c.json({ error: err.message }, 400);
    }
    const message = err instanceof Error ? err.message : "Upstream data provider error";
    return c.json({ error: message }, 502);
  }
}

// ============================================================================
// 10 Paid Intelligence Endpoints
// ============================================================================

app.get("/v1/pkg/npm-intel", (c) => {
  const pkg = c.req.query("package") ?? "";
  const key = `https://cache.devscout/npm?pkg=${encodeURIComponent(pkg.trim().toLowerCase())}`;
  return handleProvider(c, key, 300, () => fetchNpmIntel(pkg));
});

app.get("/v1/pkg/pypi-intel", (c) => {
  const pkg = c.req.query("package") ?? "";
  const key = `https://cache.devscout/pypi?pkg=${encodeURIComponent(pkg.trim().toLowerCase())}`;
  return handleProvider(c, key, 300, () => fetchPypiIntel(pkg));
});

app.get("/v1/pkg/crates-intel", (c) => {
  const crateName = c.req.query("crate") ?? "";
  const key = `https://cache.devscout/crates?crate=${encodeURIComponent(crateName.trim().toLowerCase())}`;
  return handleProvider(c, key, 300, () => fetchCratesIntel(crateName));
});

app.get("/v1/security/osv-audit", (c) => {
  const ecosystem = c.req.query("ecosystem") ?? "";
  const pkg = c.req.query("package") ?? "";
  const version = c.req.query("version") ?? "";
  const key = `https://cache.devscout/osv?e=${encodeURIComponent(ecosystem)}&p=${encodeURIComponent(pkg)}&v=${encodeURIComponent(version)}`;
  return handleProvider(c, key, 300, () => fetchOsvAudit(ecosystem, pkg, version));
});

app.get("/v1/news/hackernews", (c) => {
  const feed = c.req.query("feed") ?? "top";
  const query = c.req.query("query") ?? "";
  const limit = c.req.query("limit") ?? "15";
  const key = `https://cache.devscout/hn?f=${encodeURIComponent(feed)}&q=${encodeURIComponent(query)}&l=${encodeURIComponent(limit)}`;
  return handleProvider(c, key, 120, () => fetchHackerNews(feed, query, limit));
});

app.get("/v1/research/arxiv-search", (c) => {
  const query = c.req.query("query") ?? "";
  const category = c.req.query("category") ?? "";
  const limit = c.req.query("limit") ?? "8";
  const sortBy = c.req.query("sortBy") ?? "submittedDate";
  const key = `https://cache.devscout/arxiv?q=${encodeURIComponent(query)}&c=${encodeURIComponent(category)}&l=${encodeURIComponent(limit)}&s=${encodeURIComponent(sortBy)}`;
  return handleProvider(c, key, 300, () => fetchArxivSearch(query, category, limit, sortBy));
});

app.get("/v1/oss/repo-intel", (c) => {
  const repo = c.req.query("repo") ?? "";
  const key = `https://cache.devscout/repo?r=${encodeURIComponent(repo.trim().toLowerCase())}`;
  return handleProvider(c, key, 300, () => fetchGithubRepoIntel(repo));
});

app.get("/v1/domain/dns-intel", (c) => {
  const domain = c.req.query("domain") ?? "";
  const key = `https://cache.devscout/dns?d=${encodeURIComponent(domain.trim().toLowerCase())}`;
  return handleProvider(c, key, 120, () => fetchDomainDnsIntel(domain));
});

app.post("/v1/web/seo-audit", async (c) => {
  let body: { url?: string };
  try {
    body = (await c.req.json()) as { url?: string };
  } catch {
    return c.json({ error: "Invalid JSON request body" }, 400);
  }
  return handleProvider(c, null, 0, () => fetchWebSeoAudit(body?.url ?? ""));
});

app.post("/v1/web/tech-detect", async (c) => {
  let body: { url?: string };
  try {
    body = (await c.req.json()) as { url?: string };
  } catch {
    return c.json({ error: "Invalid JSON request body" }, 400);
  }
  return handleProvider(c, null, 0, () => fetchWebTechDetect(body?.url ?? ""));
});

export default app;
