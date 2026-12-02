import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resumeService } from "../src/flow.js";

describe("resumeService", () => {
  it("refuses when nothing is paid-but-undelivered (so it can never double pay)", async () => {
    const file = path.join(mkdtempSync(path.join(os.tmpdir(), "stoa-")), "r.jsonl");
    await expect(resumeService({ serviceId: "ed1bd215", receiptsFile: file })).rejects.toMatchObject({ code: "NOTHING_TO_RESUME" });
  });
});
