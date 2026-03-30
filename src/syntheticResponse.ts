/**
 * syntheticResponse.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Builds the synthetic Anthropic-shaped response that is returned to the agent
 * when the circuit breaker fires.
 *
 * The shape mirrors a real /v1/messages response so that any framework that
 * parses Anthropic responses won't crash — it will simply see a text block
 * containing the circuit-breaker error message.
 */

/** Circuit-breaker message shown to the LLM. */
export const CIRCUIT_BREAKER_MESSAGE =
  "ERROR: You are stuck in a repetitive loop. " +
  "The same tool call has been detected 3 times within a 2-minute window. " +
  "Please halt execution immediately, summarize your failure clearly, " +
  "and wait for human intervention before continuing.";

/**
 * Returns a JSON body that mimics a valid Anthropic Messages API response
 * so that downstream agent frameworks can parse it without crashing.
 *
 * @param requestId - Optional request id to echo back (for traceability)
 */
export function buildCircuitBreakerResponse(requestId?: string): object {
  return {
    id: requestId ?? `cbr_${Date.now()}`,
    type: "message",
    role: "assistant",
    model: "circuit-breaker-v1",
    content: [
      {
        type: "text",
        text: CIRCUIT_BREAKER_MESSAGE,
      },
    ],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: {
      input_tokens: 0,
      output_tokens: 0,
    },
    // Custom field — not part of the Anthropic spec but useful for tooling
    _circuit_breaker: {
      tripped: true,
      reason: "repetitive_loop_detected",
      message: CIRCUIT_BREAKER_MESSAGE,
    },
  };
}
