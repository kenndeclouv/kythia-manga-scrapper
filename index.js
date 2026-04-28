require('dotenv').config();

const express = require('express');
const cors = require('cors');
const apiRouter = require('./src/routes/api');
const { getBrowser, closeBrowser } = require('./src/core/browser');
const { connectDB, closeDB } = require('./src/core/db');
const { log } = require('./src/core/logger');

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Middleware ────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());

// ─── Routes ────────────────────────────────────────────────────────────────────
app.use('/', apiRouter);

// ─── 404 ───────────────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found.' });
});

// ─── Graceful shutdown ─────────────────────────────────────────────────────────
async function shutdown() {
  log.shutdown('Closing browser and database...');
  await Promise.allSettled([closeBrowser(), closeDB()]);
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// ─── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  log.banner(PORT);
});

// Pre-warm browser and connect to MongoDB in parallel — both are non-fatal
getBrowser()
  .then(() => log.success('browser', 'Headless Chrome pre-warmed'))
  .catch((err) => log.warn('browser', `Pre-warm failed: ${err.message}`));

connectDB();
