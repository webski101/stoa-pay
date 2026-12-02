import { encodeAbiParameters, encodeEventTopics, getAddress, pad } from "viem";
import { describe, expect, it } from "vitest";
import { USDG_ABI } from "../src/abi.js";
import { USDG_ADDRESS } from "../src/constants.js";
import { checkLogs } from "../src/onchain.js";

const payer = getAddress("0xd18016B0Ad75FDB89C442cFeE6c459306d74fd87");
const payTo = getAddress("0x198c5C93259BEacd55862B8bEA0474a78441f995");
const nonce = ("0x" + "ab".repeat(32)) as `0x${string}`;

function transferLog(from: string, to: string, value: bigint) {
  const topics = encodeEventTopics({ abi: USDG_ABI, eventName: "Transfer", args: { from: from as `0x${string}`, to: to as `0x${string}` } });
  return { address: USDG_ADDRESS, topics: topics as `0x${string}`[], data: encodeAbiParameters([{ type: "uint256" }], [value]) };
}
function authLog(who: string, n: `0x${string}`) {
  const topics = encodeEventTopics({ abi: USDG_ABI, eventName: "AuthorizationUsed", args: { authorizer: who as `0x${string}`, nonce: n } });
  return { address: USDG_ADDRESS, topics: topics as `0x${string}`[], data: "0x" as const };
}

describe("checkLogs (on-chain receipt proof)", () => {
  const exp = { payer, payTo, value: 10_000n, nonce };
  it("accepts the exact Transfer + AuthorizationUsed pair", () => {
    expect(checkLogs([transferLog(payer, payTo, 10_000n), authLog(payer, nonce)], exp)).toEqual({ transfer: true, authUsed: true });
  });
  it("rejects wrong amount, wrong payee, wrong nonce", () => {
    expect(checkLogs([transferLog(payer, payTo, 9_999n)], exp).transfer).toBe(false);
    expect(checkLogs([transferLog(payer, payer, 10_000n)], exp).transfer).toBe(false);
    expect(checkLogs([authLog(payer, pad("0x01"))], exp).authUsed).toBe(false);
  });
  it("ignores logs from other contracts", () => {
    const l = { ...transferLog(payer, payTo, 10_000n), address: "0x0000000000000000000000000000000000000001" };
    expect(checkLogs([l], exp).transfer).toBe(false);
  });
});
