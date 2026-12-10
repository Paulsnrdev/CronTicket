import { describe, expect, it } from "vitest";

import { parseMapLink } from "./map-link";

describe("parseMapLink", () => {
  it("prefers the dropped pin over the map's centre", () => {
    const link = "https://www.google.com/maps/place/Eko+Hotel/@6.4269,3.4235,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d6.4281!4d3.4219";
    expect(parseMapLink(link)).toEqual({ latitude: 6.4281, longitude: 3.4219 });
  });

  it("reads centre and query links", () => {
    expect(parseMapLink("https://www.google.com/maps/@9.0579,7.4951,15z")).toEqual({ latitude: 9.0579, longitude: 7.4951 });
    expect(parseMapLink("https://maps.google.com/?q=7.3775,3.947")).toEqual({ latitude: 7.3775, longitude: 3.947 });
    expect(parseMapLink("https://www.google.com.ng/maps/search/?api=1&query=6.5244%2C3.3792")).toEqual({ latitude: 6.5244, longitude: 3.3792 });
  });

  it("refuses links it can't read or that aren't Google Maps", () => {
    expect(parseMapLink("https://maps.app.goo.gl/AbCdEf123")).toBeNull();
    expect(parseMapLink("https://evil.example/@6.4,3.4")).toBeNull();
    expect(parseMapLink("not a link")).toBeNull();
    expect(parseMapLink("https://www.google.com/maps/@96.1,3.4,15z")).toBeNull();
  });
});
