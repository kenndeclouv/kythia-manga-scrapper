/**
 * Provider: mangasusuku.com
 *
 * Exports three functions with a standardised interface shared by all providers:
 *   searchManga(query, page)  → { query, page, total, results, pagination }
 *   getMangaDetail(url)       → { url, title, alternativeTitle, cover, … }
 *   getChapter(url)           → { url, chapterTitle, images, … }
 *
 * DOM references:
 *   search.html  – search results grid
 *   komik.html   – manga detail / chapter list page
 *   dom.html     – chapter reader page
 */

const { fetchPage } = require('../core/browser');
const { log } = require('../core/logger');

const BASE_URL = 'https://mangasusuku.com';

// ─── Internal URL builders ─────────────────────────────────────────────────────

function buildSearchUrl(query, page) {
  const q = encodeURIComponent(query);
  return page > 1 ? `${BASE_URL}/page/${page}/?s=${q}` : `${BASE_URL}/?s=${q}`;
}

// ─── Internal parsers ──────────────────────────────────────────────────────────

/**
 * Search results grid.
 *
 * .listupd > .bs > .bsx
 *   > a[href, title]
 *     > .limit > .status   ← status badge
 *     > .limit > img       ← cover thumbnail
 *   > .bigor > .tt         ← title text (fallback)
 *   > .bigor .epxs         ← latest chapter badge
 */
function _parseSearchCards($) {
  const results = [];

  $('.listupd .bs').each((_, el) => {
    const bsx = $(el).find('.bsx');
    const anchor = bsx.find('> a').first();

    const url = anchor.attr('href') || null;
    const title = anchor.attr('title') || bsx.find('.tt').text().trim() || null;

    const imgEl = bsx.find('img').first();
    const thumbnail = imgEl.attr('data-src') || imgEl.attr('src') || null;

    const status = bsx.find('.limit .status').text().trim() || null;
    const type =
      bsx.find('.limit .type').text().trim() ||
      bsx.find('.typename').text().trim() ||
      null;

    const latestChapter =
      bsx.find('.epxs').text().trim() ||
      bsx.find('.bt .tx').text().trim() ||
      null;

    if (url) results.push({ title, url, thumbnail, status, type, latestChapter });
  });

  return results;
}

/**
 * WordPress paginated navigation.
 *
 * .pagination > span.page-numbers.current  ← active page
 * .pagination > a.prev.page-numbers        ← previous
 * .pagination > a.next.page-numbers        ← next
 * .pagination > a.page-numbers             ← page links
 * <head> <link rel="next">                 ← fallback
 */
function _parsePagination($) {
  const pagination = { current: null, prev: null, next: null, pages: [] };

  const cur = $('.pagination span.page-numbers.current');
  if (cur.length) pagination.current = parseInt(cur.text().trim(), 10) || null;

  const prevA = $('.pagination a.prev.page-numbers');
  if (prevA.length) pagination.prev = prevA.attr('href') || null;

  const nextA = $('.pagination a.next.page-numbers');
  if (nextA.length) pagination.next = nextA.attr('href') || null;

  $('.pagination a.page-numbers:not(.prev):not(.next)').each((_, el) => {
    const href = $(el).attr('href');
    const num = parseInt($(el).text().trim(), 10);
    if (href && !Number.isNaN(num)) pagination.pages.push({ page: num, url: href });
  });

  // <link rel="next"> fallback
  if (!pagination.next) {
    const headNext = $('head link[rel="next"]').attr('href');
    if (headNext) pagination.next = headNext;
  }

  return pagination;
}

/**
 * Manga detail / komik homepage.
 *
 * DOM (komik.html – https://mangasusuku.com/komik/big-guy/):
 *   .seriestuheader h1.entry-title       ← title
 *   .seriestuheader .seriestualt         ← alternative titles
 *   .seriestucontl .thumb img            ← cover
 *   .entry-content.entry-content-single  ← synopsis
 *   .infotable tr                        ← key/value metadata rows
 *   .seriestugenre a                     ← genres
 *   .lastend .inepcx a                   ← first / latest chapter
 *   #chapterlist ul li[data-num]         ← chapter list
 *     .eph-num a[href]  .chapternum  .chapterdate
 */
