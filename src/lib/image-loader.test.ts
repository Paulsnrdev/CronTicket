import { describe, expect, it } from "vitest";

import cloudinaryLoader from "./image-loader";

describe("the image loader", () => {
  it("asks Cloudinary for the width needed, in the best format", () => {
    expect(cloudinaryLoader({ src: "https://res.cloudinary.com/demo/image/upload/v17/cronticket/events/e1/banner", width: 640 })).toBe(
      "https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,c_limit,w_640/v17/cronticket/events/e1/banner",
    );
  });

  it("leaves other addresses alone", () => {
    expect(cloudinaryLoader({ src: "/icon.png", width: 64 })).toBe("/icon.png");
  });
});
