import { describe, expect, it } from "vitest";

import { imageUrl, publicIdFromUrl, signedUpload, signParams } from "./cloudinary";

describe("Cloudinary signing", () => {
  it("matches the example in Cloudinary's documentation", () => {
    // authentication_signatures: secret "abcd", timestamp 1315060510.
    expect(signParams({ timestamp: "1315060510" }, "abcd")).toBe("a21ad0f63beb4de2e5575204b79ab90bffb02c10");
  });

  it("sorts the parameters by name, so their order doesn't matter", () => {
    expect(signParams({ timestamp: "1", public_id: "a/b" }, "s")).toBe(signParams({ public_id: "a/b", timestamp: "1" }, "s"));
  });

  it("signs every field the browser sends except the API key", () => {
    const upload = signedUpload(
      { cloudName: "demo", apiKey: "123", apiSecret: "secret" },
      { publicId: "cronticket/events/e1/banner", transformation: "c_limit,w_2400,h_2400" },
      new Date("2027-03-01T10:00:00Z"),
    );
    expect(upload.url).toBe("https://api.cloudinary.com/v1_1/demo/image/upload");
    const { api_key, signature, ...signed } = upload.fields;
    expect(api_key).toBe("123");
    expect(signed).toMatchObject({ public_id: "cronticket/events/e1/banner", timestamp: "1803895200", overwrite: "false" });
    expect(signature).toBe(signParams(signed, "secret"));
  });

  it("builds the image address from the public id and version", () => {
    expect(imageUrl("demo", "cronticket/organizers/o1/logo", 1715000000)).toBe("https://res.cloudinary.com/demo/image/upload/v1715000000/cronticket/organizers/o1/logo");
  });
});

describe("reading a public id back from an address", () => {
  it("only accepts addresses built for this cloud", () => {
    expect(publicIdFromUrl("demo", imageUrl("demo", "cronticket/events/e1/banner-ab12", 17))).toBe("cronticket/events/e1/banner-ab12");
    expect(publicIdFromUrl("demo", "https://res.cloudinary.com/other/image/upload/v1/x")).toBeNull();
    expect(publicIdFromUrl("demo", "https://evil.example/demo/image/upload/v1/x")).toBeNull();
  });
});
