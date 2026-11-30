import { stoaApiUrl } from "./env.js";
import { StoaPayError } from "./errors.js";
import type { CallResponse, ServiceListing, ServicesResponse } from "./types.js";

async function getJson<T>(url: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(url, init);
  const text = await res.text();
  let body: T;
  try {
    body = JSON.parse(text) as T;
  } catch {
    throw new StoaPayError("HTTP", `${url} returned ${res.status} (not JSON)`, { text: text.slice(0, 400) });
  }
  if (!res.ok && res.status !== 402) {
    throw new StoaPayError("HTTP", `${url} returned ${res.status}`, body);
  }
  return { status: res.status, body };
}

export async function listServices(): Promise<ServicesResponse> {
  const { body } = await getJson<ServicesResponse>(`${stoaApiUrl()}/api/v1/services`);
  return body;
}

export async function getService(id: string): Promise<ServiceListing> {
  const { services } = await listServices();
  const found = services.find((s) => s.id === id);
  if (!found) {
    throw new StoaPayError("NOT_FOUND", `No listed service with id ${id}`);
  }
  return found;
}

export async function getCall(id: string): Promise<CallResponse> {
  const { body } = await getJson<CallResponse>(`${stoaApiUrl()}/api/v1/services/${id}/call`);
  if (!body?.x402) {
    throw new StoaPayError("BAD_RESPONSE", "Stoa /call did not include an x402 block", body);
  }
  return body;
}

export async function verifyPayment(opts: {
  service: string;
  pay: string;
  consume?: boolean;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const u = new URL(`${stoaApiUrl()}/api/v1/services/verify`);
  u.search = new URLSearchParams({
    service: opts.service,
    pay: opts.pay,
    consume: opts.consume ? "1" : "0",
  }).toString();
  const { status, body } = await getJson<Record<string, unknown>>(u.toString());
  return { status, body };
}

export async function callService(opts: {
  endpoint: string;
  header: string;
  query?: Record<string, string>;
}): Promise<{ status: number; body: unknown }> {
  const url = new URL(opts.endpoint);
  for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
  return getJson(url.toString(), { headers: { "X-Stoa-Pay": opts.header } });
}

export async function callServiceWithRetry(opts: {
  endpoint: string;
  header: string;
  query?: Record<string, string>;
  attempts?: number;
  delayMs?: number;
}): Promise<{ status: number; body: unknown }> {
  const attempts = opts.attempts ?? 6;
  const delayMs = opts.delayMs ?? 4000;
  let last: { status: number; body: unknown } | undefined;
  for (let i = 0; i < attempts; i++) {
    last = await callService(opts);
    if (last.status !== 402) return last;
    if (i < attempts - 1) await new Promise((r) => setTimeout(r, delayMs));
  }
  return last!;
}
