/**
 * Logger — colorized, badge-style terminal output.
 *
 * Exports:
 *   log.info(tag, msg)     →  [ INFO ]  tag  msg
 *   log.success(tag, msg)  →  [  OK  ]  tag  msg
 *   log.warn(tag, msg)     →  [ WARN ]  tag  msg
 *   log.error(tag, msg)    →  [ ERR! ]  tag  msg
 *   log.cache(action, key) →  [CACHE ]  action  key   (HIT/MISS/SET/STALE)
 *   log.scrape(tag, url)   →  [ WEB  ]  tag  url
 *   log.db(msg)            →  [  DB  ]  msg
 *   log.server(msg)        →  [ HTTP ]  msg
 *   log.shutdown(msg)      →  [ BYE  ]  msg
 *   log.banner(port)       →  startup banner
 */

// ── ANSI primitives ─────────────────────────────────────────────────────────────
const R = '\x1b[0m';   // reset
const B = '\x1b[1m';   // bold
const D = '\x1b[2m';   // dim

const fg = {
  black:   '\x1b[30m',
  red:     '\x1b[31m',
  green:   '\x1b[32m',
  yellow:  '\x1b[33m',
  blue:    '\x1b[34m',
  magenta: '\x1b[35m',
  cyan:    '\x1b[36m',
  white:   '\x1b[37m',
  gray:    '\x1b[90m',
};

const bg = {
  red:     '\x1b[41m',
  green:   '\x1b[42m',
  yellow:  '\x1b[43m',
  blue:    '\x1b[44m',
  magenta: '\x1b[45m',
  cyan:    '\x1b[46m',
  white:   '\x1b[47m',
};

// ── Helpers ─────────────────────────────────────────────────────────────────────

/** HH:MM:SS timestamp, dimmed */
function ts() {
  return `${D}${fg.gray}${new Date().toTimeString().slice(0, 8)}${R}`;
}

/** Render a fixed-width colored badge: ` LABEL ` */
function badge(bgColor, textColor, label) {
  return `${B}${bg[bgColor]}${textColor} ${label.padEnd(5)} ${R}`;
}

/** Dim a string */
function dim(s) { return `${D}${fg.gray}${s}${R}`; }

/** Colorize a tag like [komiku] */
function tag(name, color = fg.cyan) { return `${B}${color}${name}${R}`; }

// ── Line builders ───────────────────────────────────────────────────────────────

function line(badgeStr, tagStr, msg) {
  return `${ts()} ${badgeStr}  ${tagStr}  ${msg}`;
}

// ── Cache action color map ───────────────────────────────────────────────────────
const CACHE_ACTION_COLOR = {
  HIT:   fg.green,
  SET:   fg.cyan,
  MISS:  fg.yellow,
  STALE: fg.yellow,
};