function _parseMangaPage($) {
  const title = $('.seriestuheader h1.entry-title').text().trim() || null;
  const alternativeTitle = $('.seriestuheader .seriestualt').text().trim() || null;

  const thumbEl = $('.seriestucontl .thumb img').first();
  const cover = thumbEl.attr('data-src') || thumbEl.attr('src') || null;

  const synopsis = $('.entry-content.entry-content-single').text().trim() || null;

  // Info table → normalised key/value object
  const info = {};
  $('.infotable tr').each((_, row) => {
    const cells = $(row).find('td');
    if (cells.length < 2) return;
    const key = $(cells[0]).text().trim().toLowerCase().replace(/\s+/g, '_');
    const val = $(cells[1]).text().trim();
    if (key && val) info[key] = val;
  });

  const genres = [];
  $('.seriestugenre a').each((_, el) => {
    const label = $(el).text().trim();
    const href = $(el).attr('href') || null;
    if (label) genres.push({ label, url: href });
  });

  const firstChapter = $('.lastend .inepcx').first().find('a').attr('href') || null;
  const latestChapter = $('.lastend .inepcx').last().find('a').attr('href') || null;

  const chapters = [];
  $('#chapterlist ul li').each((_, el) => {
    const li = $(el);
    const num = li.attr('data-num') ? parseInt(li.attr('data-num'), 10) : null;
    const anchor = li.find('.eph-num a');
    const url = anchor.attr('href') || null;
    const label = li.find('.chapternum').text().trim() || null;
    const date = li.find('.chapterdate').text().trim() || null;
    if (url) chapters.push({ num, label, url, date });
  });

  // Site lists newest→oldest; we reverse so index 0 = Chapter 1
  chapters.reverse();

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
 * Chapter reader page.
 *
 * DOM (dom.html – https://mangasusuku.com/big-guy-chapter-24/):
 *   #readerarea img.ts-main-image   ← page images
 *   .headpost h1                    ← chapter title
 *   .headpost .allc a               ← series link
 *   .ts-breadcrumb ol li            ← breadcrumb fallback
 *   .ch-prev-btn / .ch-next-btn     ← navigation
 *   #select-paged option            ← total pages
 *   #chapter option                 ← chapter dropdown
 */
function _parseChapterPage($) {
  const images = [];
  $('#readerarea img').each((_, el) => {
    const img = $(el);
    const src = img.attr('data-src') || img.attr('src') || null;
    if (!src) return;

    const index = parseInt(img.attr('data-index'), 10);
    const server = img.attr('data-server') || null;
    const alt = img.attr('alt') || null;

    images.push({
      index: Number.isNaN(index) ? images.length : index,
      src,
      server,
      alt,
    });
  });
  images.sort((a, b) => a.index - b.index);

  const chapterTitle = $('.headpost h1').text().trim() || null;

  let seriesTitle = null;
  let seriesUrl = null;
  const allcAnchors = $('.headpost .allc a');
  if (allcAnchors.length) {
    const a = allcAnchors.first();
    seriesTitle = a.text().trim() || null;
    seriesUrl = a.attr('href') || null;
  }

  // Fallback: second-to-last breadcrumb item
  if (!seriesTitle) {
    const bc = $('.ts-breadcrumb ol li');
    if (bc.length >= 2) {
      const item = $(bc.get(bc.length - 2));
      const a = item.find('a');
      seriesTitle = a.text().trim() || item.text().trim() || null;
      seriesUrl = a.attr('href') || null;
    }
  }

  const prevChapter = $('.ch-prev-btn').attr('href') || null;
  const nextChapter = $('.ch-next-btn').attr('href') || null;
  const totalPages = $('#select-paged option').length || images.length;

  const chapterList = [];
  $('#chapter option').each((_, el) => {
    const opt = $(el);
    const chUrl = opt.val();
    const label = opt.text().trim();
    if (chUrl) chapterList.push({ label, url: chUrl });
  });

  return {
    chapterTitle,
    seriesTitle,
    seriesUrl,
    prevChapter,
    nextChapter,
    totalPages,
    imageCount: images.length,
    images,
    chapterList,
  };
}

// ─── Public provider interface ─────────────────────────────────────────────────

/**
 * Search manga by keyword.
 * @param {string} query
 * @param {number} page
 * @returns {Promise<object>}
 */
async function searchManga(query, page = 1) {
  const url = buildSearchUrl(query, page);
  log.scrape('mangasusuku', 'search', url);

  const $ = await fetchPage(url, { waitFor: '.listupd .bs', waitMs: 500 });

  const results = _parseSearchCards($);
  const pagination = _parsePagination($);
  if (!pagination.current) pagination.current = page;

  return { query, page, total: results.length, results, pagination };
}

/**
 * Get manga detail page (metadata + chapter list).
 * @param {string} url  Full URL, e.g. https://mangasusuku.com/komik/big-guy/
 * @returns {Promise<object>}
 */
async function getMangaDetail(url) {
  log.scrape('mangasusuku', 'manga', url);
  const $ = await fetchPage(url, { waitFor: '#chapterlist ul li', waitMs: 500 });
  return _parseMangaPage($);
}

/**
 * Get chapter reader page (images + metadata).
 * @param {string} url  Full URL, e.g. https://mangasusuku.com/big-guy-chapter-24/
 * @returns {Promise<object>}
 */
async function getChapter(url) {
  log.scrape('mangasusuku', 'chapter', url);
  const $ = await fetchPage(url, { waitFor: '#readerarea img', waitMs: 800 });
  return _parseChapterPage($);
}

module.exports = {
  name: 'mangasusuku',
  baseUrl: BASE_URL,
  searchManga,
  getMangaDetail,
  getChapter,
};
