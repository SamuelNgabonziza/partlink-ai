import assert from "node:assert/strict";
import { test } from "node:test";
import { businessFields, parseBusinessProfile } from "../src/supplier/business-profile.ts";

function example() {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    business_name: " Synthetic Components ", business_email: "Parts@Example.Invalid ", country_code: "ug",
    locality: " Kampala ", service_areas: "Kampala, Wakiso", device_categories: "laptop", part_categories: "keyboard",
  })) form.set(key, value);
  return form;
}

test("supplier business input normalizes and excludes ownership, status and role", () => {
  const form = example();
  for (const key of ["owner", "user_id", "verification_status", "verified_at", "role"]) form.set(key, "forged");
  assert.deepEqual(Object.keys(parseBusinessProfile(form).data), businessFields);
  assert.deepEqual(parseBusinessProfile(form).data, {
    business_name: "Synthetic Components", business_email: "parts@example.invalid", business_phone: null,
    country_code: "UG", locality: "Kampala", service_areas: ["Kampala", "Wakiso"],
    device_categories: ["laptop"], part_categories: ["keyboard"],
  });
});

test("supplier business input requires a usable email or phone", () => {
  const form = example();
  form.delete("business_email");
  assert.equal(parseBusinessProfile(form).field, "business_email");
  form.set("business_phone", "+256 (700) 000-000");
  assert.equal(parseBusinessProfile(form).data.business_phone, "+256 (700) 000-000");
  form.set("business_phone", "0000000000000000");
  assert.equal(parseBusinessProfile(form).field, "business_phone");
});

test("supplier business input rejects invalid categories and malformed service areas", () => {
  for (const [field, value] of [
    ["service_areas", "Kampala, kampala"], ["service_areas", "Kampala,"], ["service_areas", "x".repeat(1001)],
    ["part_categories", "unexpected"], ["device_categories", "all"], ["business_name", "Line\nBreak"],
  ]) {
    const form = example();
    form.set(field, value);
    assert.equal(parseBusinessProfile(form).field, field);
  }
});
