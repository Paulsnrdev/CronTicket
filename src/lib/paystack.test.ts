import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { webhookSignatureValid } from "./paystack";

const secret = "sk_test_abc123";
const body = JSON.stringify({ event: "charge.success", data: { reference: "CT-ABCD2345-WXYZ" } });
const sign = (raw: string, key = secret) => createHmac("sha512", key).update(raw).digest("hex");

describe("webhookSignatureValid", () => {
  it("accepts Paystack's HMAC-SHA512 of the exact body", () => {
    expect(webhookSignatureValid(body, sign(body), secret)).toBe(true);
  });

  it("rejects a missing signature, another key, or a changed body", () => {
    expect(webhookSignatureValid(body, null, secret)).toBe(false);
    expect(webhookSignatureValid(body, sign(body, "sk_test_other"), secret)).toBe(false);
    expect(webhookSignatureValid(body.replace("ABCD", "ABCE"), sign(body), secret)).toBe(false);
    // Re-serialised JSON is a different body.
    expect(webhookSignatureValid(JSON.stringify(JSON.parse(body), null, 2), sign(body), secret)).toBe(false);
  });
});
