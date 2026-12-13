import app from "../src/index.ts";
import {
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
} from "../src/providers.ts";

const ENV = {
  X402_GATEWAY_NETWORKS: "eip155:5042,eip155:137,eip155:10,eip155:43114",
  CIRCLE_GATEWAY_URL: "https://gateway-api.circle.com",
  X402_ONCHAIN_NETWORKS: "eip155:8453,eip155:42161",
  X402_FACILITATOR_URL: "https://facilitator.payai.network",
  PAY_TO_ADDRESS: "0xEb3fd321635A09e9e86269598edffA4e66997bEc",
  SERVICE_PUBLIC_URL: "https://x402-devscout-intel.xtladf8.workers.dev",
};

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function req(method, path, body) {
  const init = { method, headers: {} };
  if (body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  return await app.fetch(new Request(`https://x402-devscout-intel.xtladf8.workers.dev${path}`, init), ENV);
}

console.log("=== PART A: Discovery (9) & x402 v2 6-Chain + Nanopayments + Bazaar Schema-in-402 (10) ===");

const freePaths = [
  "/",
  "/docs",
  "/health",
  "/favicon.ico",
  "/openapi.json",
  "/.well-known/x402",
  "/.well-known/x402.json",
  "/.well-known/agent-card.json",
  "/llms.txt",
];

for (const path of freePaths) {
  const res = await req("GET", path);
  assert(res.status === 200, `GET ${path} expected 200, got ${res.status}`);
  console.log(`PASS [200 == 200] GET ${path}`);
  if (path === "/openapi.json") {
    const spec = await res.json();
    assert(spec.openapi === "3.1.0", "OpenAPI must be 3.1.0");
    assert(Boolean(spec.info["x-guidance"]), "Missing info.x-guidance");
    assert(Boolean(spec.info.contact?.email), "Missing info.contact.email");
    assert(Boolean(spec.externalDocs?.url), "Missing externalDocs.url");
    assert(Array.isArray(spec.paths["/health"]?.get?.security) && spec.paths["/health"].get.security.length === 0, "/health must declare security: []");
    console.log(`  OpenAPI ${spec.openapi} | paths: ${Object.keys(spec.paths).length} | /health security: []`);
  }
}

const paidTests = [
  ["GET", "/v1/pkg/npm-intel?package=hono"],
  ["GET", "/v1/pkg/pypi-intel?package=fastapi"],
  ["GET", "/v1/pkg/crates-intel?crate=serde"],
  ["GET", "/v1/security/osv-audit?ecosystem=npm&package=lodash&version=4.17.20"],
  ["GET", "/v1/news/hackernews?feed=top&limit=3"],
  ["GET", "/v1/research/arxiv-search?query=agents&category=cs.AI&limit=2"],
  ["GET", "/v1/oss/repo-intel?repo=honojs/hono"],
  ["GET", "/v1/domain/dns-intel?domain=cloudflare.com"],
  ["POST", "/v1/web/seo-audit", { url: "https://example.com" }],
  ["POST", "/v1/web/tech-detect", { url: "https://example.com" }],
];

let decodedSample = null;
for (const [method, path, body] of paidTests) {
  const res = await req(method, path, body);
  assert(res.status === 402, `${method} ${path} expected 402, got ${res.status}`);
  const header = res.headers.get("PAYMENT-REQUIRED");
  assert(Boolean(header), `${method} ${path} missing PAYMENT-REQUIRED header`);
  const parsed = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  assert(parsed.x402Version === 2, `${method} ${path} x402Version != 2`);
  assert(Array.isArray(parsed.accepts) && parsed.accepts.length === 6, `${method} ${path} accepts length != 6`);
  assert(Boolean(parsed.extensions?.bazaar), `${method} ${path} missing Bazaar schema extension`);
  if (!decodedSample) decodedSample = parsed;
  console.log(`PASS [402 == 402] ${method} ${path.split("?")[0]} -> 402 | PAYMENT-REQUIRED (${header.length}b)`);
}

console.log(
  `\n  Decoded x402 v2 | accepts (${decodedSample.accepts.length}):`,
  decodedSample.accepts.map((a) => `${a.network}(${a.extra?.name || "USDC"})`).join(", ")
);
console.log(
  `  Nanopayments (GatewayWalletBatched): ${decodedSample.accepts.some((a) => a.extra?.name === "GatewayWalletBatched")} | Schema-in-402 (extensions.bazaar): ${Boolean(decodedSample.extensions?.bazaar)}`
);

console.log("\n=== PART B: Live Upstream Data Providers (10/10) ===");

const npm = await fetchNpmIntel("hono");
assert(npm.package === "hono" && Boolean(npm.latestVersion), "npm-intel failed");
console.log(`1.  npm-intel:    ${npm.package}@${npm.latestVersion} | week=${npm.downloads.lastWeek} | TS=${npm.hasTypeScriptTypes}`);

const pypi = await fetchPypiIntel("fastapi");
assert(pypi.package.toLowerCase() === "fastapi" && Boolean(pypi.latestVersion), "pypi-intel failed");
console.log(`2.  pypi-intel:   ${pypi.package}@${pypi.latestVersion} | deps=${pypi.coreDependencies.length}`);

const crate = await fetchCratesIntel("serde");
assert(crate.crate === "serde" && Boolean(crate.latestVersion), "crates-intel failed");
console.log(`3.  crates-intel: ${crate.crate}@${crate.latestVersion} | total=${crate.downloads.total}`);

const osv = await fetchOsvAudit("npm", "lodash", "4.17.20");
assert(osv.vulnerableCount > 0 && osv.vulnerabilities.length > 0, "osv-audit expected known lodash 4.17.20 vulns");
console.log(`4.  osv-audit:    ${osv.package}@${osv.version} | vulns=${osv.vulnerableCount} | risk=${osv.riskLevel}`);

const hn = await fetchHackerNews("top", "", 3);
assert(hn.count === 3 && hn.items[0].title.length > 0, "hackernews failed");
console.log(`5.  hackernews:   ${hn.count} stories | "${hn.items[0].title.slice(0, 50)}"`);

const arxiv = await fetchArxivSearch("autonomous agents", "cs.AI", 2);
assert(arxiv.count > 0 && arxiv.papers[0].title.length > 0, "arxiv-search failed");
console.log(`6.  arxiv-search: ${arxiv.count} papers | "${arxiv.papers[0].title.slice(0, 50)}"`);

const repo = await fetchGithubRepoIntel("honojs/hono");
assert(repo.stars > 1000, "repo-intel failed");
console.log(`7.  repo-intel:   ${repo.repo} | stars=${repo.stars} | status=${repo.activityStatus} | src=${repo.source}`);

const dns = await fetchDomainDnsIntel("cloudflare.com");
assert(dns.dns.a.length > 0 && dns.emailSecurity.hasSpf, "dns-intel failed");
console.log(`8.  dns-intel:    ${dns.domain} | A=${dns.dns.a.length} | SPF=${dns.emailSecurity.hasSpf} | DMARC=${dns.emailSecurity.dmarcPolicy} | score=${dns.emailSecurity.score}`);

const seo = await fetchWebSeoAudit("https://example.com");
assert(seo.httpStatus === 200 && seo.meta.title === "Example Domain", "seo-audit failed");
console.log(`9.  seo-audit:    ${seo.url} | title="${seo.meta.title}" | seoScore=${seo.seoScore} | secScore=${seo.securityScore}`);

const tech = await fetchWebTechDetect("https://example.com");
assert(tech.httpStatus === 200, "tech-detect failed");
console.log(`10. tech-detect:  ${tech.url} | cdn=${JSON.stringify(tech.cdnAndHosting)} | aiReady=${JSON.stringify(tech.aiAgentReadiness)}`);

console.log("\n=== PART C: Edge-Case & SSRF Security Guards ===");

async function expectReject(label, fn) {
  try {
    await fn();
    throw new Error(`Expected rejection for ${label}`);
  } catch (err) {
    if (String(err.message).startsWith("Expected rejection")) throw err;
    console.log(`PASS [rejected cleanly] ${label} -> ${err.message}`);
  }
}

await expectReject("SSRF localhost", () => fetchWebSeoAudit("http://127.0.0.1:8787"));
await expectReject("SSRF metadata 169.254", () => fetchWebTechDetect("http://169.254.169.254/latest/meta-data/"));
await expectReject("SSRF file:// scheme", () => fetchWebSeoAudit("file:///etc/passwd"));
await expectReject("Private domain DNS", () => fetchDomainDnsIntel("localhost"));
await expectReject("Invalid OSV ecosystem", () => fetchOsvAudit("unknown_eco", "foo"));
await expectReject("Invalid GitHub repo slug", () => fetchGithubRepoIntel("not-a-repo"));

console.log("\nALL DEVSCOUT SERVICE #2 VERIFICATION CHECKS PASSED!");
