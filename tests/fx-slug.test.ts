import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAmountUsd } from "../lib/fx";
import { companySlug } from "../lib/slug";

process.env.FX_INR_PER_USD = "85";

test("INR crore/lakh", () => {
  assert.equal(parseAmountUsd("Rs 85 crore"), 10_000_000);
  assert.equal(parseAmountUsd("₹8.5 Cr"), 1_000_000);
  assert.equal(parseAmountUsd("INR 85 lakh"), 100_000);
  assert.equal(parseAmountUsd("Rs 1,700 crore"), 200_000_000);
});
test("AED / SAR / USD", () => {
  assert.equal(parseAmountUsd("AED 36.725 million"), 10_000_000);
  assert.equal(parseAmountUsd("SAR 37.5 million"), 10_000_000);
  assert.equal(parseAmountUsd("$12.5M"), 12_500_000);
  assert.equal(parseAmountUsd("US$ 3 mn"), 3_000_000);
  assert.equal(parseAmountUsd("undisclosed"), null);
});
test("slug strips suffixes", () => {
  assert.equal(companySlug("Razorpay Software Pvt Ltd"), "razorpay");
  assert.equal(companySlug("Yellow.ai"), "yellow");
  assert.equal(companySlug("Nykaa (FSN E-Commerce Ventures Ltd)"), "nykaa");
  assert.equal(companySlug("PhonePe Technologies"), "phonepe");
});
