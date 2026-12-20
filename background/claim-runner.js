// MultiGame Claimer V13: conservative store-specific first-step adapters.
(() => {
  const host = location.hostname.toLowerCase();
  const store = host.includes("epicgames.com") ? "Epic Games" :
    host.includes("steampowered.com") || host.includes("steamcommunity.com") ? "Steam" :
    host.includes("gog.com") ? "GOG" : host === "itch.io" || host.endsWith(".itch.io") ? "itch.io" :
    host === "freebies.indiegala.com" || host.endsWith(".indiegala.com") ? "IndieGala" :
    host === "microsoft.com" || host.endsWith(".microsoft.com") || host === "apps.microsoft.com" ? "Microsoft Store" : "";
  const patterns = {
    "Epic Games": [/^get$/i, /^get game$/i, /^claim now$/i],
    "Steam": [/^add to account$/i],
    "GOG": [/^add to library$/i, /^get for free$/i],
    "itch.io": [/^claim$/i, /^get$/i]
  };
  if (store === "IndieGala" || store === "Microsoft Store") return { status: "NEEDS_MANUAL", message: `${store} discovery is supported, but claiming is manual. No page controls were clicked.`, diagnostic:{stage:"manual-handoff",code:"MANUAL_ONLY",host} };
  if (!store) return { status: "NEEDS_MANUAL", message: "No supported store adapter was identified. No action was taken.", diagnostic:{stage:"adapter-detection",code:"UNSUPPORTED_STORE",host} };
  const bodyText = (document.body?.innerText || "").replace(/\s+/g, " ").slice(0, 30000).toLowerCase();
  const ownershipRules = {
    "Epic Games": [/\bin your library\b/, /\balready owned\b/, /\byou own this game\b/, /\bowned\b.{0,35}\blibrary\b/],
    "Steam": [/\bin your steam library\b/, /\balready in your library\b/, /\byou own this game\b/, /\bthis product is already in your library\b/],
    "GOG": [/\bin your library\b/, /\balready owned\b/, /\bowned\b.{0,35}\blibrary\b/],
    "itch.io": [/\bin your collection\b/, /\balready in your library\b/, /\bdownload\b.{0,50}\byou own\b/]
  };
  if (/captcha|verify you are human|security check|sign in to continue|log in to continue/.test(bodyText)) return { status: "LOGIN_REQUIRED", message: "The store requires sign-in or a security check. Complete it manually; no ownership was assumed." };
  if ((ownershipRules[store] || []).some(re => re.test(bodyText))) return { status: "OWNED_CONFIRMED", message: "A store-specific ownership/library indicator was detected." };
  if (/sign in|log in|login required|please log in/.test(bodyText) &&
      !document.querySelector("[data-testid*=account], .user_avatar, .account_dropdown")) {
    return { status: "LOGIN_REQUIRED", message: "The store page appears to require sign-in. Sign in manually." };
  }
  const candidates = [...document.querySelectorAll("button, a, [role=button], input[type=submit]")];
  const match = candidates.find(el => {
    if (el.disabled || el.getAttribute("aria-disabled") === "true") return false;
    const text = (el.innerText || el.value || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ");
    if (!text || text.length > 50) return false;
    // Never click checkout, payment, order submission, purchase, or security prompts.
    if (/checkout|place order|complete order|confirm purchase|buy now|payment|captcha|verify/i.test(text)) return false;
    return (patterns[store] || []).some(re => re.test(text));
  });
  if (!match) {
    const diagnosticCode = /captcha|robot|security check/i.test(bodyText) ? "SECURITY_CHALLENGE" : /sign in|log in|login required/i.test(bodyText) ? "LOGIN_UI_DETECTED" : "CLAIM_CONTROL_NOT_FOUND";
    return { status: diagnosticCode === "LOGIN_UI_DETECTED" ? "LOGIN_REQUIRED" : "NEEDS_MANUAL", message: diagnosticCode === "SECURITY_CHALLENGE" ? "A security challenge is present. Complete it manually; the extension will not interact with it." : "Could not safely identify this store's free-claim control. No action was taken.", diagnostic:{store,stage:"claim-control-detection",code:diagnosticCode,host} };
  }
  match.click();
  return { status: "ACTION_CLICKED", message: `Clicked the recognized ${store} free-claim action. This is not proof of ownership; complete any remaining store confirmation manually.`, diagnostic:{store,stage:"initial-claim-action",code:"ACTION_CLICKED",host} };
})();
