/**
 * MongoDB singleton connection.
 *
 * Call connectDB() once on server start (index.js).
 * If Mongo is unreachable the server keeps running — all cache reads will
 * simply return null (miss) and the API falls back to scraping live.
 */

const mongoose = require('mongoose');
const { log } = require('./logger');

const MONGO_URI = process.env.MONGO_URI;

let _connected = false;

async function connectDB() {
  if (!MONGO_URI) {
    log.warn('mongo', 'MONGO_URI not set — running without cache.');
    return;
  }

  try {
    await mongoose.connect(MONGO_URI, { dbName: 'manga-scraper' });
    _connected = true;
    log.db('connected', MONGO_URI.replace(/\/\/.*@/, '//***@')); // redact credentials
  } catch (err) {
    log.db('disconnected', err.message);
    log.warn('mongo', 'Server will run without cache.');
  }
}

async function closeDB() {
  if (_connected) {
    await mongoose.connection.close().catch(() => {});
    _connected = false;
    log.db('disconnected', 'connection closed');
  }
}

function dbStatus() {
  return _connected ? 'connected' : 'disconnected';
}

module.exports = { connectDB, closeDB, dbStatus };
