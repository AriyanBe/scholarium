import assert from "node:assert/strict";
import { test } from "node:test";
import { donationLink } from "../packages/shared-types/src/donations.js";
test("optional donations default off and accept only explicit supported HTTPS profiles", () => {
  for (const input of [
    undefined,
    "",
    "javascript:alert(1)",
    "https://github.com/other",
    "https://ko-fi.com@evil.test/name",
    "https://ko-fi.com/name?redirect=evil",
    "https://github.com/sponsors/name#pay",
  ])
    assert.equal(donationLink(input), undefined);
  assert.equal(
    donationLink("https://github.com/sponsors/example"),
    "https://github.com/sponsors/example",
  );
  assert.equal(
    donationLink("https://ko-fi.com/example"),
    "https://ko-fi.com/example",
  );
});
