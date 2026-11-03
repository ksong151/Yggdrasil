import { describe, expect, it } from "vitest";
import { slugify } from "./slug";

describe("slugify", () => {
  it("lowercases and replaces non-alphanumerics with single dashes", () => {
    expect(slugify("@acme/Cart Widget")).toBe("acme-cart-widget");
  });
  it("trims leading and trailing dashes", () => {
    expect(slugify("--Checkout API--")).toBe("checkout-api");
  });
});
