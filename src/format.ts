import { formatEther, formatUnits, parseUnits } from "viem";
import { USDG_DECIMALS } from "./constants.js";

export function parseUsdg(amount: string): bigint {
  const trimmed = amount.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error(`Not a USDG amount: ${amount}`);
  }
  return parseUnits(trimmed, USDG_DECIMALS);
}

export function formatUsdg(units: bigint, withSymbol = true): string {
  const n = formatUnits(units, USDG_DECIMALS);
  return withSymbol ? `${n} USDG` : n;
}

export function formatEth(wei: bigint): string {
  return `${formatEther(wei)} ETH`;
}

export function usdFromEth(wei: bigint, ethUsd: number): string {
  const eth = Number(formatEther(wei));
  return `$${(eth * ethUsd).toFixed(4)}`;
}

export function shortHex(value: string, left = 6, right = 4): string {
  if (value.length <= left + right + 2) return value;
  return `${value.slice(0, left + 2)}…${value.slice(-right)}`;
}

export function nowUnix(): number {
  return Math.floor(Date.now() / 1000);
}
