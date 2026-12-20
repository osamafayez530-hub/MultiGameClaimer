const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { check, matchesStore } = require("../services/claim-rules.js");

test("list-only mode blocks claims", () => {
  assert.equal(check({ type: "giveaway" }, { listOnly: true }).status, "LIST_ONLY");
});
test("claim rules enforce offer type and rating", () => {
  assert.equal(check({ type: "free" }, { claimOnly100: true }).status, "RULE_SKIPPED");
  assert.equal(check({ type: "giveaway", rating: 7 }, { claimOnly100: true, claimMinRating: 8 }).status, "RULE_SKIPPED");
  assert.equal(check({ type: "giveaway", rating: "invalid" }, { claimMinRating: 8 }).status, "RULE_SKIPPED");
  assert.equal(check({ type: "giveaway", rating: 8 }, { claimOnly100: true, claimMinRating: 8 }), null);
});
test("store matching requires HTTPS and a domain boundary", () => {
  assert.equal(matchesStore("https://store.steampowered.com/app/1", ["steampowered.com"]), true);
  assert.equal(matchesStore("https://steampowered.com.example.org/", ["steampowered.com"]), false);
  assert.equal(matchesStore("http://steampowered.com/", ["steampowered.com"]), false);
  assert.equal(matchesStore("https://example.org/", undefined), false);
});
test("Epic promotion parsing rejects missing discounts", () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync("services/game-sources.js", "utf8"), context);
  const parse = vm.runInContext("firstZeroDiscount", context);
  assert.equal(parse([{ promotionalOffers: [{ discountSetting: {} }, { discountSetting: { discountPercentage: null } }] }]), null);
  const offer = { discountSetting: { discountPercentage: 0 } };
  assert.equal(parse([{ promotionalOffers: [offer] }]), offer);
  assert.equal(parse(null), null);
});
