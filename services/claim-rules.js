/* Shared claim rules, usable by the extension and Node tests. */
(function (root) {
  function check(game, settings = {}) {
    if (settings.listOnly) return { status: "LIST_ONLY", message: "List only mode is enabled; claiming is disabled." };
    if (settings.claimOnly100 && game?.type !== "giveaway") return { status: "RULE_SKIPPED", message: "Claim rules allow temporary 100% OFF offers only." };
    const minimum = Number(settings.claimMinRating) || 0;
    const rating = Number(game?.rating);
    if (minimum > 0 && (!Number.isFinite(rating) || rating <= 0 || rating < minimum)) return { status: "RULE_SKIPPED", message: "Game does not meet the minimum claim rating rule." };
    return null;
  }
  function matchesStore(url, hosts) {
    try {
      const parsed = new URL(url);
      return parsed.protocol === "https:" && Array.isArray(hosts) && hosts.some(host => parsed.hostname === host || parsed.hostname.endsWith("." + host));
    } catch { return false; }
  }
  const api = { check, matchesStore };
  root.MGCClaimRules = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
