import { describe, expect, it } from "vitest";

import { toCsv } from "./csv";

describe("toCsv", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(toCsv(["Name", "Note"], [["Obi, Ada", 'She said "hi"\nthen left']])).toBe('\uFEFFName,Note\r\n"Obi, Ada","She said ""hi""\nthen left"\r\n');
  });

  it("defuses cells a spreadsheet would run as formulas", () => {
    const csv = toCsv(["Name"], [["=HYPERLINK(\"http://x\")"], ["+234"], ["-1"], ["@SUM(A1)"], ["Ada"]]);
    expect(csv.split("\r\n").slice(1, 6)).toEqual(['"\'=HYPERLINK(""http://x"")"', "'+234", "'-1", "'@SUM(A1)", "Ada"]);
  });

  it("leaves blanks for missing values", () => {
    expect(toCsv(["A", "B"], [[null, 3]])).toBe("\uFEFFA,B\r\n,3\r\n");
  });
});
