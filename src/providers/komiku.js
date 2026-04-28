/**
 * Provider: komiku.org
 *
 * Standardised interface:
 *   searchManga(query, page)  → { query, page, total, results, pagination }
 *   getMangaDetail(url)       → { url, title, alternativeTitle, cover, … }
 *   getChapter(url)           → { url, chapterTitle, images, … }
 *
 * ─── DOM notes ────────────────────────────────────────────────────────────────
 *
 * SEARCH  https://komiku.org/?post_type=manga&s=<q>
 *   The page initially renders ~10 cards via server-side render; additional
 *   pages are loaded by HTMX from https://api.komiku.org/page/<N>/?post_type=manga&s=<q>
 *   We hit the api.komiku.org sub-domain directly for pages ≥ 2.
 *
 *   div.bge                       ← each result card
 *     .bgei > a[href]             ← manga URL (relative)
 *     .bgei img[src][alt]         ← thumbnail + title fallback
 *     .bgei .tpe1_inf b           ← type (Manga / Manhwa / Manhua)
 *     .bgei .tpe1_inf (text)      ← genre/theme label (after the <b>)
 *     .kan h3                     ← title
 *     .kan p                      ← last-update text ("Update 5 hari lalu")
 *     .kan .new1:first-child a    ← first chapter  (span: "Awal:" + label)
 *     .kan .new1:last-child  a    ← latest chapter (span: "Terbaru:" + label)
 *
 * DETAIL  https://komiku.org/manga/<slug>/
 *   article img                   ← cover
 *   h1                            ← "Komik <Title>" (strip "Komik " prefix)
 *   table.inftable tr             ← info rows: td[0]=label td[1]=value
 *     Labels: Judul | Judul Alternatif | Tipe | Tema | Genre | Author | Status
 *             Rating | Pembaca | Cara Baca
 *   .genre li a span              ← genre tags (also from inftable Genre row)
 *   p.desc                        ← synopsis
 *   table#Daftar_Chapter tr       ← chapter rows (row 0 = header, skip it)
 *     td a[href]                  ← chapter URL (relative)
 *     td a (text)                 ← chapter label
 *     td:last-child (text)        ← date string "dd/mm/yyyy"
 *   Site lists chapters newest→oldest; we reverse so index 0 = oldest.
 *
 * CHAPTER  https://komiku.org/<slug>-chapter-<n>/
 *   #Baca_Komik img[src]          ← page images (NOT lazy-loaded, use src)
 *   h1                            ← chapter title
 *   a[href*="/manga/"]            ← link back to series detail page
 *   a.next[href]                  ← next chapter (class "next")
 *   a.prev[href]                  ← prev chapter (may not exist on ch.1)
 *   a.buttnext[href]              ← also next chapter (redundant, same href)
 */

const { fetchPage } = require('../core/browser');
const { log } = require('../core/logger');

const BASE_URL = 'https://komiku.org';
const API_URL = 'https://api.komiku.org'; // HTMX sub-domain for extra pages

// ─── URL Helpers ───────────────────────────────────────────────────────────────

function buildSearchUrl(query, page) {
  const q = encodeURIComponent(query);
  if (page > 1) {
    return `${API_URL}/page/${page}/?post_type=manga&s=${q}`;
  }
  return `${BASE_URL}/?post_type=manga&s=${q}`;
}

function absoluteUrl(href) {
  if (!href) return null;
  if (href.startsWith('http')) return href;
  return BASE_URL + (href.startsWith('/') ? '' : '/') + href;
}

// ─── Internal parsers ──────────────────────────────────────────────────────────

/**
 * Parse search result cards (div.bge).
 *
 * Each card structure:
 *   .bgei > a[href]              manga URL
 *   .bgei img[alt]               title fallback, src = thumbnail
 *   .bgei .tpe1_inf b            type label (Manga / Manhwa / Manhua)
 *   .kan h3                      title
 *   .kan p                       update timestamp text
 *   .kan .new1:first a           first chapter
 *   .kan .new1:last  a           latest chapter
 */
function _parseSearchCards($) {
  const results = [];

  $('div.bge').each((_, el) => {
    const card = $(el);

    // URLs
    const mangaUrl = absoluteUrl(card.find('.bgei > a').first().attr('href'));

    // Cover — img inside .bgei
    const imgEl = card.find('.bgei img').first();
    const thumbnail = imgEl.attr('data-src') || imgEl.attr('src') || null;

    // Title — prefer h3 text, fallback to img alt
    const title =
      card.find('.kan h3').text().trim() ||
      imgEl.attr('alt') ||
      null;

    // Type: the <b> inside .tpe1_inf  (e.g. "Manga", "Manhwa", "Manhua")
    const typeEl = card.find('.tpe1_inf');
    const type = typeEl.find('b').text().trim() || null;

    // Genre/theme is the text node *after* the <b> inside .tpe1_inf
    // We get it by stripping the type text from the full text
    const typeFullText = typeEl.text().trim();
    const genre = typeFullText.replace(type || '', '').trim() || null;

    // Last-update text ("Update 5 hari lalu")
    const lastUpdate = card.find('.kan p').text().trim() || null;

    // Chapter links inside .new1 divs
    // First .new1 = first/oldest chapter ("Awal: Chapter X")
    // Last  .new1 = latest chapter        ("Terbaru: Chapter Y")
    const new1Elements = card.find('.kan .new1');
    const firstChapterEl = new1Elements.first().find('a');
    const latestChapterEl = new1Elements.last().find('a');

    const firstChapter = firstChapterEl.length
      ? {
        label: firstChapterEl.find('span').last().text().trim(),
        url: absoluteUrl(firstChapterEl.attr('href')),
      }
      : null;

    const latestChapter = latestChapterEl.length
      ? {
        label: latestChapterEl.find('span').last().text().trim(),
        url: absoluteUrl(latestChapterEl.attr('href')),
      }
      : null;

    if (mangaUrl) {
      results.push({
        title,
        url: mangaUrl,
        thumbnail,
        type,
        genre,
        lastUpdate,
        firstChapter,
        latestChapter,
      });
    }
  });

  return results;
}

