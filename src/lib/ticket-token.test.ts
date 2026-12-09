import { describe, expect, it } from "vitest";

import { signTicketToken, verifyTicketToken } from "./ticket-token";

const SECRET = "t".repeat(32);
const TICKET = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("ticket tokens", () => {
  it("round-trips the ticket id and version", () => {
    const token = signTicketToken(TICKET, 3, SECRET);
    expect(token).toMatch(/^CT1\.[\w-]+\.[\w-]+$/);
    expect(verifyTicketToken(token, SECRET)).toEqual({ ticketId: TICKET, tokenVersion: 3 });
  });

  it("gives a new token when the version is bumped", () => {
    expect(signTicketToken(TICKET, 2, SECRET)).not.toBe(signTicketToken(TICKET, 1, SECRET));
  });

  it("rejects a token signed with another secret", () => {
    expect(verifyTicketToken(signTicketToken(TICKET, 1, "x".repeat(32)), SECRET)).toBeNull();
  });

  it("rejects a token whose ticket or version was changed", () => {
    const [prefix, , signature] = signTicketToken(TICKET, 1, SECRET).split(".");
    const other = signTicketToken("11111111-2222-4333-8444-555555555555", 1, SECRET).split(".")[1];
    expect(verifyTicketToken(`${prefix}.${other}.${signature}`, SECRET)).toBeNull();
  });

  it("rejects junk", () => {
    for (const junk of ["", "CT1", "CT1..", "CT2.a.b", "hello world", "CT1.AAAA.AAAA"]) {
      expect(verifyTicketToken(junk, SECRET)).toBeNull();
    }
  });
});
