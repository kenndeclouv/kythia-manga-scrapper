/**
 * Manga Controller
 *
 * Picks the correct provider based on the `?source=` query-param and delegates
 * to its standardised interface:
 *   provider.searchManga(query, page)
 *   provider.getMangaDetail(url)
 *   provider.getChapter(url)
 *
 * Every response goes through a MongoDB cache-aside layer (src/core/cache.js):
 *   - Cache HIT  → return stored data immediately, no Puppeteer involved.
 *   - Cache MISS → scrape live, write result to Mongo, return fresh data.
 *
 * TTL:  search 1h  |  manga 12h  |  chapter 7d
 * Skip cache read:  append ?nocache=1 to any request.
 * Response includes "cached: true/false" so caller knows the data origin.
 *
 * Adding a new site = create a new provider file + register it below.
 * The routes & controller need zero changes.
 */

require('dotenv').config();

const { buildKey, getCache, setCache } = require('../core/cache');
const { log } = require('../core/logger');

// ─── Provider registry ─────────────────────────────────────────────────────────
const PROVIDERS = {
  mangasusuku: require('../providers/mangasusuku'),
  komiku:      require('../providers/komiku'),
};

const DEFAULT_SOURCE = 'mangasusuku';

/**
 * Resolve a provider by name.
 * Returns `null` when the requested source doesn't exist.
 */
function resolveProvider(source) {
  const key = (source || DEFAULT_SOURCE).toLowerCase().trim();
  return PROVIDERS[key] || null;
}

/**
 * List all registered provider names — used by /health.
 */
function listProviders() {
  return Object.keys(PROVIDERS);
}

// ─── Handlers ──────────────────────────────────────────────────────────────────

/**
 * GET /search?q=<keyword>&page=<n>&source=<provider>[&nocache=1]
 */
async function search(req, res) {
  const query  = (req.query.q || '').trim();
  const page   = Math.max(1, parseInt(req.query.page, 10) || 1);
  const source = req.query.source || DEFAULT_SOURCE;
  const skipCache = req.query.nocache === '1';

  if (!query) {
    return res.status(400).json({ error: 'Query parameter "q" is required.' });
  }

  const provider = resolveProvider(source);
  if (!provider) {
    return res.status(400).json({
      error: `Unknown source "${source}". Available: ${listProviders().join(', ')}`,
    });
  }

  // ── Cache-aside ──────────────────────────────────────────────────────────────
  const cacheKey = buildKey('search', provider.name, query.toLowerCase(), page);

  if (!skipCache) {
    const cached = await getCache('search', cacheKey);
    if (cached) return res.json({ source: provider.name, cached: true, ...cached });
  }

  // ── Live scrape ──────────────────────────────────────────────────────────────
  try {
    const data = await provider.searchManga(query, page);
    await setCache('search', provider.name, cacheKey, data);
    return res.json({ source: provider.name, cached: false, ...data });
  } catch (err) {
    log.error('search', err.message);
    return res.status(500).json({
      error: 'Failed to fetch search results.',
      detail: err.message,
    });
  }
}

/**
 * GET /manga?url=<manga_detail_url>&source=<provider>[&nocache=1]
 */
async function mangaDetail(req, res) {
  const rawUrl    = (req.query.url || '').trim();
  const source    = req.query.source || DEFAULT_SOURCE;
  const skipCache = req.query.nocache === '1';

  if (!rawUrl) {
    return res.status(400).json({ error: 'Query parameter "url" is required.' });
  }

  const provider = resolveProvider(source);
  if (!provider) {
    return res.status(400).json({
      error: `Unknown source "${source}". Available: ${listProviders().join(', ')}`,
    });
  }

  // Safety: only allow URLs that belong to the provider's domain
  const targetUrl = rawUrl.startsWith('/') ? provider.baseUrl + rawUrl : rawUrl;
  if (!targetUrl.startsWith(provider.baseUrl)) {
    return res.status(400).json({
      error: `URL must start with ${provider.baseUrl}`,
    });
  }

  // ── Cache-aside ──────────────────────────────────────────────────────────────
  const cacheKey = buildKey('manga', provider.name, targetUrl);

  if (!skipCache) {
    const cached = await getCache('manga', cacheKey);
    if (cached) return res.json({ source: provider.name, url: targetUrl, cached: true, ...cached });
  }

  // ── Live scrape ──────────────────────────────────────────────────────────────
  try {
    const data = await provider.getMangaDetail(targetUrl);
    await setCache('manga', provider.name, cacheKey, data);
    return res.json({ source: provider.name, url: targetUrl, cached: false, ...data });
  } catch (err) {
    log.error('manga', err.message);
    return res.status(500).json({
      error: 'Failed to fetch manga page.',
      detail: err.message,
    });
  }
}

/**
 * GET /chapter?url=<chapter_url>&source=<provider>[&nocache=1]
 */
async function chapter(req, res) {
  const rawUrl    = (req.query.url || '').trim();
  const source    = req.query.source || DEFAULT_SOURCE;
  const skipCache = req.query.nocache === '1';

  if (!rawUrl) {
    return res.status(400).json({ error: 'Query parameter "url" is required.' });
  }

  const provider = resolveProvider(source);
  if (!provider) {
    return res.status(400).json({
      error: `Unknown source "${source}". Available: ${listProviders().join(', ')}`,
    });
  }

  const targetUrl = rawUrl.startsWith('/') ? provider.baseUrl + rawUrl : rawUrl;
  if (!targetUrl.startsWith(provider.baseUrl)) {
    return res.status(400).json({
      error: `URL must start with ${provider.baseUrl}`,
    });
  }

  // ── Cache-aside ──────────────────────────────────────────────────────────────
  const cacheKey = buildKey('chapter', provider.name, targetUrl);

  if (!skipCache) {
    const cached = await getCache('chapter', cacheKey);
    if (cached) return res.json({ source: provider.name, url: targetUrl, cached: true, ...cached });
  }

  // ── Live scrape ──────────────────────────────────────────────────────────────
  try {
    const data = await provider.getChapter(targetUrl);
    await setCache('chapter', provider.name, cacheKey, data);
    return res.json({ source: provider.name, url: targetUrl, cached: false, ...data });
  } catch (err) {
    log.error('chapter', err.message);
    return res.status(500).json({
      error: 'Failed to fetch chapter page.',
      detail: err.message,
    });
  }
}

module.exports = { search, mangaDetail, chapter, listProviders };
