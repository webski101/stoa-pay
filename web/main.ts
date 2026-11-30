import { DEFAULT_MAX_USDG, DEFAULT_DAILY_MAX_USDG, DEFAULT_VALIDITY_SECONDS } from "@sdk/constants";
import { validateTerms } from "@sdk/validate";
import type { CallResponse, ServiceListing } from "@sdk/types";

const policy = {
  maxUsdg: DEFAULT_MAX_USDG,
  dailyMaxUsdg: DEFAULT_DAILY_MAX_USDG,
  validitySeconds: DEFAULT_VALIDITY_SECONDS,
};

const diagram = `payer (USDG only)          relayer (ETH for gas)         stoia's /call
        |                            |                            |
        |  1. list + fetch terms     |                            |
        |<--------------------------------------------------------|
        |  2. validate payTo/asset/  |                            |
        |     chain/price/cap/ttl    |                            |
        |  3. sign EIP-712           |                            |
        |--------------------------> |  4. transferWithAuthorization
        |                            |--------------------------->  chain 4663
        |  5. GET endpoint + X-Stoa-Pay: stoa3009:…               |
        |---------------------------------------------------------> service
`;

const diagramEl = document.getElementById("diagram");
if (diagramEl) diagramEl.textContent = diagram;

type ServicesResponse = { services: ServiceListing[]; note?: string };

async function loadServices() {
  const el = document.getElementById("services");
  if (!el) return;
  try {
    const res = await fetch("https://stoadex.com/api/v1/services");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as ServicesResponse;
    if (!data.services?.length) {
      el.textContent = "No services listed right now.";
      return;
    }
    el.innerHTML = "";
    for (const s of data.services) {
      const card = document.createElement("article");
      card.className = "card";
      card.innerHTML = `
        <h3>${escapeHtml(s.name)}</h3>
        <p>${escapeHtml(s.summary)}</p>
        <p class="meta">${escapeHtml(s.id)} · ${escapeHtml(s.price)} USDG · ${escapeHtml(s.category)} · ${s.calls ?? 0} paid calls</p>
        <p class="meta">seller ${escapeHtml(s.wallet)}</p>
      `;
      el.appendChild(card);
    }
  } catch (err) {
    el.textContent = `Could not load the directory: ${err instanceof Error ? err.message : String(err)}`;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

const form = document.getElementById("inspect") as HTMLFormElement | null;
const out = document.getElementById("terms");

form?.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  if (!out) return;
  const id = String(new FormData(form).get("id") ?? "").trim();
  out.textContent = "Fetching /api/v1/services and /call…";
  try {
    const listRes = await fetch("https://stoadex.com/api/v1/services");
    const list = (await listRes.json()) as ServicesResponse;
    const listing = list.services.find((s) => s.id === id);
    if (!listing) throw new Error(`No listed service ${id}`);
    const callRes = await fetch(`https://stoadex.com/api/v1/services/${id}/call`);
    const call = (await callRes.json()) as CallResponse;
    const terms = validateTerms({ call, listing, policy });
    out.className = "out ok";
    out.textContent = JSON.stringify(
      {
        accepted: true,
        service: listing.name,
        payTo: terms.payTo,
        asset: terms.asset,
        priceUsdg: terms.priceUsdg,
        value: terms.value.toString(),
        network: "eip155:4663",
        domain: terms.domain,
        nonce: terms.nonce,
        headerTemplate: terms.headerTemplate,
        spendCap: policy.maxUsdg,
      },
      null,
      2,
    );
  } catch (err) {
    out.className = "out bad";
    out.textContent = err instanceof Error ? err.message : String(err);
  }
});

async function loadReceipt() {
  const el = document.getElementById("receipt");
  if (!el) return;
  try {
    const res = await fetch("./receipt.json");
    if (!res.ok) return;
    const data = (await res.json()) as { txHash?: string | null; explorer?: string; mode?: string; priceUsdg?: string; serviceName?: string; note?: string };
    if (!data.txHash) return;
    el.innerHTML = `
      <p><strong>Mainnet payment</strong></p>
      <p class="meta">${escapeHtml(data.serviceName ?? "")} · ${escapeHtml(data.priceUsdg ?? "")} USDG · ${escapeHtml(data.mode ?? "")}</p>
      <p><a href="${escapeHtml(data.explorer ?? `https://robinhoodchain.blockscout.com/tx/${data.txHash}`)}">${escapeHtml(data.txHash)}</a></p>
    `;
  } catch {
    /* optional file */
  }
}

void loadServices();
void loadReceipt();
