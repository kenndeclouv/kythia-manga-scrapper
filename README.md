# Manga Scraper API

A Node.js REST API for scraping manga websites — search manga, get details, and extract full chapter images.

Built with **Puppeteer** (headless Chrome) + **stealth plugin** to bypass Cloudflare protections, and **Cheerio** for fast HTML parsing.

---

## Features

- **Provider Pattern**: Easily add support for new manga sites.
- **Stealth Mode**: Leverages puppeteer-extra-plugin-stealth to mimic real browser behavior.
- **Shared Browser Pool**: Reuses browser instances for efficiency.
- **RESTful Endpoints**: Clean JSON responses for search, metadata, and images.

---

## Installation

```bash
npm install
# or
bun install
```

Make sure Google Chrome/Chromium is installed (default: `/usr/bin/google-chrome`).  
If your path is different, set the `CHROME_PATH` environment variable:
```bash
CHROME_PATH=/usr/bin/chromium node index.js
```

---

## Running the Server

```bash
# Production
npm start
# or
node index.js

# Development (auto-reload)
npm run dev
```

The server runs at `http://localhost:3000`.  
You can change the port via the `PORT` env var: `PORT=8080 node index.js`.

---

## API Endpoints

### `GET /health`

Check server and browser status.

**Response:**
```json
{
  "status": "ok",
  "browser": "connected",
  "providers": ["mangasusuku", "komiku"],
  "timestamp": "2026-04-24T06:46:36.402Z"
}
```

---

### `GET /search`

Search for manga by keyword across supported providers.

**Query Parameters:**

| Param    | Type   | Required | Default        | Description                |
|----------|--------|----------|----------------|----------------------------|
| `q`      | string | ✅       | —              | Search keyword             |
| `page`   | number | ❌       | `1`            | Page number                |
| `source` | string | ❌       | `mangasusuku` | Provider name (source site) |

**Sample Request:**
```
GET /search?q=naruto&source=komiku
```

---

### `GET /manga`

Retrieve manga details, metadata, and the full list of available chapters.

**Query Parameters:**

| Param    | Type   | Required | Description                                      |
|----------|--------|----------|--------------------------------------------------|
| `url`    | string | ✅       | The full URL of the manga detail page            |
| `source` | string | ❌       | Provider name (must match the URL's domain)      |

**Sample Request:**
```
GET /manga?url=https://komiku.id/manga/one-piece/&source=komiku
```

---

### `GET /chapter`

Extract all image URLs and navigation metadata from a chapter reading page.

**Query Parameters:**

| Param    | Type   | Required | Description                                      |
|----------|--------|----------|--------------------------------------------------|
| `url`    | string | ✅       | The full URL of the chapter page                 |
| `source` | string | ❌       | Provider name (must match the URL's domain)      |

**Sample Request:**
```
GET /chapter?url=https://mangasusuku.com/big-guy-chapter-24/
```

**Response Fields:**

| Field          | Type             | Description                                   |
|----------------|------------------|-----------------------------------------------|
| `chapterTitle` | string \| null   | Full title of the chapter                     |
| `seriesTitle`  | string \| null   | Name of the manga series                      |
| `seriesUrl`    | string \| null   | URL back to the manga detail page             |
| `prevChapter`  | string \| null   | URL of the previous chapter                   |
| `nextChapter`  | string \| null   | URL of the next chapter                       |
| `totalPages`   | number \| null   | Total pages (if available)                    |
| `imageCount`   | number           | Number of images successfully scraped         |
| `images`       | array            | List of image objects (`index`, `src`, `alt`) |
| `chapterList`  | array \| null    | Full chapter list (provider dependent)        |

---

## Project Structure

```
manga-scrapper/
├── src/
│   ├── core/
│   │   └── browser.js          ← Puppeteer pool & page fetch utility
│   ├── providers/
│   │   ├── mangasusuku.js      ← Scraper logic for mangasusuku.com
│   │   └── komiku.js           ← Scraper logic for komiku.id
│   ├── controllers/
│   │   └── mangaController.js  ← Maps requests to providers & handles errors
│   └── routes/
│       └── api.js              ← Express route definitions
├── index.js                    ← Entry point: middleware, routing, server start
├── package.json
└── README.md
```

---

## Adding a New Provider

The project uses a **Provider Pattern**, making it easy to add new sites without touching core API logic:

1.  **Create a new provider file** in `src/providers/yoursite.js` following the standard interface:
    ```js
    async function searchManga(query, page) { /* ... */ }
    async function getMangaDetail(url)      { /* ... */ }
    async function getChapter(url)          { /* ... */ }

    module.exports = { 
      name: 'yoursite', 
      baseUrl: 'https://yoursite.com', 
      searchManga, 
      getMangaDetail, 
      getChapter 
    };
    ```

2.  **Register it** in `src/controllers/mangaController.js`:
    ```js
    const PROVIDERS = {
      mangasusuku: require('../providers/mangasusuku'),
      komiku:      require('../providers/komiku'),
      yoursite:    require('../providers/yoursite'), // Add your new provider here
    };
    ```

---

## Technical Notes

-   **Headless Browser Pooling**: A single Chrome instance is maintained and shared across requests to minimize memory overhead.
-   **Lazy Loading Support**: The scraper handles images loaded via `data-src` or other lazy-loading mechanisms.
-   **Resilience**: The browser instance automatically restarts if it crashes or disconnects.
