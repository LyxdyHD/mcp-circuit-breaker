/**
 * index.ts — mcp-circuit-breaker
 * ─────────────────────────────────────────────────────────────────────────────
 * Entry point.  Spins up an Express server that:
 *
 *   • Forwards all POST /v1/messages traffic to the Anthropic API
 *     (or whichever upstream is configured in .env)
 *   • Applies the circuit-breaker check on every request
 *   • Exposes a /status endpoint for diagnostics
 *   • Exposes a /reset/:hash endpoint to manually clear a hash
 *
 * Usage:
 *   npm run dev          — run in development with ts-node
 *   npm run build && npm start — compile and run production build
 *
 * Environment:
 *   PROXY_PORT           Port to listen on              (default: 3131)
 *   ANTHROPIC_BASE_URL   Upstream API base URL          (default: https://api.anthropic.com)
 *   ANTHROPIC_API_KEY    Your real Anthropic API key    (optional key injection)
 *   LOG_LEVEL            silent | info | verbose        (default: info)
 */

import express from "express";
import { config } from "./config";
import { logger } from "./logger";
import { proxyHandler } from "./proxyHandler";
import { dumpCache, resetHash } from "./circuitBreaker";

// ─── App ──────────────────────────────────────────────────────────────────────

const app = express();

/**
 * Parse JSON bodies.
 * Increase the limit to handle large Anthropic payloads that include
 * long conversation histories or big tool schemas.
 */
app.use(express.json({ limit: "10mb" }));

// ─── Proxy Route ──────────────────────────────────────────────────────────────

/**
 * Primary interception point.
 *
 * Point your agent's ANTHROPIC_BASE_URL to http://localhost:3131
 * (or whatever port you choose).
 *
 * All /v1/messages POST requests will pass through the circuit breaker before
 * being forwarded to the real Anthropic API.
 */
app.post("/v1/messages", proxyHandler);



// ─── Diagnostic Routes ────────────────────────────────────────────────────────

/**
 * GET /status
 * Returns the current state of the in-memory LRU cache so you can see which
 * hashes are being tracked and how many hits they've accumulated.
 *
 * Example: curl http://localhost:3131/status
 */
app.get("/status", (_req, res) => {
  const entries = dumpCache();
  res.json({
    uptime_seconds: Math.floor(process.uptime()),
    tracked_hashes: entries.length,
    entries: entries.map(({ hash, record }) => ({
      hash,
      count: record.count,
      window_started_ms_ago: Date.now() - record.windowStart,
    })),
  });
});

/**
 * DELETE /reset/:hash
 * Manually clears a specific hash from the circuit-breaker cache.
 * Useful when a human has reviewed a repeated pattern and wants to allow it.
 *
 * Example: curl -X DELETE http://localhost:3131/reset/<full-sha256-hash>
 */
app.delete("/reset/:hash", (req, res) => {
  const { hash } = req.params;
  resetHash(hash);
  logger.info(`Hash ${hash.slice(0, 16)}… manually reset via /reset endpoint`);
  res.json({ ok: true, hash });
});

// ─── Catch-all Proxy ──────────────────────────────────────────────────────────

/**
 * Catch-all proxy for any other Anthropic API endpoint (e.g. GET /v1/models).
 * These are forwarded without circuit-breaker logic — only Messages are guarded.
 */
app.all("*", proxyHandler);

// ─── Start ────────────────────────────────────────────────────────────────────

app.listen(config.port, () => {
  logger.banner(
    `mcp-circuit-breaker v1.0.0 — listening on http://localhost:${config.port}`
  );
  logger.info(`Upstream target  : ${config.anthropicBaseUrl}`);
  logger.info(
    `API key inject   : ${config.anthropicApiKey ? "✓ enabled" : "✗ disabled (pass through)"}`
  );
  logger.info(`Log level        : ${config.logLevel}`);
  logger.info("");
  logger.info(
    "Point your agent at this proxy by setting ANTHROPIC_BASE_URL=http://localhost:" +
      config.port
  );
});

export default app;
