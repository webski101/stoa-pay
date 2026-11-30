import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";
import { getAddress, type Hex } from "viem";
import { DEFAULT_DAILY_MAX_USDG, DEFAULT_MAX_USDG, DEFAULT_RPC_URLS, DEFAULT_VALIDITY_SECONDS, STOA_API_URL } from "./constants.js";
import type { Policy } from "./types.js";

function candidateEnvFiles(): string[] {
  const out: string[] = [];
  if (process.env.STOA_ENV_FILE) out.push(process.env.STOA_ENV_FILE);
  out.push(path.resolve(process.cwd(), ".env"));
  const here = path.dirname(fileURLToPath(import.meta.url));
  // repo root .env (from src/ or dist/)
  out.push(path.resolve(here, "../.env"));
  out.push(path.resolve(here, "../../.env"));
  // local convention: secrets live next to the repo, never inside it
  out.push(path.resolve(here, "../../.secrets/.env"));
  out.push(path.resolve(here, "../../../.secrets/.env"));
  return out;
}

let loaded = false;

export function loadEnv(): void {
  if (loaded) return;
  loaded = true;
  for (const file of candidateEnvFiles()) {
    if (existsSync(file)) {
      loadDotenv({ path: file, override: false, quiet: true });
    }
  }
}

export function policyFromEnv(overrides?: Partial<Policy>): Policy {
  loadEnv();
  return {
    maxUsdg: overrides?.maxUsdg ?? process.env.STOA_MAX_USDG ?? DEFAULT_MAX_USDG,
    dailyMaxUsdg: overrides?.dailyMaxUsdg ?? process.env.STOA_DAILY_MAX_USDG ?? DEFAULT_DAILY_MAX_USDG,
    validitySeconds: overrides?.validitySeconds ??
      (process.env.STOA_VALIDITY_SECONDS ? Number(process.env.STOA_VALIDITY_SECONDS) : DEFAULT_VALIDITY_SECONDS),
  };
}

export function stoaApiUrl(): string {
  loadEnv();
  return (process.env.STOA_API_URL ?? STOA_API_URL).replace(/\/$/, "");
}

export function rpcUrls(): string[] {
  loadEnv();
  if (process.env.ROBINHOOD_RPC_URL) return [process.env.ROBINHOOD_RPC_URL, ...DEFAULT_RPC_URLS];
  return [...DEFAULT_RPC_URLS];
}

export function receiptsPath(): string {
  loadEnv();
  return process.env.STOA_RECEIPTS_PATH ?? path.resolve(process.cwd(), "receipts/receipts.jsonl");
}

function readKey(name: string): Hex {
  loadEnv();
  const raw = process.env[name]?.trim();
  if (!raw) {
    throw new Error(`Missing ${name}. Copy .env.example to a chmod 600 .env (or set STOA_ENV_FILE).`);
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error(`${name} must be a 0x-prefixed 32-byte hex key.`);
  }
  return raw as Hex;
}

export function payerKey(): Hex {
  return readKey("PAYER_PRIVATE_KEY");
}

export function relayerKey(): Hex {
  return readKey("RELAYER_PRIVATE_KEY");
}

export function sendRequested(flag?: boolean): boolean {
  loadEnv();
  if (flag === true) return true;
  return process.env.SEND === "1" || process.env.SEND === "true";
}

/** Cheap sanity check used by tests: is this file a committed env example? */
export function looksLikePrivateKey(text: string): boolean {
  return /(?:^|[^a-fA-F0-9])0x[a-fA-F0-9]{64}(?:[^a-fA-F0-9]|$)/.test(text);
}

export function checksumOrNull(value: string): string | null {
  try {
    return getAddress(value);
  } catch {
    return null;
  }
}

export function readTextIfExists(file: string): string | null {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
}
