import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyTitle, marketOf } from "../lib/classify";
import { parseSalaryText, estimatePay } from "../lib/pay";

const b = (t: string) => classifyTitle(t).bucket;
test("buckets", () => {
  assert.equal(b("Head of Partnerships, UAE"), "P0_partnerships");
  assert.equal(b("Senior Manager - Business Development"), "P0_partnerships");
  assert.equal(b("Key Account Manager"), "P0_revenue");
  assert.equal(b("Country Manager - UAE"), "P0_revenue");
  assert.equal(b("Chief of Staff to the CEO"), "P1_founders_office");
  assert.equal(b("Growth Lead"), "P1_growth");
  assert.equal(b("VP Strategy"), "P1_founders_office");
});
test("exclusions and seniority floor", () => {
  assert.equal(classifyTitle("Sales Intern").excluded, true);
  assert.equal(classifyTitle("Software Engineer, Partnerships Platform").excluded, true);
  assert.equal(classifyTitle("Account Executive").bucket, null); // no manager+ signal
  assert.equal(classifyTitle("Head of Growth").seniority, "head_director");
  assert.equal(classifyTitle("VP Sales").seniority, "vp");
  assert.equal(classifyTitle("Senior Manager, Partnerships").seniority, "senior_manager");
});
test("markets", () => {
  assert.equal(marketOf("Abu Dhabi, UAE"), "AE");
  assert.equal(marketOf("Gurugram, Haryana"), "IN");
  assert.equal(marketOf("Riyadh"), "GCC");
  assert.equal(marketOf("Remote - Anywhere"), "REMOTE");
});
test("salary parsing + bars", () => {
  const a = parseSalaryText("AED 30,000 - 40,000 per month", "AE")!;
  assert.equal(a.min, 360_000); assert.equal(a.meetsBar, true);
  const i = parseSalaryText("₹40-60 LPA", "IN")!;
  assert.equal(i.max, 6_000_000); assert.equal(i.meetsBar, true);
  assert.equal(parseSalaryText("₹25-35 LPA", "IN")!.meetsBar, false);
  assert.equal(parseSalaryText("competitive", "IN"), null);
});
test("estimates are labelled", () => {
  const e = estimatePay("IN", "head_director", "P0_revenue", "series_b");
  assert.equal(e.basis, "estimated"); assert.equal(e.meetsBar, true);
  assert.equal(estimatePay("IN", "manager", "P1_growth", "seed").meetsBar, false);
  assert.equal(estimatePay("OTHER", "manager", "P1_growth", null).basis, "none");
});
