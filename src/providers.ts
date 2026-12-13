const USER_AGENT =
  "DevScout-x402-Intel/1.0 (+https://x402-devscout-intel.xtladf8.workers.dev; mailto:xtladf8@gmail.com)";

export class ProviderValidationError extends Error {
  status = 400;
  constructor(message: string) {
    super(message);
    this.name = "ProviderValidationError";
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 10000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = new Headers(init.headers);
    if (!headers.has("User-Agent")) {
      headers.set("User-Agent", USER_AGENT);
    }
    return await fetch(url, {
      ...init,
      headers,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = 10000): Promise<T> {
  const res = await fetchWithTimeout(
    url,
    {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.headers as Record<string, string> | undefined),
      },
    },
    timeoutMs
  );
  if (!res.ok) {
    throw new Error(`Upstream HTTP ${res.status} for ${new URL(url).hostname}`);
  }
  return (await res.json()) as T;
}

function clampInt(raw: string | number | undefined, fallback: number, min: number, max: number): number {
  const parsed = typeof raw === "number" ? Math.trunc(raw) : Number.parseInt(String(raw ?? ""), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    });
}

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "::" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".arpa") ||
    host === "metadata.google.internal" ||
    host === "metadata"
  ) {
    return true;
  }

  // IPv4 checks
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }

  // IPv6 ULA / link-local / loopback / mapped IPv4
  if (host.includes(":")) {
    if (
      host.startsWith("fc") ||
      host.startsWith("fd") ||
      host.startsWith("fe80") ||
      host.startsWith("::ffff:127.") ||
      host.startsWith("::ffff:10.") ||
      host.startsWith("::ffff:169.254.") ||
      host.startsWith("::ffff:192.168.")
    ) {
      return true;
    }
  }

  return false;
}

export function assertPublicHttpUrl(rawUrl: string): URL {
  if (!rawUrl || typeof rawUrl !== "string" || rawUrl.trim().length === 0) {
    throw new ProviderValidationError("Missing required field 'url' (http/https URL)");
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new ProviderValidationError("Invalid URL format");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ProviderValidationError("Only http and https URLs are supported");
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    throw new ProviderValidationError("Private or loopback hosts are not permitted");
  }
  return parsed;
}

