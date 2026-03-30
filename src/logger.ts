/**
 * logger.ts
 * ─────────────────────────────────────────────────────────────────────────────
 * Tiny coloured logger that respects the LOG_LEVEL environment variable.
 */

import { config } from "./config";

const RESET = "\x1b[0m";
const RED = "\x1b[31m";
const YELLOW = "\x1b[33m";
const CYAN = "\x1b[36m";
const GREEN = "\x1b[32m";
const BOLD = "\x1b[1m";

function timestamp(): string {
  return new Date().toISOString();
}

export const logger = {
  info(msg: string, ...args: unknown[]): void {
    if (config.logLevel === "silent") return;
    console.log(`${CYAN}[${timestamp()}] INFO${RESET}  ${msg}`, ...args);
  },

  warn(msg: string, ...args: unknown[]): void {
    if (config.logLevel === "silent") return;
    console.warn(`${YELLOW}[${timestamp()}] WARN${RESET}  ${msg}`, ...args);
  },

  error(msg: string, ...args: unknown[]): void {
    console.error(`${RED}[${timestamp()}] ERROR${RESET} ${msg}`, ...args);
  },

  verbose(msg: string, ...args: unknown[]): void {
    if (config.logLevel !== "verbose") return;
    console.log(`${GREEN}[${timestamp()}] VERB${RESET}  ${msg}`, ...args);
  },

  banner(msg: string): void {
    console.log(`\n${BOLD}${CYAN}${"─".repeat(60)}${RESET}`);
    console.log(`${BOLD}${CYAN}  ${msg}${RESET}`);
    console.log(`${BOLD}${CYAN}${"─".repeat(60)}${RESET}\n`);
  },

  trip(hash: string): void {
    console.log(`\n${BOLD}${RED}${"━".repeat(60)}${RESET}`);
    console.log(
      `${BOLD}${RED}  🚨 CIRCUIT BREAKER TRIPPED — hash ${hash.slice(0, 16)}…${RESET}`
    );
    console.log(`${BOLD}${RED}${"━".repeat(60)}${RESET}\n`);
  },
};