/**
 * Parse manga detail page.
 *
 * table.inftable tr → normalised info object
 * table#Daftar_Chapter tr → chapter list (skip header row, reverse to oldest-first)
 */
function _parseMangaPage($) {
  // Title — strip "Komik " prefix added by the site
  const rawTitle = $('h1').first().text().trim();
  const title = rawTitle.replace(/^Komik\s+/i, '').trim() || null;

  // Cover
  const cover =
    $('article img').first().attr('data-src') ||
    $('article img').first().attr('src') ||
    null;

  // Synopsis
  const synopsis = $('p.desc').first().text().trim() || null;

  // Info table (table.inftable)
  const info = {};
  $('table.inftable tr').each((_, row) => {
    const tds = $(row).find('td');
    if (tds.length < 2) return;
    const key = $(tds[0])
      .text()
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '_')
      .replace(/:$/, '');
    // For the Genre row the value contains a <ul>; we collect link texts
    const valEl = $(tds[1]);
    const val =
      valEl.find('a span').length
        ? valEl.find('a span').map((_, e) => $(e).text().trim()).get().join(', ')
        : valEl.text().trim();
    if (key && val) info[key] = val;
  });

  // Convenient aliases from info table
  const alternativeTitle = info['judul_alternatif'] || null;

  // Genres from the ul.genre inside the table
  const genres = [];
  $('ul.genre li a').each((_, el) => {
    const label = $(el).find('span').text().trim() || $(el).text().trim();
    const href = absoluteUrl($(el).attr('href'));
    if (label) genres.push({ label, url: href });
  });

  // Chapter list — table#Daftar_Chapter
  // Row 0 = header row, skip it; rows 1..N = newest→oldest, we reverse
  const chapters = [];
  $('#Daftar_Chapter tr').each((i, row) => {
    if (i === 0) return; // skip header
    const tds = $(row).find('td');
    const a = $(tds[0]).find('a').first();
    const url = absoluteUrl(a.attr('href'));
    const label = a.text().trim() || null;
    const date = $(tds[tds.length - 1]).text().trim() || null;

    if (url) chapters.push({ label, url, date });
  });

  chapters.reverse(); // now oldest (ch.1) is at index 0

  const firstChapter = chapters[0]?.url || null;
  const latestChapter = chapters[chapters.length - 1]?.url || null;

  return {
    title,
    alternativeTitle,
    cover,
    synopsis,
    info,
    genres,
    firstChapter,
    latestChapter,
    totalChapters: chapters.length,
    chapters,
  };
}

/**
 * Parse chapter reader page.
 *
 * Images: #Baca_Komik img[src]  — NOT lazy-loaded, use src directly
 * Nav:    a.next / a.prev
 * Series: first a[href*="/manga/"]
 */
function _parseChapterPage($) {
  const images = [];
  $('#Baca_Komik img').each((_, el) => {
    const img = $(el);
    // Images here are NOT lazy-loaded; always in src
    const src = img.attr('src') || img.attr('data-src') || null;
    if (!src) return;

    const alt = img.attr('alt') || null;
    images.push({ index: images.length, src, alt });
  });

  const chapterTitle = $('h1').first().text().trim() || null;

  // Series link — first /manga/ link on the page
  const seriesAnchor = $('a[href*="/manga/"]').first();
  const seriesUrl = absoluteUrl(seriesAnchor.attr('href'));
  const seriesTitle = seriesAnchor.text().trim().replace(/^Komik\s+/i, '') || null;

  const prevChapter = absoluteUrl($('a.prev').first().attr('href'));
  const nextChapter = absoluteUrl($('a.next').first().attr('href'));

  return {
    chapterTitle,
    seriesTitle,
    seriesUrl,
    prevChapter,
    nextChapter,
    imageCount: images.length,
    images,
  };
}

// ─── Public provider interface ─────────────────────────────────────────────────

/**
 * Search manga by keyword.
 * Pages ≥ 2 are fetched from api.komiku.org (HTMX sub-domain).
 */
async function searchManga(query, page = 1) {
  const url = buildSearchUrl(query, page);
  log.scrape('komiku', 'search', url);
  const $ = await fetchPage(url, { waitFor: 'div.bge', waitMs: 800 });
  const results = _parseSearchCards($);
  // komiku.org doesn't expose standard paginated nav links — we synthesise next/prev
  const pagination = {
    current: page,
    prev: page > 1 ? buildSearchUrl(query, page - 1) : null,
    // Assume there's a next page as long as results returned (10 per page)
    next: results.length >= 10 ? buildSearchUrl(query, page + 1) : null,
    pages: [],
  };
  return { query, page, total: results.length, results, pagination };
}

/**
 * Get manga detail page (metadata + full chapter list).
 */
async function getMangaDetail(url) {
  log.scrape('komiku', 'manga', url);
  const $ = await fetchPage(url, { waitFor: '#Daftar_Chapter tr', waitMs: 600 });
  return _parseMangaPage($);
}

/**
 * Get chapter reader page (images + metadata).
 */
async function getChapter(url) {
  log.scrape('komiku', 'chapter', url);
  const $ = await fetchPage(url, { waitFor: '#Baca_Komik img', waitMs: 500 });
  return _parseChapterPage($);
}

module.exports = {
  name: 'komiku',
  baseUrl: BASE_URL,
  searchManga,
  getMangaDetail,
  getChapter,
};
