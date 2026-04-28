const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
const cheerio = require('cheerio');

puppeteer.use(StealthPlugin());

const CHROME_PATH = process.env.CHROME_PATH || '/usr/bin/google-chrome';

// ─── Singleton browser pool ────────────────────────────────────────────────────
let _browser = null;

async function getBrowser() {
  if (_browser?.isConnected()) return _browser;

  _browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--ignore-certificate-errors',
      '--window-size=1280,800',
    ],
  });

  // Auto-recreate on crash
  _browser.on('disconnected', () => {
    _browser = null;
  });

  return _browser;
}

/**
 * Fetch a URL with a real headless Chrome session and return a Cheerio instance.
 *
 * @param {string} url
 * @param {object} options
 * @param {string} [options.waitFor]   - CSS selector to wait for before extracting HTML.
 * @param {number} [options.waitMs=0]  - Extra delay (ms) after page settles.
 * @returns {Promise<cheerio.CheerioAPI>}
 */
async function fetchPage(url, { waitFor = null, waitMs = 0 } = {}) {
  const browser = await getBrowser();
  const page = await browser.newPage();

  try {
    await page.setViewport({ width: 1280, height: 800 });

    // Block media and fonts — we only need HTML
    await page.setRequestInterception(true);
    page.on('request', (req) => {
      if (['media', 'font'].includes(req.resourceType())) {
        req.abort();
      } else {
        req.continue();
      }
    });

    await page.goto(url, { waitUntil: 'networkidle2', timeout: 40000 });

    if (waitFor) {
      await page.waitForSelector(waitFor, { timeout: 10000 }).catch(() => { });
    }

    if (waitMs > 0) {
      await new Promise((r) => setTimeout(r, waitMs));
    }

    const html = await page.content();
    return cheerio.load(html);
  } finally {
    await page.close();
  }
}

/**
 * Close the shared browser (used on graceful shutdown).
 */
async function closeBrowser() {
  if (_browser) {
    await _browser.close().catch(() => { });
    _browser = null;
  }
}

/**
 * Returns whether the browser singleton is alive.
 * @returns {'connected' | 'idle'}
 */
function browserStatus() {
  return _browser?.isConnected() ? 'connected' : 'idle';
}

module.exports = { getBrowser, fetchPage, closeBrowser, browserStatus };
