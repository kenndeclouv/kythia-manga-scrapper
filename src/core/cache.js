/**
 * Cache service — get/set helpers with per-type TTL logic.
 *
 * TTL policy:
 *   search  →  1 hour   (search results change with new uploads)
 *   manga   →  12 hours (metadata/chapter list relatively stable)
 *   chapter →  7 days   (images are static after publish)
 *
 * All errors are swallowed — a failed cache read is treated as a miss,
 * a failed cache write is logged but does not crash the request.
 */

const CacheEntry = require('../models/CacheEntry');
const { log } = require('./logger');

const TTL_MS = {
  search:  1  * 3_600_000,       // 1 hour
  manga:   12 * 3_600_000,       // 12 hours
  chapter: 7  * 24 * 3_600_000,  // 7 days
};

/**
 * Build a human-readable cache key.
 *
 * @param {'search'|'manga'|'chapter'} type
 * @param {string} source  Provider name
 * @param {...string} parts  Additional segments (query+page, or url)
 * @returns {string}  e.g. "komiku:search:naruto:1"
 */
function buildKey(type, source, ...parts) {
  return [source, type, ...parts].join(':');
}

/**
 * Retrieve a cached entry.
 * Returns `null` on miss, stale data, or any DB error.
 *
 * @param {'search'|'manga'|'chapter'} type
 * @param {string} key
 * @returns {Promise<object|null>}
 */
async function getCache(type, key) {
  try {
    const doc = await CacheEntry.findOne({ key }).lean();
    if (!doc) {
      log.cache('MISS', key);
      return null;
    }

    const age = Date.now() - new Date(doc.last_updated).getTime();
    if (age > TTL_MS[type]) {
      log.cache('STALE', key, `age ${Math.round(age / 60_000)}m`);
      return null;
    }

    log.cache('HIT', key);
    return doc.data;
  } catch (err) {
    log.error('cache', `read failed (${key}): ${err.message}`);
    return null;
  }
}

/**
 * Write (upsert) a cache entry.
 * Failures are logged but never thrown.
 *
 * @param {'search'|'manga'|'chapter'} type
 * @param {string} provider  Provider name (for Atlas filtering)
 * @param {string} key
 * @param {object} data
 */
async function setCache(type, provider, key, data) {
  try {
    await CacheEntry.findOneAndUpdate(
      { key },
      { type, provider, data, last_updated: new Date() },
      { upsert: true }
    );
    log.cache('SET', key);
  } catch (err) {
    log.error('cache', `write failed (${key}): ${err.message}`);
  }
}

module.exports = { buildKey, getCache, setCache };
