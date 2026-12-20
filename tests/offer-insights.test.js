const test = require("node:test");
const assert = require("node:assert/strict");
const { region, wishlistOffers, newOffers } = require("../services/offer-insights.js");

test("region uses an allowlist and defaults to US", () => {
  assert.equal(region("eg"), "EG");
  assert.equal(region("../../"), "US");
});
test("wishlist alerts require a current, priced giveaway", () => {
  const rows = [
    { id:"a", type:"giveaway", originalPrice:20, currentPrice:0 },
    { id:"b", type:"free", originalPrice:0, currentPrice:0 },
    { id:"c", type:"giveaway", originalPrice:20, currentPrice:0, stale:true },
    { id:"d", type:"giveaway", originalPrice:20, currentPrice:10 }
  ];
  assert.deepEqual(wishlistOffers(rows, ["a","b","c","d"]).map(x=>x.id), ["a"]);
  assert.equal(newOffers(rows, ["a"], {"a|":123}).offers.length, 0);
  assert.equal(newOffers(rows, ["a"]).offers.length, 1);
});
