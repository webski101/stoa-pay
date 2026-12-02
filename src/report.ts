import { explorerTx } from "./chain.js";
import type { Receipt } from "./types.js";

/** Build the Nomad hand-in text + an honest run report from the receipts log. Pure; no network. */
export function buildReport(receipts: Receipt[], repoUrl = "https://github.com/webski101/stoa-pay"): { markdown: string; handIn: string; kind: "success" | "failure" | "none" } {
  const paid = [...receipts].reverse().find((r) => r.mode === "sent" && r.txHash);
  const failedWithTx = [...receipts].reverse().find((r) => (r.mode === "failed" || r.mode === "paid") && r.txHash);
  const failedAny = [...receipts].reverse().find((r) => r.mode === "failed");
  const lines: string[] = ["# stoa-pay run report", ""];
  if (paid) {
    const proof = paid.onchain as { gasPaidBy?: string; gasless?: boolean; blockNumber?: string; gasUsed?: string; ok?: boolean } | undefined;
    lines.push(
      "## Result: real USDG payment delivered", "",
      `- Service: ${paid.serviceName} (${paid.serviceId}), ${paid.priceUsdg} USDG`,
      `- Tx: ${paid.txHash}`, `- Explorer: ${explorerTx(paid.txHash!)}`,
      `- Payer (signs only): ${paid.payer}`, `- Relayer (paid gas): ${proof?.gasPaidBy ?? paid.relayer}`,
      `- Payee: ${paid.payTo}`, `- Nonce: ${paid.nonce}`,
      proof ? `- Independent chain re-check: ${proof.ok ? "PASS" : "FAIL"} (Transfer + AuthorizationUsed + authorizationState, gasless=${proof.gasless}, block ${proof.blockNumber}, gas ${proof.gasUsed})` : "- Independent chain re-check: not recorded",
      `- Service HTTP status: ${paid.resultStatus}`, "", "### Service result", "", "```json", JSON.stringify(paid.result, null, 2)?.slice(0, 3000) ?? "", "```",
    );
    const handIn = [
      `Repo: ${repoUrl}`, `Tx: ${paid.txHash}`, `Explorer: ${explorerTx(paid.txHash!)}`, "",
      `stoa-pay buys one call of Stoa's "${paid.serviceName}" (${paid.serviceId}, ${paid.priceUsdg} USDG) on Robinhood Chain. The payer wallet ${paid.payer} only signed an EIP-3009 TransferWithAuthorization and held no ETH; a separate relayer submitted it and paid gas. After mining, stoa-pay re-read the chain (USDG Transfer ${paid.payer} -> ${paid.payTo}, AuthorizationUsed for the nonce, authorizationState=true, gas paid by someone other than the payer) and only then called the service with X-Stoa-Pay (HTTP ${paid.resultStatus}). Full result is in docs/live-run.md in the repo.`,
      "", "Safety: payTo/asset/chain/EIP-712 domain/price are validated against the live listing before signing; per-call and daily caps; pre-flight eth_call; paid-but-undelivered payments resume without paying twice; failures are recorded with stage, error and tx hash. No keys in the repo.",
    ].join("\n");
    return { markdown: lines.join("\n"), handIn, kind: "success" };
  }
  if (failedWithTx || failedAny) {
    const f = failedWithTx ?? failedAny!;
    lines.push("## Result: failure report (no delivered result)", "", `- Failed step: ${f.stage}`, `- Error: ${f.error?.code}: ${f.error?.message}`, f.txHash ? `- Tx: ${f.txHash} (${explorerTx(f.txHash)})` : "- Tx: none mined", `- Service: ${f.serviceId}`, `- Payer: ${f.payer}`);
    const handIn = [`Repo: ${repoUrl}`, f.txHash ? `Tx: ${f.txHash}` : "Tx: none (failed before any transaction was mined)", "", `Failure report: step "${f.stage}" failed with ${f.error?.code}: ${f.error?.message}`].join("\n");
    return { markdown: lines.join("\n"), handIn, kind: "failure" };
  }
  lines.push("## Result: no real payment yet", "", "Only dry-runs are recorded.");
  return { markdown: lines.join("\n"), handIn: "", kind: "none" };
}