// ── Public API ───────────────────────────────────────────────────────────────────
const log = {
  /**
   * Generic informational message.
   * @param {string} tagName  e.g. 'server' or 'komiku'
   * @param {string} msg
   */
  info(tagName, msg) {
    console.log(line(
      badge('cyan', fg.black, 'INFO'),
      tag(`[${tagName}]`, fg.cyan),
      msg,
    ));
  },

  /**
   * Success / positive outcome.
   * @param {string} tagName
   * @param {string} msg
   */
  success(tagName, msg) {
    console.log(line(
      badge('green', fg.black, 'OK'),
      tag(`[${tagName}]`, fg.green),
      `${fg.green}${msg}${R}`,
    ));
  },

  /**
   * Non-fatal warning.
   * @param {string} tagName
   * @param {string} msg
   */
  warn(tagName, msg) {
    console.warn(line(
      badge('yellow', fg.black, 'WARN'),
      tag(`[${tagName}]`, fg.yellow),
      `${fg.yellow}${msg}${R}`,
    ));
  },

  /**
   * Error — request failed or exception caught.
   * @param {string} tagName
   * @param {string} msg
   */
  error(tagName, msg) {
    console.error(line(
      badge('red', fg.white, 'ERR!'),
      tag(`[${tagName}]`, fg.red),
      `${fg.red}${msg}${R}`,
    ));
  },

  /**
   * Cache operation — HIT, MISS, SET, STALE.
   * @param {'HIT'|'MISS'|'SET'|'STALE'} action
   * @param {string} key
   * @param {string} [extra]  Optional extra info (e.g. age)
   */
  cache(action, key, extra = '') {
    const color = CACHE_ACTION_COLOR[action] ?? fg.white;
    const actionStr = `${B}${color}${action.padEnd(5)}${R}`;
    const extraStr = extra ? `  ${dim(extra)}` : '';
    console.log(line(
      badge('magenta', fg.white, 'CACHE'),
      actionStr,
      `${dim(key)}${extraStr}`,
    ));
  },

  /**
   * Outbound HTTP scrape request.
   * @param {string} provider  Provider name e.g. 'komiku'
   * @param {'search'|'manga'|'chapter'} type
   * @param {string} url
   */
  scrape(provider, type, url) {
    const typeColor = { search: fg.blue, manga: fg.magenta, chapter: fg.cyan }[type] ?? fg.gray;
    const typeStr = `${B}${typeColor}${type}${R}`;
    console.log(line(
      badge('blue', fg.white, 'WEB'),
      tag(`[${provider}]`, fg.blue),
      `${typeStr}  ${dim('→')}  ${url}`,
    ));
  },

  /**
   * Database events (connect, disconnect, errors).
   * @param {'connected'|'disconnected'|'error'} state
   * @param {string} [detail]
   */
  db(state, detail = '') {
    const isOk = state === 'connected';
    const color = isOk ? fg.green : fg.yellow;
    const stateStr = `${B}${color}${state}${R}`;
    const detailStr = detail ? `  ${dim(detail)}` : '';
    console.log(line(
      badge('blue', fg.white, 'DB'),
      tag('[mongo]', fg.blue),
      `${stateStr}${detailStr}`,
    ));
  },

  /**
   * HTTP request summary (called from error handlers).
   * @param {string} method
   * @param {string} path
   * @param {number} status
   */
  http(method, path, status) {
    const statusColor = status >= 500 ? fg.red : status >= 400 ? fg.yellow : fg.green;
    const statusStr = `${B}${statusColor}${status}${R}`;
    console.log(line(
      badge('white', fg.black, 'HTTP'),
      `${B}${fg.white}${method.padEnd(6)}${R}`,
      `${statusStr}  ${dim(path)}`,
    ));
  },

  /**
   * Graceful shutdown notification.
   * @param {string} msg
   */
  shutdown(msg) {
    console.log(line(
      badge('yellow', fg.black, 'BYE'),
      tag('[server]', fg.yellow),
      `${fg.yellow}${msg}${R}`,
    ));
  },

  /**
   * Startup banner printed when the server boots.
   * @param {number|string} port
   * @param {string[]} providers  List of registered provider names
   */
  banner(port, providers = []) {
    const divider = `${D}${fg.gray}${'─'.repeat(52)}${R}`;
    const providerList = providers.map(p => `${fg.cyan}${p}${R}`).join(`${fg.gray}, ${R}`);

    console.log('');
    console.log(divider);
    console.log(`  ${B}${fg.magenta}🗂  Manga Scraper API${R}`);
    console.log(`  ${D}${fg.gray}http://localhost:${port}${R}`);
    console.log(divider);
    console.log(`  ${B}${fg.white}Endpoints${R}`);
    console.log(`  ${fg.cyan}GET${R}  ${fg.gray}/search?q=<keyword>${R}`);
    console.log(`  ${fg.cyan}GET${R}  ${fg.gray}/manga?url=<url>${R}`);
    console.log(`  ${fg.cyan}GET${R}  ${fg.gray}/chapter?url=<url>${R}`);
    console.log(`  ${fg.cyan}GET${R}  ${fg.gray}/health${R}`);
    console.log(divider);
    if (providers.length) {
      console.log(`  ${B}${fg.white}Providers${R}  ${providerList}`);
      console.log(divider);
    }
    console.log('');
  },
};

// Also export raw ANSI helpers for one-off colorizing
module.exports = { log, fg, bg, B, D, R, dim, tag };