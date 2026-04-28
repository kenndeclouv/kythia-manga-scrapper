const { Router } = require('express');
const controller = require('../controllers/mangaController');
const { browserStatus } = require('../core/browser');
const { dbStatus } = require('../core/db');

const router = Router();

/**
 * GET /
 *
 * Get all endpoints.
 */
router.get('/', (_req, res) => {
  res.json({
    name: 'Manga Scraper API',
    version: require('../../package.json').version,
    providers: controller.listProviders(),
    endpoints: [
      {
        method: 'GET',
        path: '/search',
        description: 'Search manga by keyword.',
        params: [
          { name: 'q',        type: 'string', required: true,  default: null,          description: 'Search keyword.' },
          { name: 'page',     type: 'number', required: false, default: 1,             description: 'Page number.' },
          { name: 'source',   type: 'string', required: false, default: 'mangasusuku', description: 'Provider name.' },
          { name: 'nocache',  type: '0|1',    required: false, default: 0,             description: 'Set to 1 to bypass cache and force a fresh scrape.' },
        ],
        example: '/search?q=one+piece&page=1&source=komiku',
      },
      {
        method: 'GET',
        path: '/manga',
        description: 'Get manga metadata and full chapter list.',
        params: [
          { name: 'url',      type: 'string', required: true,  default: null,          description: 'Full URL of the manga detail page.' },
          { name: 'source',   type: 'string', required: false, default: 'mangasusuku', description: 'Provider name (must match the URL domain).' },
          { name: 'nocache',  type: '0|1',    required: false, default: 0,             description: 'Set to 1 to bypass cache.' },
        ],
        example: '/manga?url=https://mangasusuku.com/komik/big-guy/&source=mangasusuku',
      },
      {
        method: 'GET',
        path: '/chapter',
        description: 'Get all image URLs and navigation metadata for a chapter.',
        params: [
          { name: 'url',      type: 'string', required: true,  default: null,          description: 'Full URL of the chapter reading page.' },
          { name: 'source',   type: 'string', required: false, default: 'mangasusuku', description: 'Provider name (must match the URL domain).' },
          { name: 'nocache',  type: '0|1',    required: false, default: 0,             description: 'Set to 1 to bypass cache.' },
        ],
        example: '/chapter?url=https://mangasusuku.com/big-guy-chapter-1/',
      },
      {
        method: 'GET',
        path: '/health',
        description: 'Liveness check. Returns browser and database status.',
        params: [],
        example: '/health',
      },
    ],
  });
});

/**
 * GET /search?q=<keyword>&page=<n>&source=<provider>
 *
 * Search manga by keyword.
 *
 * @queryParam q       {string}  Required. Search keyword.
 * @queryParam page    {number}  Optional. Page number (default: 1).
 * @queryParam source  {string}  Optional. Provider name (default: "mangasusuku").
 */
router.get('/search', controller.search);

/**
 * GET /manga?url=<manga_detail_url>&source=<provider>
 *
 * Get manga detail page: metadata + full chapter list.
 *
 * @queryParam url     {string}  Required. URL of the manga detail page.
 * @queryParam source  {string}  Optional. Provider name (default: "mangasusuku").
 */
router.get('/manga', controller.mangaDetail);

/**
 * GET /chapter?url=<chapter_url>&source=<provider>
 *
 * Get chapter reader page: all images + navigation metadata.
 *
 * @queryParam url     {string}  Required. URL of the chapter page.
 * @queryParam source  {string}  Optional. Provider name (default: "mangasusuku").
 */
router.get('/chapter', controller.chapter);

/**
 * GET /health
 *
 * Liveness check. Returns browser status and registered providers.
 */
router.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    browser: browserStatus(),
    database: dbStatus(),
    providers: controller.listProviders(),
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