async function readTextLimited(res: Response, maxBytes = 512 * 1024): Promise<{ text: string; truncated: boolean }> {
  const reader = res.body?.getReader();
  if (!reader) {
    const t = await res.text();
    return { text: t.slice(0, maxBytes), truncated: t.length > maxBytes };
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      if (total + value.byteLength > maxBytes) {
        chunks.push(value.subarray(0, maxBytes - total));
        total = maxBytes;
        truncated = true;
        await reader.cancel();
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const decoder = new TextDecoder("utf-8", { fatal: false, ignoreBOM: false });
  return { text: decoder.decode(combined), truncated };
}

// ============================================================================
// 1. npm Package Intelligence
// ============================================================================

export async function fetchNpmIntel(pkgRaw: string) {
  const pkg = (pkgRaw || "").trim();
  if (!pkg || pkg.length > 214 || !/^(@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/i.test(pkg)) {
    throw new ProviderValidationError("Invalid npm package name (e.g. hono, react, @types/node)");
  }
  const encoded = encodeURIComponent(pkg).replace(/%2F/gi, "%2F");

  const [latestRes, weekRes, monthRes, searchRes] = await Promise.allSettled([
    fetchWithTimeout(`https://registry.npmjs.org/${encoded}/latest`, { headers: { Accept: "application/json" } }, 9000),
    fetchJson<{ downloads?: number }>(`https://api.npmjs.org/downloads/point/last-week/${encoded}`, {}, 8000),
    fetchJson<{ downloads?: number }>(`https://api.npmjs.org/downloads/point/last-month/${encoded}`, {}, 8000),
    fetchJson<{
      objects?: Array<{
        package?: { name?: string; date?: string; links?: Record<string, string> };
        score?: { final?: number; detail?: { quality?: number; popularity?: number; maintenance?: number } };
      }>;
    }>(`https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(pkg)}&size=3`, {}, 8000),
  ]);

  if (latestRes.status !== "fulfilled") {
    throw new Error("Failed to reach npm registry");
  }
  if (latestRes.value.status === 404) {
    throw new ProviderValidationError(`npm package '${pkg}' not found`);
  }
  if (!latestRes.value.ok) {
    throw new Error(`npm registry HTTP ${latestRes.value.status}`);
  }

  const latest = (await latestRes.value.json()) as {
    name?: string;
    version?: string;
    description?: string;
    license?: string | { type?: string };
    homepage?: string;
    repository?: string | { url?: string };
    keywords?: string[];
    dependencies?: Record<string, string>;
    peerDependencies?: Record<string, string>;
    types?: string;
    typings?: string;
    exports?: unknown;
    deprecated?: string;
    maintainers?: Array<{ name?: string; email?: string }>;
    dist?: { unpackedSize?: number; fileCount?: number; tarball?: string };
    engines?: Record<string, string>;
  };

  const searchHit =
    searchRes.status === "fulfilled"
      ? searchRes.value.objects?.find((o) => o.package?.name?.toLowerCase() === pkg.toLowerCase())
      : undefined;

  const repoUrl =
    typeof latest.repository === "string"
      ? latest.repository
      : latest.repository?.url?.replace(/^git\+/, "").replace(/\.git$/, "") ?? null;

  const license =
    typeof latest.license === "string" ? latest.license : latest.license?.type ?? "UNKNOWN";

  const hasTypeScriptTypes = Boolean(
    latest.types ||
      latest.typings ||
      (latest.exports && JSON.stringify(latest.exports).includes('"types"'))
  );

  return {
    source: "npmjs-registry",
    package: latest.name ?? pkg,
    latestVersion: latest.version ?? null,
    description: latest.description ?? "",
    license,
    deprecated: latest.deprecated ?? null,
    hasTypeScriptTypes,
    downloads: {
      lastWeek: weekRes.status === "fulfilled" ? (weekRes.value.downloads ?? null) : null,
      lastMonth: monthRes.status === "fulfilled" ? (monthRes.value.downloads ?? null) : null,
    },
    stats: {
      dependencyCount: Object.keys(latest.dependencies ?? {}).length,
      peerDependencyCount: Object.keys(latest.peerDependencies ?? {}).length,
      maintainerCount: latest.maintainers?.length ?? 0,
      unpackedSizeBytes: latest.dist?.unpackedSize ?? null,
      fileCount: latest.dist?.fileCount ?? null,
    },
    scores: searchHit?.score
      ? {
          overall: Number((searchHit.score.final ?? 0).toFixed(3)),
          quality: Number((searchHit.score.detail?.quality ?? 0).toFixed(3)),
          popularity: Number((searchHit.score.detail?.popularity ?? 0).toFixed(3)),
          maintenance: Number((searchHit.score.detail?.maintenance ?? 0).toFixed(3)),
        }
      : null,
    lastPublishedAt: searchHit?.package?.date ?? null,
    engines: latest.engines ?? null,
    keywords: (latest.keywords ?? []).slice(0, 12),
    dependencies: Object.keys(latest.dependencies ?? {}).slice(0, 30),
    links: {
      npm: `https://www.npmjs.com/package/${latest.name ?? pkg}`,
      homepage: latest.homepage ?? null,
      repository: repoUrl,
    },
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 2. PyPI Python Package Intelligence
// ============================================================================

export async function fetchPypiIntel(pkgRaw: string) {
  const pkg = (pkgRaw || "").trim();
  if (!pkg || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/.test(pkg)) {
    throw new ProviderValidationError("Invalid PyPI package name (e.g. fastapi, requests, pydantic)");
  }

  const [metaRes, statsRes] = await Promise.allSettled([
    fetchWithTimeout(`https://pypi.org/pypi/${encodeURIComponent(pkg)}/json`, { headers: { Accept: "application/json" } }, 9000),
    fetchJson<{ data?: { last_day?: number; last_week?: number; last_month?: number } }>(
      `https://pypistats.org/api/packages/${encodeURIComponent(pkg.toLowerCase())}/recent`,
      {},
      6000
    ),
  ]);

  if (metaRes.status !== "fulfilled") {
    throw new Error("Failed to reach PyPI API");
  }
  if (metaRes.value.status === 404) {
    throw new ProviderValidationError(`PyPI package '${pkg}' not found`);
  }
  if (!metaRes.value.ok) {
    throw new Error(`PyPI HTTP ${metaRes.value.status}`);
  }

  const body = (await metaRes.value.json()) as {
    info?: {
      name?: string;
      version?: string;
      summary?: string;
      license?: string;
      license_expression?: string;
      author?: string;
      requires_python?: string;
      requires_dist?: string[] | null;
      home_page?: string;
      package_url?: string;
      project_urls?: Record<string, string> | null;
      keywords?: string;
      yanked?: boolean;
      yanked_reason?: string | null;
    };
    urls?: Array<{ upload_time_iso_8601?: string; packagetype?: string; size?: number }>;
    releases?: Record<string, unknown>;
  };

  const info = body.info ?? {};
  const latestUpload = body.urls?.[0]?.upload_time_iso_8601 ?? null;
  const requiresDist = (info.requires_dist ?? []).filter((d) => !d.includes("extra ==")).slice(0, 30);

  return {
    source: "pypi-json-api",
    package: info.name ?? pkg,
    latestVersion: info.version ?? null,
    summary: info.summary ?? "",
    license: info.license_expression || (info.license && info.license.length <= 80 ? info.license : "See project page"),
    author: info.author ?? null,
    requiresPython: info.requires_python ?? null,
    yanked: Boolean(info.yanked),
    totalReleases: body.releases ? Object.keys(body.releases).length : null,
    latestReleaseAt: latestUpload,
    downloads:
      statsRes.status === "fulfilled" && statsRes.value.data
        ? {
            lastDay: statsRes.value.data.last_day ?? null,
            lastWeek: statsRes.value.data.last_week ?? null,
            lastMonth: statsRes.value.data.last_month ?? null,
          }
        : null,
    coreDependencies: requiresDist,
    projectUrls: info.project_urls ?? {},
    packageUrl: info.package_url ?? `https://pypi.org/project/${pkg}/`,
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 3. Rust crates.io Package Intelligence
// ============================================================================

export async function fetchCratesIntel(crateRaw: string) {
  const crateName = (crateRaw || "").trim();
  if (!crateName || !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(crateName)) {
    throw new ProviderValidationError("Invalid crate name (e.g. serde, tokio, axum)");
  }

  const res = await fetchWithTimeout(
    `https://crates.io/api/v1/crates/${encodeURIComponent(crateName)}`,
    { headers: { Accept: "application/json" } },
    9000
  );
  if (res.status === 404) {
    throw new ProviderValidationError(`Crate '${crateName}' not found on crates.io`);
  }
  if (!res.ok) {
    throw new Error(`crates.io HTTP ${res.status}`);
  }

  const body = (await res.json()) as {
    crate?: {
      id?: string;
      name?: string;
      description?: string;
      downloads?: number;
      recent_downloads?: number;
      max_version?: string;
      max_stable_version?: string;
      newest_version?: string;
      created_at?: string;
      updated_at?: string;
      homepage?: string | null;
      documentation?: string | null;
      repository?: string | null;
      keywords?: string[];
      categories?: string[];
    };
    versions?: Array<{
      num?: string;
      license?: string;
      rust_version?: string | null;
      yanked?: boolean;
      crate_size?: number;
      created_at?: string;
      downloads?: number;
    }>;
  };

  const cr = body.crate ?? {};
  const latestVer = body.versions?.[0];

  return {
    source: "crates-io-api",
    crate: cr.name ?? crateName,
    latestVersion: cr.max_stable_version ?? cr.newest_version ?? cr.max_version ?? null,
    description: (cr.description ?? "").trim(),
    license: latestVer?.license ?? null,
    msrv: latestVer?.rust_version ?? null,
    latestYanked: Boolean(latestVer?.yanked),
    crateSizeBytes: latestVer?.crate_size ?? null,
    downloads: {
      total: cr.downloads ?? 0,
      recent90d: cr.recent_downloads ?? 0,
    },
    createdAt: cr.created_at ?? null,
    updatedAt: cr.updated_at ?? null,
    keywords: cr.keywords ?? [],
    categories: cr.categories ?? [],
    links: {
      cratesIo: `https://crates.io/crates/${cr.name ?? crateName}`,
      docsRs: cr.documentation ?? `https://docs.rs/${cr.name ?? crateName}`,
      repository: cr.repository ?? null,
      homepage: cr.homepage ?? null,
    },
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 4. Google OSV.dev Open-Source Vulnerability Scanner
// ============================================================================

const OSV_ECOSYSTEM_MAP: Record<string, string> = {
  npm: "npm",
  pypi: "PyPI",
  "crates.io": "crates.io",
  crates: "crates.io",
  cargo: "crates.io",
  go: "Go",
  maven: "Maven",
  nuget: "NuGet",
  rubygems: "RubyGems",
  packagist: "Packagist",
  pub: "Pub",
  hex: "Hex",
};

export async function fetchOsvAudit(ecosystemRaw: string, pkgRaw: string, versionRaw?: string) {
  const ecoKey = (ecosystemRaw || "").trim().toLowerCase();
  const ecosystem = OSV_ECOSYSTEM_MAP[ecoKey];
  if (!ecosystem) {
    throw new ProviderValidationError(
      "Unsupported ecosystem. Use one of: npm, PyPI, crates.io, Go, Maven, NuGet, RubyGems, Packagist, Pub, Hex"
    );
  }
  const pkg = (pkgRaw || "").trim();
  if (!pkg || pkg.length > 200) {
    throw new ProviderValidationError("Missing or invalid 'package' parameter");
  }
  const version = (versionRaw || "").trim() || undefined;

  const payload: Record<string, unknown> = {
    package: { name: pkg, ecosystem },
  };
  if (version) payload.version = version;

  const data = await fetchJson<{
    vulns?: Array<{
      id?: string;
      aliases?: string[];
      summary?: string;
      details?: string;
      published?: string;
      modified?: string;
      severity?: Array<{ type?: string; score?: string }>;
      database_specific?: { severity?: string };
      affected?: Array<{
        ranges?: Array<{ events?: Array<{ introduced?: string; fixed?: string }> }>;
      }>;
      references?: Array<{ type?: string; url?: string }>;
    }>;
  }>(
    "https://api.osv.dev/v1/query",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    10000
  );

  const vulns = (data.vulns ?? []).slice(0, 25).map((v) => {
    const fixedVersions = new Set<string>();
    for (const aff of v.affected ?? []) {
      for (const r of aff.ranges ?? []) {
        for (const ev of r.events ?? []) {
          if (ev.fixed) fixedVersions.add(ev.fixed);
        }
      }
    }
    const dbSev = (v.database_specific?.severity ?? "").toUpperCase();
    const cvss = v.severity?.[0]?.score ?? null;
    const refUrl =
      v.references?.find((r) => r.type === "ADVISORY")?.url ??
      v.references?.[0]?.url ??
      `https://osv.dev/vulnerability/${v.id ?? ""}`;

    return {
      id: v.id ?? "",
      aliases: (v.aliases ?? []).slice(0, 5),
      severity: dbSev || (cvss ? "CVSS" : "UNKNOWN"),
      cvssVector: cvss,
      summary: (v.summary || v.details || "").replace(/\s+/g, " ").trim().slice(0, 220),
      publishedAt: v.published ?? null,
      modifiedAt: v.modified ?? null,
      fixedVersions: Array.from(fixedVersions).slice(0, 6),
      advisoryUrl: refUrl,
    };
  });

  const severities = new Set(vulns.map((v) => v.severity));
  let riskLevel: "clean" | "low" | "medium" | "high" | "critical" = "clean";
  if (vulns.length > 0) {
    if (severities.has("CRITICAL")) riskLevel = "critical";
    else if (severities.has("HIGH")) riskLevel = "high";
    else if (severities.has("MODERATE") || severities.has("MEDIUM")) riskLevel = "medium";
    else riskLevel = "low";
  }

  return {
    source: "osv-dev-api",
    ecosystem,
    package: pkg,
    version: version ?? "all-versions",
    vulnerableCount: (data.vulns ?? []).length,
    returnedCount: vulns.length,
    riskLevel,
    vulnerabilities: vulns,
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 5. Hacker News Structured Intelligence (Algolia HN API)
// ============================================================================

export async function fetchHackerNews(feedRaw?: string, queryRaw?: string, limitRaw?: string | number) {
  const feed = (feedRaw || "top").trim().toLowerCase();
  const query = (queryRaw || "").trim();
  const limit = clampInt(limitRaw, 15, 1, 40);

  let endpoint: string;
  if (query) {
    endpoint = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=${limit}`;
  } else if (feed === "new") {
    endpoint = `https://hn.algolia.com/api/v1/search_by_date?tags=story&hitsPerPage=${limit}`;
  } else if (feed === "show") {
    endpoint = `https://hn.algolia.com/api/v1/search?tags=show_hn&hitsPerPage=${limit}`;
  } else if (feed === "ask") {
    endpoint = `https://hn.algolia.com/api/v1/search?tags=ask_hn&hitsPerPage=${limit}`;
  } else if (feed === "top" || feed === "best") {
    endpoint = `https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=${limit}`;
  } else {
    throw new ProviderValidationError("Invalid feed. Use one of: top, new, best, show, ask");
  }

  const data = await fetchJson<{
    hits?: Array<{
      objectID?: string;
      title?: string;
      url?: string | null;
      author?: string;
      points?: number | null;
      num_comments?: number | null;
      created_at?: string;
    }>;
  }>(endpoint, {}, 9000);

  const items = (data.hits ?? []).slice(0, limit).map((h, idx) => ({
    rank: idx + 1,
    id: h.objectID ?? "",
    title: h.title ?? "",
    url: h.url ?? `https://news.ycombinator.com/item?id=${h.objectID ?? ""}`,
    hnUrl: `https://news.ycombinator.com/item?id=${h.objectID ?? ""}`,
    author: h.author ?? "",
    points: h.points ?? 0,
    comments: h.num_comments ?? 0,
    createdAt: h.created_at ?? null,
  }));

  return {
    source: "hackernews-algolia",
    feed: query ? "search" : feed,
    query: query || null,
    count: items.length,
    items,
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 6. arXiv Paper Search & Structured Abstract Extractor
// ============================================================================

function extractTag(xml: string, tag: string): string {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return m ? decodeHtmlEntities(m[1]).replace(/\s+/g, " ").trim() : "";
}

export async function fetchArxivSearch(
  queryRaw?: string,
  categoryRaw?: string,
  limitRaw?: string | number,
  sortByRaw?: string
) {
  const query = (queryRaw || "").trim();
  const category = (categoryRaw || "").trim();
  if (!query && !category) {
    throw new ProviderValidationError("Provide at least 'query' (e.g. 'LLM agents') or 'category' (e.g. 'cs.AI')");
  }
  const limit = clampInt(limitRaw, 8, 1, 25);
  const sortBy = sortByRaw === "relevance" || sortByRaw === "lastUpdatedDate" ? sortByRaw : "submittedDate";

  const parts: string[] = [];
  if (query) parts.push(`all:${query.replace(/[^\w\s.\-+]/g, " ").trim()}`);
  if (category) parts.push(`cat:${category.replace(/[^\w.\-]/g, "")}`);
  const searchQuery = parts.join(" AND ");

  const url = `https://export.arxiv.org/api/query?search_query=${encodeURIComponent(
    searchQuery
  )}&start=0&max_results=${limit}&sortBy=${sortBy}&sortOrder=descending`;

  const res = await fetchWithTimeout(url, { headers: { Accept: "application/atom+xml, application/xml" } }, 12000);
  if (!res.ok) {
    throw new Error(`arXiv API HTTP ${res.status}`);
  }
  const xml = await res.text();
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) ?? [];

  const papers = entries.slice(0, limit).map((entry) => {
    const absUrl = extractTag(entry, "id");
    const arxivId = absUrl.split("/abs/")[1] ?? absUrl;
    const title = extractTag(entry, "title");
    const abstract = extractTag(entry, "summary").slice(0, 800);
    const publishedAt = extractTag(entry, "published");
    const updatedAt = extractTag(entry, "updated");

    const authorMatches = Array.from(entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/gi));
    const authors = authorMatches.map((m) => decodeHtmlEntities(m[1]).trim()).slice(0, 10);

    const catMatches = Array.from(entry.matchAll(/<category[^>]*term="([^"]+)"/gi));
    const categories = Array.from(new Set(catMatches.map((m) => m[1]))).slice(0, 6);

    const pdfMatch = entry.match(/<link[^>]*title="pdf"[^>]*href="([^"]+)"/i);
    const pdfUrl = pdfMatch ? pdfMatch[1] : absUrl.replace("/abs/", "/pdf/");

    return {
      arxivId,
      title,
      authors,
      primaryCategory: categories[0] ?? null,
      categories,
      publishedAt,
      updatedAt,
      abstract,
      absUrl,
      pdfUrl,
    };
  });

  return {
    source: "arxiv-atom-api",
    query: query || null,
    category: category || null,
    sortBy,
    count: papers.length,
    papers,
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 7. GitHub Open-Source Repository Intelligence (ungh.cc + GitHub API fallback)
// ============================================================================

export async function fetchGithubRepoIntel(repoRaw: string) {
  const clean = (repoRaw || "")
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");

  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(clean)) {
    throw new ProviderValidationError("Invalid repository format. Use 'owner/repo' (e.g. honojs/hono)");
  }

  // Primary: ungh.cc (Cloudflare-cached GitHub proxy, avoids shared CF egress 60/hr rate limit)
  try {
    const [repoData, releaseRes] = await Promise.all([
      fetchJson<{
        repo?: {
          id?: number;
          name?: string;
          repo?: string;
          description?: string;
          createdAt?: string;
          updatedAt?: string;
          pushedAt?: string;
          stars?: number;
          watchers?: number;
          forks?: number;
          defaultBranch?: string;
        };
      }>(`https://ungh.cc/repos/${clean}`, {}, 9000),
      fetchJson<{
        release?: { tag?: string; name?: string; publishedAt?: string; prerelease?: boolean };
      }>(`https://ungh.cc/repos/${clean}/releases/latest`, {}, 6000).catch(() => null),
    ]);

    if (repoData.repo) {
      const r = repoData.repo;
      const pushedDaysAgo = r.pushedAt
        ? Math.max(0, Math.round((Date.now() - Date.parse(r.pushedAt)) / 86_400_000))
        : null;
      return {
        source: "ungh-github-intel",
        repo: r.repo ?? clean,
        description: r.description ?? "",
        stars: r.stars ?? 0,
        forks: r.forks ?? 0,
        watchers: r.watchers ?? 0,
        defaultBranch: r.defaultBranch ?? "main",
        createdAt: r.createdAt ?? null,
        updatedAt: r.updatedAt ?? null,
        pushedAt: r.pushedAt ?? null,
        daysSinceLastPush: pushedDaysAgo,
        activityStatus:
          pushedDaysAgo === null
            ? "unknown"
            : pushedDaysAgo <= 30
              ? "very-active"
              : pushedDaysAgo <= 180
                ? "active"
                : "stale",
        latestRelease: releaseRes?.release
          ? {
              tag: releaseRes.release.tag ?? null,
              name: releaseRes.release.name ?? null,
              publishedAt: releaseRes.release.publishedAt ?? null,
              prerelease: Boolean(releaseRes.release.prerelease),
            }
          : null,
        url: `https://github.com/${r.repo ?? clean}`,
        fetchedAt: new Date().toISOString(),
      };
    }
  } catch {
    // Fallback to GitHub REST API directly
  }

  const ghRes = await fetchWithTimeout(
    `https://api.github.com/repos/${clean}`,
    { headers: { Accept: "application/vnd.github+json" } },
    9000
  );
  if (ghRes.status === 404) {
    throw new ProviderValidationError(`GitHub repository '${clean}' not found`);
  }
  if (!ghRes.ok) {
    throw new Error(`GitHub API HTTP ${ghRes.status}`);
  }
  const r = (await ghRes.json()) as {
    full_name?: string;
    description?: string | null;
    stargazers_count?: number;
    forks_count?: number;
    watchers_count?: number;
    default_branch?: string;
    created_at?: string;
    updated_at?: string;
    pushed_at?: string;
    html_url?: string;
  };
  const pushedDaysAgo = r.pushed_at
    ? Math.max(0, Math.round((Date.now() - Date.parse(r.pushed_at)) / 86_400_000))
    : null;

  return {
    source: "github-rest-api",
    repo: r.full_name ?? clean,
    description: r.description ?? "",
    stars: r.stargazers_count ?? 0,
    forks: r.forks_count ?? 0,
    watchers: r.watchers_count ?? 0,
    defaultBranch: r.default_branch ?? "main",
    createdAt: r.created_at ?? null,
    updatedAt: r.updated_at ?? null,
    pushedAt: r.pushed_at ?? null,
    daysSinceLastPush: pushedDaysAgo,
    activityStatus:
      pushedDaysAgo === null
        ? "unknown"
        : pushedDaysAgo <= 30
          ? "very-active"
          : pushedDaysAgo <= 180
            ? "active"
            : "stale",
    latestRelease: null,
    url: r.html_url ?? `https://github.com/${clean}`,
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 8. DNS, Email Security (SPF/DMARC/MX) & RDAP Domain Intelligence
// ============================================================================

interface DohAnswer {
  data?: string;
  TTL?: number;
}

async function queryDoh(name: string, type: string): Promise<string[]> {
  const endpoints = [
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
    `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`,
    `https://dns.alidns.com/resolve?name=${encodeURIComponent(name)}&type=${type}`,
  ];
  try {
    const data = await Promise.any(
      endpoints.map((url) =>
        fetchJson<{ Status?: number; Answer?: DohAnswer[] }>(
          url,
          { headers: { Accept: "application/dns-json, application/json" } },
          5500
        )
      )
    );
    if (typeof data.Status === "number" && data.Status !== 0) {
      return [];
    }
    return (data.Answer ?? [])
      .map((a) =>
        String(a.data ?? "")
          .replace(/^"|"$/g, "")
          .replace(/"\s+"/g, "")
          .trim()
      )
      .filter(Boolean);
  } catch {
    return [];
  }
}

function detectMailProvider(mxRecords: string[]): string | null {
  const joined = mxRecords.join(" ").toLowerCase();
  if (!joined) return null;
  if (joined.includes("google.com") || joined.includes("googlemail.com")) return "Google Workspace";
  if (joined.includes("outlook.com") || joined.includes("protection.outlook")) return "Microsoft 365";
  if (joined.includes("protonmail.ch")) return "Proton Mail";
  if (joined.includes("messagingengine.com")) return "Fastmail";
  if (joined.includes("zoho.")) return "Zoho Mail";
  if (joined.includes("cloudflare.net")) return "Cloudflare Email Routing";
  if (joined.includes("qq.com") || joined.includes("exmail")) return "Tencent Exmail";
  if (joined.includes("mxhichina.com") || joined.includes("aliyun")) return "Alibaba Mail";
  if (joined.includes("mimecast.com")) return "Mimecast";
  if (joined.includes("pphosted.com")) return "Proofpoint";
  return "Custom / Self-hosted";
}

export async function fetchDomainDnsIntel(domainRaw: string) {
  const domain = (domainRaw || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.$/, "");

  if (
    !domain ||
    domain.length > 253 ||
    !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(domain) ||
    isPrivateOrBlockedHost(domain)
  ) {
    throw new ProviderValidationError("Invalid public domain name (e.g. cloudflare.com, github.com)");
  }

  const [aRecords, aaaaRecords, mxRecords, txtRecords, nsRecords, dmarcRecords, rdapRes] = await Promise.all([
    queryDoh(domain, "A"),
    queryDoh(domain, "AAAA"),
    queryDoh(domain, "MX"),
    queryDoh(domain, "TXT"),
    queryDoh(domain, "NS"),
    queryDoh(`_dmarc.${domain}`, "TXT"),
    fetchJson<{
      status?: string[];
      events?: Array<{ eventAction?: string; eventDate?: string }>;
      entities?: Array<{ roles?: string[]; vcardArray?: unknown }>;
    }>(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {}, 6500).catch(() => null),
  ]);

  const spfRecord = txtRecords.find((t) => t.toLowerCase().startsWith("v=spf1")) ?? null;
  const dmarcRecord = dmarcRecords.find((t) => t.toLowerCase().startsWith("v=dmarc1")) ?? null;
  const dmarcPolicyMatch = dmarcRecord?.match(/\bp=(none|quarantine|reject)\b/i);
  const dmarcPolicy = dmarcPolicyMatch ? dmarcPolicyMatch[1].toLowerCase() : null;

  let emailSecurityScore = 0;
  if (mxRecords.length > 0) emailSecurityScore += 20;
  if (spfRecord) {
    emailSecurityScore += 30;
    if (spfRecord.includes("-all")) emailSecurityScore += 10;
    else if (spfRecord.includes("~all")) emailSecurityScore += 5;
  }
  if (dmarcRecord) {
    emailSecurityScore += 20;
    if (dmarcPolicy === "reject") emailSecurityScore += 20;
    else if (dmarcPolicy === "quarantine") emailSecurityScore += 12;
  }

  let registrar: string | null = null;
  if (rdapRes?.entities) {
    const regEntity = rdapRes.entities.find((e) => e.roles?.includes("registrar"));
    const vcard = Array.isArray(regEntity?.vcardArray) ? regEntity?.vcardArray[1] : null;
    if (Array.isArray(vcard)) {
      const fnRow = vcard.find((row: unknown) => Array.isArray(row) && row[0] === "fn");
      if (Array.isArray(fnRow) && typeof fnRow[3] === "string") registrar = fnRow[3];
    }
  }
  const registeredAt = rdapRes?.events?.find((e) => e.eventAction === "registration")?.eventDate ?? null;
  const expiresAt = rdapRes?.events?.find((e) => e.eventAction === "expiration")?.eventDate ?? null;

  return {
    source: "cloudflare-doh-rdap",
    domain,
    dns: {
      a: aRecords.slice(0, 10),
      aaaa: aaaaRecords.slice(0, 10),
      ns: nsRecords.slice(0, 8),
      mx: mxRecords.slice(0, 8),
      txtCount: txtRecords.length,
    },
    emailSecurity: {
      mailProvider: detectMailProvider(mxRecords),
      hasSpf: Boolean(spfRecord),
      spfRecord,
      hasDmarc: Boolean(dmarcRecord),
      dmarcPolicy,
      dmarcRecord,
      score: Math.min(100, emailSecurityScore),
    },
    rdap: {
      available: Boolean(rdapRes),
      registrar,
      registeredAt,
      expiresAt,
      statuses: (rdapRes?.status ?? []).slice(0, 6),
    },
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 9. Website SEO, Meta, Structured Data & Security Header Audit
// ============================================================================

function getMetaContent(html: string, attrName: "name" | "property", attrValue: string): string | null {
  const esc = attrValue.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]*\\b${attrName}=["']${esc}["'][^>]*\\bcontent=["']([^"']*)["']`, "i"),
    new RegExp(`<meta[^>]*\\bcontent=["']([^"']*)["'][^>]*\\b${attrName}=["']${esc}["']`, "i"),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) return decodeHtmlEntities(m[1]).trim();
  }
  return null;
}

export async function fetchWebSeoAudit(rawUrl: string) {
  const parsed = assertPublicHttpUrl(rawUrl);
  const started = Date.now();
  const origin = parsed.origin;

  const [pageRes, robotsRes, sitemapRes] = await Promise.all([
    fetchWithTimeout(
      parsed.toString(),
      {
        redirect: "follow",
        headers: { Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
      },
      11000
    ),
    fetchWithTimeout(`${origin}/robots.txt`, { method: "GET" }, 4000).catch(() => null),
    fetchWithTimeout(`${origin}/sitemap.xml`, { method: "HEAD" }, 4000).catch(() => null),
  ]);

  const responseTimeMs = Date.now() - started;
  const finalUrl = pageRes.url || parsed.toString();
  // Verify final redirected URL is still public
  assertPublicHttpUrl(finalUrl);

  const contentType = pageRes.headers.get("content-type") ?? "";
  const { text: html } = await readTextLimited(pageRes, 512 * 1024);

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]).replace(/\s+/g, " ").trim() : null;
  const description = getMetaContent(html, "name", "description");
  const robotsMeta = getMetaContent(html, "name", "robots");
  const viewport = getMetaContent(html, "name", "viewport");
  const canonicalMatch =
    html.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i) ??
    html.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["']/i);
  const canonical = canonicalMatch ? canonicalMatch[1].trim() : null;
  const langMatch = html.match(/<html[^>]*\blang=["']([^"']+)["']/i);
  const lang = langMatch ? langMatch[1].trim() : null;

  const openGraph = {
    title: getMetaContent(html, "property", "og:title"),
    description: getMetaContent(html, "property", "og:description"),
    image: getMetaContent(html, "property", "og:image"),
    type: getMetaContent(html, "property", "og:type"),
  };
  const twitterCard = getMetaContent(html, "name", "twitter:card");

  // JSON-LD schema types
  const jsonLdTypes: string[] = [];
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const parsedJson = JSON.parse(m[1].trim()) as { "@type"?: string | string[]; "@graph"?: Array<{ "@type"?: string }> };
      if (parsedJson["@type"]) {
        if (Array.isArray(parsedJson["@type"])) jsonLdTypes.push(...parsedJson["@type"]);
        else jsonLdTypes.push(parsedJson["@type"]);
      }
      if (Array.isArray(parsedJson["@graph"])) {
        for (const node of parsedJson["@graph"]) {
          if (node["@type"]) jsonLdTypes.push(String(node["@type"]));
        }
      }
    } catch {
      // ignore malformed JSON-LD
    }
  }

  const h1Matches = Array.from(html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)).map((m) =>
    decodeHtmlEntities(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim()
  );
  const h2Count = (html.match(/<h2\b/gi) ?? []).length;

  const imgTags = html.match(/<img\b[^>]*>/gi) ?? [];
  const imgsMissingAlt = imgTags.filter((tag) => !/\balt=["'][^"']+["']/i.test(tag)).length;

  const securityHeaders = {
    hsts: Boolean(pageRes.headers.get("strict-transport-security")),
    csp: Boolean(pageRes.headers.get("content-security-policy")),
    xFrameOptions: Boolean(pageRes.headers.get("x-frame-options")),
    xContentTypeOptions: Boolean(pageRes.headers.get("x-content-type-options")),
    referrerPolicy: Boolean(pageRes.headers.get("referrer-policy")),
  };

  const robotsTxtFound = Boolean(robotsRes && robotsRes.ok);
  const sitemapXmlFound = Boolean(sitemapRes && sitemapRes.ok);

  const issues: string[] = [];
  let seoScore = 0;
  if (title && title.length >= 10 && title.length <= 70) seoScore += 20;
  else if (title) {
    seoScore += 10;
    issues.push(`Title length (${title.length}) outside optimal 10-70 chars`);
  } else {
    issues.push("Missing <title> tag");
  }

  if (description && description.length >= 40 && description.length <= 170) seoScore += 20;
  else if (description) {
    seoScore += 10;
    issues.push(`Meta description length (${description.length}) outside optimal 40-170 chars`);
  } else {
    issues.push("Missing meta description");
  }

  if (h1Matches.length === 1) seoScore += 15;
  else if (h1Matches.length === 0) issues.push("Missing <h1> heading");
  else {
    seoScore += 8;
    issues.push(`Multiple <h1> tags found (${h1Matches.length})`);
  }

  if (canonical) seoScore += 10;
  else issues.push("Missing canonical link");

  if (viewport) seoScore += 10;
  else issues.push("Missing mobile viewport meta tag");

  if (openGraph.title && openGraph.description) seoScore += 10;
  else issues.push("Incomplete OpenGraph tags");

  if (robotsTxtFound) seoScore += 5;
  if (sitemapXmlFound) seoScore += 5;
  if (lang) seoScore += 5;

  const secFlags = Object.values(securityHeaders).filter(Boolean).length;
  const securityScore = secFlags * 20;

  return {
    source: "devscout-seo-auditor",
    url: finalUrl,
    httpStatus: pageRes.status,
    responseTimeMs,
    contentType,
    seoScore,
    securityScore,
    meta: {
      title,
      titleLength: title?.length ?? 0,
      description,
      descriptionLength: description?.length ?? 0,
      canonical,
      robots: robotsMeta,
      viewport: Boolean(viewport),
      lang,
    },
    social: {
      openGraph,
      twitterCard,
    },
    structuredData: {
      jsonLdTypes: Array.from(new Set(jsonLdTypes)).slice(0, 12),
    },
    headings: {
      h1Count: h1Matches.length,
      h1Samples: h1Matches.slice(0, 3),
      h2Count,
    },
    images: {
      total: imgTags.length,
      missingAlt: imgsMissingAlt,
    },
    crawlability: {
      robotsTxtFound,
      sitemapXmlFound,
    },
    securityHeaders,
    issues,
    fetchedAt: new Date().toISOString(),
  };
}

// ============================================================================
// 10. Website Tech Stack, CDN & AI-Agent Readiness Fingerprinter
// ============================================================================

export async function fetchWebTechDetect(rawUrl: string) {
  const parsed = assertPublicHttpUrl(rawUrl);
  const origin = parsed.origin;
  const started = Date.now();

  const [pageRes, llmsRes, x402Res] = await Promise.all([
    fetchWithTimeout(
      parsed.toString(),
      {
        redirect: "follow",
        headers: { Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8" },
      },
      10000
    ),
    fetchWithTimeout(`${origin}/llms.txt`, { method: "GET" }, 3500).catch(() => null),
    fetchWithTimeout(`${origin}/.well-known/x402`, { method: "GET" }, 3500).catch(() => null),
  ]);

  const responseTimeMs = Date.now() - started;
  const finalUrl = pageRes.url || parsed.toString();
  assertPublicHttpUrl(finalUrl);

  const { text: html } = await readTextLimited(pageRes, 384 * 1024);
  const lowerHtml = html.toLowerCase();

  const server = pageRes.headers.get("server") ?? "";
  const poweredBy = pageRes.headers.get("x-powered-by") ?? "";
  const headerLines: string[] = [];
  pageRes.headers.forEach((v, k) => {
    headerLines.push(`${k.toLowerCase()}:${v.toLowerCase()}`);
  });
  const allHeadersJoined = headerLines.join("\n");

  const cdnHosting = new Set<string>();
  const frameworks = new Set<string>();
  const analytics = new Set<string>();

  // CDN & Hosting detection
  if (allHeadersJoined.includes("cf-ray") || server.toLowerCase().includes("cloudflare")) cdnHosting.add("Cloudflare");
  if (allHeadersJoined.includes("x-vercel-id") || server.toLowerCase().includes("vercel")) cdnHosting.add("Vercel");
  if (allHeadersJoined.includes("x-nf-request-id") || server.toLowerCase().includes("netlify")) cdnHosting.add("Netlify");
  if (allHeadersJoined.includes("x-amz-cf-id") || allHeadersJoined.includes("cloudfront")) cdnHosting.add("AWS CloudFront");
  if (allHeadersJoined.includes("x-served-by:cache-") || allHeadersJoined.includes("fastly")) cdnHosting.add("Fastly");
  if (server.toLowerCase().includes("github.com")) cdnHosting.add("GitHub Pages");
  if (server.toLowerCase().includes("nginx")) cdnHosting.add("Nginx");
  if (server.toLowerCase().includes("apache")) cdnHosting.add("Apache");
  if (allHeadersJoined.includes("fly-request-id")) cdnHosting.add("Fly.io");

  // Frameworks & CMS detection
  if (lowerHtml.includes("__next_data__") || lowerHtml.includes("/_next/static") || poweredBy.toLowerCase().includes("next.js")) {
    frameworks.add("Next.js");
  }
  if (lowerHtml.includes("__nuxt__") || lowerHtml.includes("/_nuxt/")) frameworks.add("Nuxt");
  if (lowerHtml.includes("astro-island") || lowerHtml.includes('content="astro')) frameworks.add("Astro");
  if (lowerHtml.includes("__sveltekit")) frameworks.add("SvelteKit");
  if (lowerHtml.includes("wp-content/") || lowerHtml.includes("wp-includes/")) frameworks.add("WordPress");
  if (lowerHtml.includes("cdn.shopify.com") || lowerHtml.includes("shopify.theme")) frameworks.add("Shopify");
  if (lowerHtml.includes("webflow.com") || lowerHtml.includes("w-mod-js")) frameworks.add("Webflow");
  if (lowerHtml.includes("data-reactroot") || lowerHtml.includes("react-dom")) frameworks.add("React");
  if (lowerHtml.includes("data-v-") || lowerHtml.includes("vue.runtime")) frameworks.add("Vue.js");
  if (lowerHtml.includes("tailwindcss") || /class="[^"]*\b(flex|grid)\b[^"]*\b(px-\d|py-\d|bg-[a-z]+-\d{3})\b/.test(lowerHtml)) {
    frameworks.add("Tailwind CSS");
  }
  if (poweredBy.toLowerCase().includes("express")) frameworks.add("Express.js");
  if (poweredBy.toLowerCase().includes("php")) frameworks.add("PHP");

  // Analytics & Payments detection
  if (lowerHtml.includes("googletagmanager.com") || lowerHtml.includes("gtag(")) analytics.add("Google Analytics / GTM");
  if (lowerHtml.includes("plausible.io")) analytics.add("Plausible");
  if (lowerHtml.includes("posthog.com") || lowerHtml.includes("posthog.init")) analytics.add("PostHog");
  if (lowerHtml.includes("static.cloudflareinsights.com")) analytics.add("Cloudflare Web Analytics");
  if (lowerHtml.includes("js.stripe.com")) analytics.add("Stripe");
  if (lowerHtml.includes("widget.intercom.io")) analytics.add("Intercom");
  if (lowerHtml.includes("client.crisp.chat")) analytics.add("Crisp");
  if (lowerHtml.includes("cdn.segment.com")) analytics.add("Segment");

  const llmsCt = (llmsRes?.headers.get("content-type") ?? "").toLowerCase();
  const hasLlmsTxt = Boolean(llmsRes && llmsRes.ok && (llmsCt.includes("text/plain") || llmsCt.includes("markdown")));
  const x402Ct = (x402Res?.headers.get("content-type") ?? "").toLowerCase();
  const hasX402WellKnown = Boolean(x402Res && x402Res.ok && x402Ct.includes("json"));

  return {
    source: "devscout-tech-fingerprinter",
    url: finalUrl,
    httpStatus: pageRes.status,
    responseTimeMs,
    serverHeader: server || null,
    poweredByHeader: poweredBy || null,
    cdnAndHosting: Array.from(cdnHosting),
    frameworksAndCms: Array.from(frameworks),
    analyticsAndTools: Array.from(analytics),
    aiAgentReadiness: {
      hasLlmsTxt,
      hasX402Discovery: hasX402WellKnown,
      hasJsonLd: lowerHtml.includes("application/ld+json"),
      hasOpenGraph: lowerHtml.includes("property=\"og:") || lowerHtml.includes("property='og:"),
    },
    fetchedAt: new Date().toISOString(),
  };
}
