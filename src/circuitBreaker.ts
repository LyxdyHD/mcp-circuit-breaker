import { LRUCache } from "lru-cache";
import * as crypto from "crypto";

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * Tracks how many times a specific payload hash has been seen
 * and when the tracking window started.
 */
export interface HitRecord {
  count: number;
  /** Unix timestamp (ms) when the first hit in this window occurred */
  windowStart: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────

/** Maximum number of unique payload hashes to hold in memory at once. */
const CACHE_MAX_ITEMS = 1000;

/** How long (ms) each cache entry lives before being evicted. */
const CACHE_TTL_MS = 2 * 60 * 1000; // 2 minutes

/** Number of identical payload hits within the TTL window that triggers the circuit breaker. */
export const CIRCUIT_BREAKER_THRESHOLD = 3;

// ─── LRU Cache ────────────────────────────────────────────────────────────────

/**
 * In-memory LRU cache keyed by SHA-256 payload hash.
 * Each entry stores a HitRecord tracking repetition count within a time window.
 */
const hitCache = new LRUCache<string, HitRecord>({
  max: CACHE_MAX_ITEMS,
  ttl: CACHE_TTL_MS,
  // Allow stale reads so we can still check the count before eviction
  allowStale: false,
});

// ─── Core Functions ───────────────────────────────────────────────────────────

/**
 * Produces a deterministic SHA-256 hash of a JSON-serialisable payload.
 * The payload is stringified with sorted keys to ensure two objects with
 * the same data but different key insertion order produce the same hash.
 *
 * @param payload - Any JSON-serialisable value (object, array, string, …)
 * @returns A 64-character hex string
 */
export function hashPayload(payload: unknown): string {
  const stable = stableStringify(payload);
  return crypto.createHash("sha256").update(stable, "utf8").digest("hex");
}

/**
 * Recursively stringifies an object with sorted keys so that key order
 * doesn't affect the resulting hash.
 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map(stableStringify).join(",") + "]";
  }
  const sorted = Object.keys(value as Record<string, unknown>)
    .sort()
    .map((k) => {
      const v = (value as Record<string, unknown>)[k];
      return JSON.stringify(k) + ":" + stableStringify(v);
    })
    .join(",");
  return "{" + sorted + "}";
}

/**
 * Records a hit for the given hash and returns whether the circuit breaker
 * should fire (i.e., the hash has been seen ≥ CIRCUIT_BREAKER_THRESHOLD times
 * within the active 2-minute window).
 *
 * @param hash - SHA-256 hex hash of the intercepted payload
 * @returns `true` if the circuit breaker threshold has been reached
 */
export function recordHit(hash: string): boolean {
  const now = Date.now();
  const existing = hitCache.get(hash);

  if (!existing) {
    // First time we've seen this hash — start a new window
    hitCache.set(hash, { count: 1, windowStart: now });
    return false;
  }

  // Increment the count within the current window
  existing.count += 1;
  hitCache.set(hash, existing); // refresh TTL

  console.log(
    `[CircuitBreaker] Hash ${hash.slice(0, 12)}… hit ${existing.count}/${CIRCUIT_BREAKER_THRESHOLD} ` +
      `(window started ${Math.round((now - existing.windowStart) / 1000)}s ago)`
  );

  return existing.count >= CIRCUIT_BREAKER_THRESHOLD;
}

/**
 * Resets the hit counter for a given hash.
 * Useful in tests or when an operator manually clears a loop.
 *
 * @param hash - SHA-256 hex hash to clear
 */
export function resetHash(hash: string): void {
  hitCache.delete(hash);
}

/**
 * Returns a snapshot of every currently-tracked hash and its hit record.
 * Useful for the /status diagnostic endpoint.
 */
export function dumpCache(): Array<{ hash: string; record: HitRecord }> {
  const entries: Array<{ hash: string; record: HitRecord }> = [];
  hitCache.forEach((record, hash) => {
    entries.push({ hash, record });
  });
  return entries;
}
