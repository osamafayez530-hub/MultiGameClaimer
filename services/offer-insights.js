/* Pure helpers shared with tests. */
(function (root) {
  const regions = ["US", "GB", "DE", "FR", "CA", "AU", "BR", "EG", "IN", "JP"];
  function region(value) {
    const code = String(value || "").toUpperCase();
    return regions.includes(code) ? code : "US";
  }
  function wishlistOffers(games, favorites) {
    const saved = new Set(Array.isArray(favorites) ? favorites : []);
    return (Array.isArray(games) ? games : []).filter(g =>
      g && saved.has(g.id) && !g.stale && g.type === "giveaway" &&
      Number(g.originalPrice) > 0 && g.currentPrice != null && g.currentPrice !== "" && Number(g.currentPrice) === 0
    );
  }
  function newOffers(games, favorites, previous = {}) {
    const offers = wishlistOffers(games, favorites);
    const key = g => String(g.id) + "|" + String(g.endDate || "");
    return { offers: offers.filter(g => !previous[key(g)]), keys: offers.map(key) };
  }
  const api = { regions, region, wishlistOffers, newOffers };
  root.MGCOfferInsights = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
