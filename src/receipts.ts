import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseUsdg } from "./format.js";
import type { Receipt } from "./types.js";

export function appendReceipt(file: string, receipt: Receipt): void {
  mkdirSync(path.dirname(file), { recursive: true });
  appendFileSync(file, `${JSON.stringify(receipt)}\n`, { encoding: "utf8" });
}

export function readReceipts(file: string): Receipt[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Receipt);
}

export function spentToday(receipts: Receipt[], now = new Date()): bigint {
  const day = now.toISOString().slice(0, 10);
  let sum = 0n;
  for (const r of receipts) {
    if (r.mode !== "sent") continue;
    if (!r.at.startsWith(day)) continue;
    sum += BigInt(r.value);
  }
  return sum;
}

export function wouldExceedDailyCap(opts: {
  receipts: Receipt[];
  nextValue: bigint;
  dailyMaxUsdg: string;
  now?: Date;
}): boolean {
  return spentToday(opts.receipts, opts.now) + opts.nextValue > parseUsdg(opts.dailyMaxUsdg);
}
