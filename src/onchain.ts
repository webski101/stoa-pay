import { decodeEventLog, getAddress, type Address, type Hash, type Hex } from "viem";
import { USDG_ABI } from "./abi.js";
import { publicClient } from "./chain.js";
import { USDG_ADDRESS } from "./constants.js";
import { StoaPayError } from "./errors.js";

export type Expected = { payer: Address; payTo: Address; value: bigint; nonce: Hex; asset?: Address };

export type OnChainProof = {
  ok: boolean;
  hash: Hash;
  blockNumber: string;
  gasUsed: string;
  transferLogged: boolean;
  authorizationUsedLogged: boolean;
  authorizationStateUsed: boolean;
  /** Who paid gas. Must differ from the payer for the payment to count as gasless. */
  gasPaidBy: Address;
  gasless: boolean;
  problems: string[];
};

type LogLike = { address: string; topics: readonly Hex[]; data: Hex };

/** Pure check: do these receipt logs prove exactly the payment we signed? */
export function checkLogs(logs: readonly LogLike[], exp: Expected): { transfer: boolean; authUsed: boolean } {
  const asset = getAddress(exp.asset ?? USDG_ADDRESS);
  let transfer = false;
  let authUsed = false;
  for (const log of logs) {
    if (getAddress(log.address) !== asset) continue;
    try {
      const ev = decodeEventLog({ abi: USDG_ABI, data: log.data, topics: log.topics as [Hex, ...Hex[]] });
      if (ev.eventName === "Transfer") {
        const a = ev.args as { from: Address; to: Address; value: bigint };
        if (getAddress(a.from) === getAddress(exp.payer) && getAddress(a.to) === getAddress(exp.payTo) && a.value === exp.value) {
          transfer = true;
        }
      } else if (ev.eventName === "AuthorizationUsed") {
        const a = ev.args as { authorizer: Address; nonce: Hex };
        if (getAddress(a.authorizer) === getAddress(exp.payer) && a.nonce.toLowerCase() === exp.nonce.toLowerCase()) {
          authUsed = true;
        }
      }
    } catch {
      /* unrelated log */
    }
  }
  return { transfer, authUsed };
}

/** Independently re-reads the chain: receipt status, Transfer + AuthorizationUsed logs, authorizationState, who paid gas. */
export async function verifyOnChain(hash: Hash, exp: Expected): Promise<OnChainProof> {
  const pub = publicClient();
  const receipt = await pub.getTransactionReceipt({ hash });
  const problems: string[] = [];
  if (receipt.status !== "success") problems.push("transaction reverted");
  const { transfer, authUsed } = checkLogs(receipt.logs as unknown as LogLike[], exp);
  if (!transfer) problems.push(`no USDG Transfer of ${exp.value} from payer to payee in this tx`);
  if (!authUsed) problems.push("no AuthorizationUsed event for the signed nonce");
  let state = false;
  try {
    state = await pub.readContract({
      address: getAddress(exp.asset ?? USDG_ADDRESS),
      abi: USDG_ABI,
      functionName: "authorizationState",
      args: [exp.payer, exp.nonce],
    });
  } catch (e) {
    problems.push(`authorizationState read failed: ${String(e).slice(0, 120)}`);
  }
  if (!state) problems.push("authorizationState(payer, nonce) is not true");
  const gasless = getAddress(receipt.from) !== getAddress(exp.payer);
  if (!gasless) problems.push("the payer itself sent the transaction (not gasless)");
  return {
    ok: problems.length === 0,
    hash,
    blockNumber: receipt.blockNumber.toString(),
    gasUsed: receipt.gasUsed.toString(),
    transferLogged: transfer,
    authorizationUsedLogged: authUsed,
    authorizationStateUsed: state,
    gasPaidBy: getAddress(receipt.from),
    gasless,
    problems,
  };
}

export function assertProof(p: OnChainProof): void {
  if (!p.ok) throw new StoaPayError("CHAIN_VERIFY", `On-chain verification failed: ${p.problems.join("; ")}`, p);
}
