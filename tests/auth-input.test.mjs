import assert from "node:assert/strict";
import test from "node:test";
import { componentInterest, confirmationType, displayName, emailAddress, experience, linkToken, validPassword } from "../src/auth/input.ts";

test("account inputs normalize email and enforce UTF-8 password limits", () => {
  assert.equal(emailAddress("  EXAMPLE@EXAMPLE.INVALID "), "example@example.invalid");
  assert.equal(emailAddress("a@ localhost"), "");
  assert.equal(validPassword("long-test-password"), true);
  assert.equal(validPassword("x".repeat(72)), true);
  assert.equal(validPassword("🙂".repeat(19)), false);
  assert.equal(validPassword("short"), false);
});

test("profile values fit the database and reject privilege labels", () => {
  assert.equal(displayName("  Kampala Repairs  "), "Kampala Repairs");
  assert.equal(displayName("x".repeat(101)), "");
  assert.equal(displayName("Line\nBreak"), "");
  assert.equal(experience("supplier"), "supplier");
  assert.equal(experience("admin"), undefined);
  assert.equal(componentInterest("keyboard"), "keyboard");
  assert.equal(componentInterest("arbitrary"), undefined);
});

test("confirmation inputs accept only supported link types and opaque values", () => {
  assert.equal(confirmationType("recovery"), "recovery");
  assert.equal(confirmationType("magiclink"), undefined);
  for (const token of ["//example.invalid", "<script>alert(1)</script>", ["duplicate", "token"]]) {
    assert.equal(linkToken(token), false);
  }
  assert.equal(linkToken("synthetic-confirm-token"), true);
});
