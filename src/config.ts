/**
 * config.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Centralised configuration loaded from environment variables.
 * Copy `.env.example` to `.env` and fill in your values before starting.
 */

export interface Config {
  /** Port this proxy listens on. Default: 3131 */
  port: number;

  /** Real Anthropic API base URL that requests are forwarded to. */
  anthropicBaseUrl: string;

  /**
   * Your Anthropic API key.
   * If present, the proxy injects it into forwarded requests so the
   * downstream agent doesn't need to know the real key.
   */
  anthropicApiKey: string | undefined;

  /**
   * Log level: 'silent' | 'info' | 'verbose'
   * Default: 'info'
   */
  logLevel: "silent" | "info" | "verbose";
}

export const config: Config = {
  port: parseInt(process.env.PROXY_PORT ?? "3131", 10),
  anthropicBaseUrl:
    process.env.ANTHROPIC_BASE_URL ?? "https://api.anthropic.com",
  anthropicApiKey: process.env.ANTHROPIC_API_KEY,
  logLevel: (process.env.LOG_LEVEL as Config["logLevel"]) ?? "info",
};
