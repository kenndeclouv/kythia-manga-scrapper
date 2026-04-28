/**
 * CacheEntry — single collection for all cached responses.
 *
 * Fields:
 *   key          Unique human-readable key:  "source:type:param"
 *                  e.g.  "komiku:search:naruto:1"
 *                         "mangasusuku:manga:https://mangasusuku.com/komik/big-guy/"
 *                         "komiku:chapter:https://komiku.org/big-guy-chapter-24/"
 *   type         "search" | "manga" | "chapter"
 *   provider     Provider name string (e.g. "komiku", "mangasusuku")
 *   data         Raw response object (Mixed — flexible per-provider shape)
 *   last_updated Timestamp written on every cache save
 */

const mongoose = require('mongoose');

const cacheEntrySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    type: { type: String, enum: ['search', 'manga', 'chapter'], required: true },
    provider: { type: String, required: true },
    data: { type: mongoose.Schema.Types.Mixed, required: true },
    last_updated: { type: Date, required: true, default: Date.now },
  },
  { timestamps: false, versionKey: false }
);

module.exports = mongoose.model('CacheEntry', cacheEntrySchema);
