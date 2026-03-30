/**
 * proxyHandler.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Express middleware that:
 *   1. Reads and buffers the incoming request body.
 *   2. Extracts tool-call payloads from the Anthropic Messages API body.
 *   3. Runs the circuit-breaker check.
 *   4. Either forwards the request to the real Anthropic API, or returns
 *      the synthetic circuit-breaker response.
 */

import { Request, Response, NextFunction } from "express";
import axios, { AxiosError } from "axios";
import { hashPayload, recordHit } from "./circuitBreaker";
import { buildCircuitBreakerResponse } from "./syntheticResponse";
import { config } from "./config";
import { logger } from "./logger";

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * Represents a single tool-use content block inside an Anthropic Messages
 * request body.
 */
interface ToolUseBlock {
  type: "tool_use";
  id?: string;
  name?: string;
  input?: unknown;
}

/**
 * Minimal shape of an Anthropic /v1/messages request body.
 * We only care about the `tools` and `messages` fields for hashing.
 */
interface MessagesRequestBody {
  model?: string;
  messages?: Array<{
    role?: string;
    content?: unknown; // string or array of content blocks
  }>;
  tools?: unknown[];
  [key: string]: unknown;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Extracts the portion of the request body that is meaningful for loop
 * detection: the last assistant message's tool_use blocks (if any), plus
 * the declared tools list.
 *
 * Falls back to hashing the entire body if no tool-use blocks are found,
 * so that non-tool repetition is also caught.
 */
function extractHashablePayload(body: MessagesRequestBody): unknown {
  if (!body.messages || !Array.isArray(body.messages)) {
    return body; // Fallback: hash the whole body
  }

  // Find the last message — that's what the LLM most recently tried to do
  const lastMessage = body.messages[body.messages.length - 1];
  const content = lastMessage?.content;

  // If content is an array, pull out tool_use blocks
  if (Array.isArray(content)) {
    const toolUseBlocks = content.filter(
      (block): block is ToolUseBlock =>
        block !== null &&
        typeof block === "object" &&
        (block as { type?: string }).type === "tool_use"
    );

    if (toolUseBlocks.length > 0) {
      // Hash: tool name(s) + their inputs + the available tools schema
      return {
        toolCalls: toolUseBlocks.map((b) => ({
          name: b.name,
          input: b.input,
        })),
        toolsSchema: body.tools,
      };
    }
  }

  // No tool-use blocks — hash content + model to detect prompt loops
  return {
    lastMessageContent: content,
    model: body.model,
  };
}

// ─── Middleware ───────────────────────────────────────────────────────────────

/**
 * Main proxy middleware.
 *
 * Attach to Express routes that should be circuit-breaker-guarded:
 *   app.use('/v1/messages', proxyHandler);
 */
export async function proxyHandler(
  req: Request,
  res: Response,
  _next: NextFunction
): Promise<void> {
  const requestId = (req.headers["x-request-id"] as string) ?? undefined;

  logger.verbose(`→ Incoming ${req.method} ${req.path}`, {
    requestId,
    contentLength: req.headers["content-length"],
  });

  // ── 1. Parse body ──────────────────────────────────────────────────────────
  let body: MessagesRequestBody;
  try {
    body = req.body as MessagesRequestBody;
  } catch {
    res.status(400).json({ error: "Invalid JSON body" });
    return;
  }

  // ── 2. Extract payload and compute hash ───────────────────────────────────
  const hashablePayload = extractHashablePayload(body);
  const hash = hashPayload(hashablePayload);

  logger.verbose(`  Hash: ${hash.slice(0, 24)}…`);

  // ── 3. Circuit-breaker check ───────────────────────────────────────────────
  const tripped = recordHit(hash);

  if (tripped) {
    logger.trip(hash);
    const synthetic = buildCircuitBreakerResponse(requestId);
    res.status(200).json(synthetic);
    return;
  }

  // ── 4. Forward to Anthropic ────────────────────────────────────────────────
  const targetUrl = `${config.anthropicBaseUrl}${req.path}`;
  logger.info(`  → Forwarding request to ${targetUrl}`);

  // Build forwarded headers — strip hop-by-hop headers, inject API key
  const forwardHeaders: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.headers)) {
    const lower = key.toLowerCase();
    if (
      lower === "host" ||
      lower === "content-length" ||
      lower === "transfer-encoding" ||
      lower === "connection"
    ) {
      continue; // Drop hop-by-hop / auto-managed headers
    }
    if (Array.isArray(value)) {
      forwardHeaders[key] = value.join(", ");
    } else if (value !== undefined) {
      forwardHeaders[key] = value;
    }
  }

  // Inject real API key if configured (allows downstream agents to use a
  // placeholder key pointing at this proxy)
  if (config.anthropicApiKey) {
    forwardHeaders["x-api-key"] = config.anthropicApiKey;
  }

  try {
    const upstream = await axios({
      method: req.method as "post" | "get",
      url: targetUrl,
      headers: forwardHeaders,
      data: body,
      // Stream the response so we don't buffer huge payloads in memory
      responseType: "json",
      validateStatus: () => true, // Let all status codes through
    });

    logger.info(`  ← Upstream responded ${upstream.status}`);

    // Mirror status + headers back to the caller
    res.status(upstream.status);
    for (const [key, value] of Object.entries(upstream.headers)) {
      // Skip headers Express sets automatically
      if (["content-encoding", "transfer-encoding"].includes(key.toLowerCase()))
        continue;
      if (value !== undefined) {
        res.setHeader(key, value as string | string[]);
      }
    }
    res.json(upstream.data);
  } catch (err) {
    const axiosErr = err as AxiosError;
    logger.error("Upstream request failed", axiosErr.message);
    res.status(502).json({
      error: "mcp-circuit-breaker: upstream request failed",
      detail: axiosErr.message,
    });
  }
}
