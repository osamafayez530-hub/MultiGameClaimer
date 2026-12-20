function showInlineMessage(message){let el=document.getElementById("mgc-inline-message");if(!el){el=document.createElement("div");el.id="mgc-inline-message";el.setAttribute("role","status");el.style.cssText="position:sticky;top:0;z-index:9999;padding:8px 10px;margin:6px 0;border:1px solid #6474b8;border-radius:8px;background:#171d36;color:#fff;font-size:12px;white-space:normal";(document.querySelector("main")||document.body).prepend(el);}el.textContent=String(message);}
const $ = s => document.querySelector(s);
let games = [], activeFilter = "all", sourceStates = [], favorites = [], loginStatus = {}, claimedGames = [];
let hideOwned = true, claimAttempts = [], compareIds = [], quickMinRating = 0, gameGenres = {};
const GENRE_TAXONOMY = ["Action","Adventure","Arcade","Battle Royale","Beat ’em up","Card Game","Casual","City Builder","Comedy","Educational","Fighting","First-Person Shooter","Horror","Indie","Management","Metroidvania","MMO","Music & Rhythm","Narrative","Open World","Platformer","Puzzle","Racing","Roguelike","Role-Playing (RPG)","Sandbox","Simulation","Sports","Stealth","Strategy","Survival","Tactical","Tower Defense","Third-Person Shooter","Turn-Based","Visual Novel","Massively Multiplayer","Free to Play"];
function latestAttempt(id){ return claimAttempts.find(a=>a.id===id); }

function gameType(g) {
  if (g.type) return g.type;
  return Number(g.originalPrice || 0) > 0 ? "giveaway" : "free";
}
function isFavorite(g) { return favorites.includes(g.id); }
function isOwned(g) { return claimedGames.some(x => x.id === g.id); }
function genreList(g) {
  const manual = gameGenres[g.id];
  const raw = Array.isArray(manual) ? manual : (manual ? [manual] : (Array.isArray(g.genres) ? g.genres : String(g.genre || g.genres || g.category || "").split(/[;,|]/)));
  return [...new Set(raw.map(x => String(x).trim()).filter(Boolean))];
}
function genreOf(g) { return genreList(g).join(", ") || "Unclassified"; }
function countdown(endDate) {
  if (!endDate) return "End time unavailable";
  const ms = new Date(endDate).getTime() - Date.now();
  if (!Number.isFinite(ms)) return "End time unavailable";
  if (ms <= 0) return "Offer may have ended";
  const days = Math.floor(ms / 86400000), hours = Math.floor(ms % 86400000 / 3600000), mins = Math.floor(ms % 3600000 / 60000);
  return `Ends in ${days ? days + "d " : ""}${hours}h ${mins}m`;
}
function populateGenres() {
  const select = $("#genre"), selected = select.value || "all";
  const present = games.flatMap(genreList);
  const genres = [...new Set([...GENRE_TAXONOMY, ...present])].sort((a,b)=>a.localeCompare(b));
  select.innerHTML = `<option value="all">All genres</option>` + genres.map(g=>`<option value="${escapeAttr(g)}">${escapeHtml(g)}</option>`).join("");
  if ([...select.options].some(o=>o.value===selected)) select.value=selected;
}
function isVisibleForLoggedInStore(g) {
  const state = loginStatus[g.store];
  // Unknown/no-login sources remain visible. Known stores are gated by sign-in.
  return !state?.requiresLoginGate || state.loggedIn === true;
}
function parseAdvancedQuery(raw) {
  const parsed = { terms: [], store: "", genre: "", type: "", rating: null, developer: "", publisher: "", platform: "", yearFrom: null, yearTo: null, metadata: "" };
  for (const token of String(raw || "").match(/(?:"[^"]+"|\S+)/g) || []) {
    const value = token.replace(/^"|"$/g, "");
    let m;
    if ((m = value.match(/^store:(.+)$/i))) parsed.store = m[1].toLowerCase();
    else if ((m = value.match(/^genre:(.+)$/i))) parsed.genre = m[1].toLowerCase();
    else if ((m = value.match(/^type:(.+)$/i))) parsed.type = m[1].toLowerCase();
    else if ((m = value.match(/^rating:(?:>=)?(\d+(?:\.\d+)?)\+?$/i))) parsed.rating = Number(m[1]);
    else if ((m = value.match(/^developer:(.+)$/i))) parsed.developer = m[1].toLowerCase();
    else if ((m = value.match(/^publisher:(.+)$/i))) parsed.publisher = m[1].toLowerCase();
    else if ((m = value.match(/^platform:(.+)$/i))) parsed.platform = m[1].toLowerCase();
    else if ((m = value.match(/^year:(\d{4})(?:-(\d{4}))?$/i))) { parsed.yearFrom = Number(m[1]); parsed.yearTo = Number(m[2] || m[1]); }
    else if ((m = value.match(/^metadata:(yes|no)$/i))) parsed.metadata = m[1].toLowerCase();
    else parsed.terms.push(value.toLowerCase());
  }
  return parsed;
}
function releaseYear(g) {
  const raw = String(g.releaseDate || g.releaseYear || "");
  const match = raw.match(/\b(19\d{2}|20\d{2}|2100)\b/);
  return match ? Number(match[1]) : null;
}
function hasUsefulMetadata(g) {
  return Boolean(g.developer || g.publisher || g.releaseDate || g.releaseYear || g.platforms || g.description || g.metacriticScore || (Array.isArray(g.genres) && g.genres.length));
}

function render() {
  const query = parseAdvancedQuery($("#search").value.trim()), store = $("#store").value, genre = $("#genre").value;
  const expiry = $("#expiryFilter")?.value || "all";
  const developerFilter = $("#developerFilter")?.value.trim().toLowerCase() || "";
  const publisherFilter = $("#publisherFilter")?.value.trim().toLowerCase() || "";
  const platformFilter = $("#platformFilter")?.value.trim().toLowerCase() || "";
  const metadataFilter = $("#metadataFilter")?.value || "all";
  const yearFrom = Number($("#yearFrom")?.value) || null, yearTo = Number($("#yearTo")?.value) || null;
  hideOwned = $("#hideOwned").checked;
  const now = Date.now();
  const visible = games.filter(g => {
    if (!isVisibleForLoggedInStore(g)) return false;
    const rating = Number(g.rating) || 0;
    if (quickMinRating > 0 && (!(rating > 0) || rating < quickMinRating)) return false;
    if (query.rating !== null && (!(rating > 0) || rating < query.rating)) return false;
    if (hideOwned && isOwned(g)) return false;
    const type = gameType(g), typeText = String(type).toLowerCase();
    const typeMatch = activeFilter === "all" ||
      (activeFilter === "giveaway" && ["giveaway","giveaway-unknown"].includes(type)) ||
      (activeFilter === "permanent" && type === "free") ||
      (activeFilter === "upcoming" && type === "upcoming") ||
      (activeFilter === "favorites" && isFavorite(g));
    const end = g.endDate ? new Date(g.endDate).getTime() : NaN;
    const expiryMatch = expiry === "all" || (expiry === "unknown" && !Number.isFinite(end)) ||
      (expiry === "24h" && Number.isFinite(end) && end >= now && end <= now + 86400000) ||
      (expiry === "7d" && Number.isFinite(end) && end >= now && end <= now + 7 * 86400000);
    const developer = String(g.developer || "").toLowerCase(), publisher = String(g.publisher || "").toLowerCase(), platforms = String(Array.isArray(g.platforms) ? g.platforms.join(" ") : (g.platforms || "")).toLowerCase();
    const searchable = [g.title,g.store,genreOf(g),g.genre,g.genres,g.category,g.tags,platforms,g.description,developer,publisher].filter(Boolean).join(" ").toLowerCase();
    const termsMatch = query.terms.every(term => searchable.includes(term));
    const year = releaseYear(g), metadata = hasUsefulMetadata(g);
    const yearMin = yearFrom ?? query.yearFrom, yearMax = yearTo ?? query.yearTo;
    return typeMatch && expiryMatch && (store === "all" || g.store === store) && (genre === "all" || genreList(g).some(x => x.toLowerCase() === genre.toLowerCase())) &&
      (!developerFilter || developer.includes(developerFilter)) && (!publisherFilter || publisher.includes(publisherFilter)) && (!platformFilter || platforms.includes(platformFilter)) &&
      (metadataFilter === "all" || (metadataFilter === "yes" ? metadata : !metadata)) &&
      (yearMin === null || (year !== null && year >= yearMin)) && (yearMax === null || (year !== null && year <= yearMax)) &&
      (!query.store || String(g.store).toLowerCase().includes(query.store)) &&
      (!query.genre || genreList(g).some(x => x.toLowerCase().includes(query.genre))) &&
      (!query.type || typeText.includes(query.type)) && (!query.developer || developer.includes(query.developer)) &&
      (!query.publisher || publisher.includes(query.publisher)) && (!query.platform || platforms.includes(query.platform)) &&
      (query.metadata !== "yes" || metadata) && (query.metadata !== "no" || !metadata) &&
      (query.yearFrom === null || (year !== null && year >= query.yearFrom)) && (query.yearTo === null || (year !== null && year <= query.yearTo)) && termsMatch;
  });
  const sort = $("#sort").value;
  visible.sort((a,b) => {
    if (sort === "price") return Number(b.originalPrice||0)-Number(a.originalPrice||0);
    if (sort === "rating") return Number(b.rating||0)-Number(a.rating||0);
    if (sort === "discount") return Number(b.discountPercent||((b.type==="giveaway")?100:0))-Number(a.discountPercent||((a.type==="giveaway")?100:0));
    if (sort === "name") return a.title.localeCompare(b.title);
    if (sort === "store") return a.store.localeCompare(b.store) || a.title.localeCompare(b.title);
    if (sort === "developer") return String(a.developer||"\uffff").localeCompare(String(b.developer||"\uffff")) || a.title.localeCompare(b.title);
    if (sort === "publisher") return String(a.publisher||"\uffff").localeCompare(String(b.publisher||"\uffff")) || a.title.localeCompare(b.title);
    if (sort === "release") return (releaseYear(b)||0)-(releaseYear(a)||0) || a.title.localeCompare(b.title);
    const da = a.endDate ? new Date(a.endDate).getTime() : Infinity;
    const db = b.endDate ? new Date(b.endDate).getTime() : Infinity;
    return da-db;
  });
  $("#count").textContent = `${visible.length} shown`;
  $("#games").innerHTML = visible.length ? visible.map(g => {
    const type = gameType(g), temporary = ["giveaway","giveaway-unknown"].includes(type);
    const badge = type === "upcoming" ? "UPCOMING" : type === "free" ? "FREE TO PLAY" : type === "giveaway-unknown" ? "GIVEAWAY" : "100% OFF";
    const price = type === "free" ? `<span class="now">FREE TO PLAY</span>` :
      `<span class="old">${escapeHtml(g.originalPriceText || (g.originalPrice > 0 ? "Paid" : "Value unknown"))}</span><span class="now">FREE</span>`;
    const image = g.image ? `<img class="cover" src="${safeUrl(g.image)}" alt="" loading="lazy">` : `<div class="cover placeholder">GAME</div>`;
    const end = g.endDate ? ` · ${countdown(g.endDate)}` : "";
    const rating = Number(g.rating)>0 ? `<span class="rating">★ ${Number(g.rating).toFixed(1)}/10</span>` : `<span class="rating">Rating N/A</span>`;
    const attempt=latestAttempt(g.id);
    const verified=attempt?.status==="OWNED_CONFIRMED";
    const marked=isOwned(g);
    const owned = verified ? `<span class="badge owned-badge">STORE VERIFIED</span>` : marked ? `<span class="badge owned-badge">USER MARKED</span>` : "";
    const attemptBadge=attempt ? `<span class="claim-state">${escapeHtml(attempt.status||"UNKNOWN")}${attempt.verificationConfidence?" · "+escapeHtml(attempt.verificationConfidence):""}</span>` : "";
    return `<article class="card">${image}<div class="details"><div class="top"><div class="name">${escapeHtml(g.title)}</div><span class="badge ${temporary ? "sale" : type === "upcoming" ? "soon" : ""}">${badge}</span></div><div class="meta">${escapeHtml(g.store)} · <span class="genre-label">${escapeHtml(genreOf(g))}</span>${end ? " · " + escapeHtml(end) : ""}</div><div class="prices">${price} ${rating} ${owned} ${attemptBadge}</div><div class="actions"><button class="star" data-fav="${escapeAttr(g.id)}" title="Save game">${isFavorite(g) ? "★" : "☆"}</button><button data-details="${escapeAttr(g.id)}">Details</button><button data-compare="${escapeAttr(g.id)}">${compareIds.includes(g.id) ? "Compared ✓" : "Compare"}</button><button data-verify="${escapeAttr(g.id)}">Verify</button><button data-visit="${escapeAttr(g.id)}">Visit ↗</button><button class="claim" data-claim="${escapeAttr(g.id)}">Claim</button></div></div></article>`;
  }).join("") : `<div class="empty">No games found. Refresh the catalogs or check the source status.</div>`;
}
function renderLoginStatus() {
  const stores = ["Epic Games", "Steam", "GOG", "itch.io", "IndieGala", "Microsoft Store", "Fanatical", "Amazon Luna", "Ubisoft Store"];
  $("#loginStores").innerHTML = stores.map(store => {
    const state = loginStatus[store] || {};
    const known = state.loggedIn === true;
    const unknown = state.loggedIn === null || state.supported === false;
    const label = known ? "● Session indicator found" : unknown ? "● Not detectable" : "● Session not detected";
    const cls = known ? "logged" : "logged-out";
    return `<div class="login-store"><span>${escapeHtml(store)}</span><span class="${cls}" title="${escapeAttr(state.message||"")}">${label}</span><button data-login="${escapeAttr(store)}">Open store</button></div>`;
  }).join("");
}
function renderSources() {
  const good = sourceStates.filter(s => s.ok).length, total = sourceStates.length;
  $("#sourceStatus").textContent = total ? `Sources: ${good}/${total} responding · ${sourceStates.filter(s=>!s.ok).map(s=>s.name).join(", ") || "No source errors reported"}` : "Checking sources…";
  $("#sourceStatus").title = sourceStates.map(s => `${s.name}: ${s.disabled ? "Disabled" : s.ok ? "OK" : s.error}`).join("\n");
}
function escapeHtml(s) { return String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function escapeAttr(s) { return escapeHtml(s); }
function safeUrl(s) { try { const u = new URL(s); return ["https:","http:"].includes(u.protocol) ? u.href : "#"; } catch { return "#"; } }
function formatDate(s) { const d = new Date(s); return Number.isNaN(d.getTime()) ? s : d.toLocaleString(); }
async function toggleFavorite(id) {
  favorites = favorites.includes(id) ? favorites.filter(x=>x!==id) : [...favorites,id];
  await chrome.storage.local.set({favorites}); render();
}
function showDetails(id) {
  const g = games.find(x=>x.id===id); if (!g || !isVisibleForLoggedInStore(g)) return;
  const type = gameType(g);
  const selectedGenres = genreList(g);
  const genreOptions = GENRE_TAXONOMY.map(name => `<option value="${escapeAttr(name)}" ${selectedGenres.some(x=>x.toLowerCase()===name.toLowerCase())?"selected":""}>${escapeHtml(name)}</option>`).join("");
  const metaValue = (v) => Array.isArray(v) ? (v.length ? v.join(", ") : "Not supplied") : (v || "Not supplied");
  const metaSource = g.metadataSource || g.genreSource || "Store listing / not enriched";
  $("#detailContent").innerHTML = `${g.image ? `<img class="detail-image" src="${safeUrl(g.image)}" alt="">` : ""}<div class="detail-title">${escapeHtml(g.title)}</div><div class="detail-line">Store: ${escapeHtml(g.store)}</div><div class="detail-line">Category: ${type === "free" ? "Permanently free / Free to Play" : type === "upcoming" ? "Upcoming free offer" : type === "giveaway-unknown" ? "Giveaway — original value unverified" : "100% off giveaway"}</div><div class="detail-line">Original price: ${escapeHtml(g.originalPriceText || "Not supplied")}</div><div class="detail-line">Offer ends: ${escapeHtml(g.endDate ? formatDate(g.endDate) : "Not supplied")}</div><h3>Game information</h3><div class="detail-line">Developer: ${escapeHtml(metaValue(g.developer))}</div><div class="detail-line">Publisher: ${escapeHtml(metaValue(g.publisher))}</div><div class="detail-line">Release: ${escapeHtml(g.releaseDate || g.releaseYear || "Not supplied")}</div><div class="detail-line">Platforms: ${escapeHtml(metaValue(g.platforms))}</div><div class="detail-line">Metacritic: ${escapeHtml(g.metacriticScore ?? "Not supplied")}</div><div class="detail-line">Description: ${escapeHtml(g.description || "Not supplied")}</div><small>Metadata source: ${escapeHtml(metaSource)}${g.metadataCheckedAt ? " · checked " + escapeHtml(formatDate(g.metadataCheckedAt)) : ""}</small><div class="genre-editor"><label for="detailGenres">Genres (select multiple)</label><select id="detailGenres" multiple size="8">${genreOptions}</select><small>Automatic metadata: ${escapeHtml(g.genreSource || (genreList(g).length ? "Store-supplied / previously saved" : "Not available yet"))}. Manual selections take priority and remain saved locally.</small><div class="genre-actions"><button id="autoDetectGenres" data-auto-genres="${escapeAttr(g.id)}">Auto-detect genres</button><button data-enrich-metadata="${escapeAttr(g.id)}">Refresh game information</button><button id="saveGameGenres" data-game-genres="${escapeAttr(g.id)}">Save manual genres</button></div></div><div class="detail-line" id="detailPriceHistory">Price history: loading…</div><button class="claim detail-claim" data-claim="${escapeAttr(g.id)}">Claim on ${escapeHtml(g.store)}</button><button data-verify="${escapeAttr(g.id)}">Verify ownership</button><button data-mark-claimed="${escapeAttr(g.id)}">Mark as claimed ✓</button>`;
  $("#details").classList.remove("hidden");
  chrome.storage.local.get("priceHistory",d=>{const rows=d.priceHistory?.[g.id]||[];const el=$("#detailPriceHistory");if(!el)return;const known=rows.map(x=>x.currentPrice).filter(x=>Number.isFinite(x));el.textContent=rows.length?`Price history: ${rows.length} changes · lowest observed ${Math.min(...known)} · first recorded ${formatDate(rows[0].at)}`:"Price history: no observations recorded yet.";});
}
async function refresh() {
  $("#status").textContent = "Updating catalogs and checking store sessions…";
  $("#status").classList.remove("error");
  try {
    const [result, login] = await Promise.all([
      chrome.runtime.sendMessage({type:"REFRESH_GAMES"}),
      chrome.runtime.sendMessage({type:"GET_LOGIN_STATUS"})
    ]);
    games = result.games || [];
    sourceStates = result.sources || [];
    renderCrossStore(result.crossStoreGroups || [], result.possibleCrossStoreMatches || []);
    loginStatus = login || {};
    $("#updated").textContent = result.updatedAt ? "Updated " + new Date(result.updatedAt).toLocaleTimeString() : "Update failed";
    $("#status").textContent = `${games.filter(isVisibleForLoggedInStore).length} games shown (login-gated stores require sign-in)`;
    populateGenres(); renderLoginStatus(); renderSources(); render();
  } catch (error) {
    $("#status").textContent = "Could not refresh. Check your connection and reload.";
    $("#status").classList.add("error");
  }
}
document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
  b.classList.add("active"); activeFilter = b.dataset.filter; render();
}));
$("#games").addEventListener("click", e => {
  const fav = e.target.closest("[data-fav]"), detail = e.target.closest("[data-details]"), visit = e.target.closest("[data-visit]"), claim = e.target.closest("[data-claim]"), verify=e.target.closest("[data-verify]"), compare=e.target.closest("[data-compare]");
  if(compare){toggleCompare(compare.dataset.compare);}
  if (fav) toggleFavorite(fav.dataset.fav);
  if (detail) showDetails(detail.dataset.details);
  if (visit) { const game=games.find(g=>g.id===visit.dataset.visit); if(game && game.url) chrome.runtime.sendMessage({type:"OPEN_GAME_PAGE",url:game.url},r=>{if(r?.message) $("#status").textContent=r.message;}); }
  if (verify) { const game=games.find(g=>g.id===verify.dataset.verify); if(game) chrome.runtime.sendMessage({type:"VERIFY_GAME",game},r=>{$("#status").textContent=r?.message||"Verification unavailable.";}); }
  if (claim) {
    const game = games.find(g => g.id === claim.dataset.claim);
    if (game && isVisibleForLoggedInStore(game)) chrome.runtime.sendMessage({type:"CLAIM_GAME", game, url:game.url, store:game.store}, result => { if (result?.message) { $("#status").textContent = result.message; } chrome.storage.local.get("claimAttempts",d=>{claimAttempts=d.claimAttempts||[];render();}); });
  }
});
$("#loginStores").addEventListener("click", e => {
  const button = e.target.closest("[data-login]");
  if (button) { const store=button.dataset.login; chrome.runtime.sendMessage({type:"OPEN_STORE_LOGIN",store}); $("#status").textContent=`Opened ${store}. Sign in there if needed, then return and refresh. Detection is not available for every store.`; }
});
$("#search").addEventListener("input", render); $("#store").addEventListener("change", render); $("#genre").addEventListener("change", render); $("#hideOwned").addEventListener("change", render); $("#expiryFilter")?.addEventListener("change", render);
["developerFilter","publisherFilter","platformFilter","metadataFilter","yearFrom","yearTo"].forEach(id=>$("#"+id)?.addEventListener("input",render));
["metadataFilter"].forEach(id=>$("#"+id)?.addEventListener("change",render));
$("#clearFilters")?.addEventListener("click", () => { $("#search").value=""; $("#store").value="all"; $("#genre").value="all"; $("#ratingFilter").value="0"; $("#expiryFilter").value="all"; ["developerFilter","publisherFilter","platformFilter","yearFrom","yearTo"].forEach(id=>{if($("#"+id)) $("#"+id).value="";}); if($("#metadataFilter")) $("#metadataFilter").value="all"; $("#sort").value="ending"; $("#hideOwned").checked=true; quickMinRating=0; activeFilter="all"; document.querySelectorAll("nav .tab").forEach(b=>b.classList.toggle("active",b.dataset.filter==="all")); chrome.storage.local.get("settings",d=>{const settings={...(d.settings||{}),minRating:0};chrome.storage.local.set({settings});}); render(); });
document.addEventListener("keydown", e=>{if(e.key==="/"&&!/input|textarea|select/i.test(document.activeElement?.tagName||"")){e.preventDefault();$("#search").focus();}if(e.key==="Escape"&&document.activeElement===$("#search")){$("#search").value="";render();}});
$("#sort").addEventListener("change", render); $("#refresh").addEventListener("click", refresh);
$("#closeDetails").addEventListener("click", () => $("#details").classList.add("hidden"));
$("#details").addEventListener("click", async e => {
  const autoGenres=e.target.closest("[data-auto-genres]");
  if(autoGenres){const id=autoGenres.dataset.autoGenres;autoGenres.disabled=true;autoGenres.textContent="Checking…";try{const result=await chrome.runtime.sendMessage({type:"DETECT_GAME_GENRES",id});if(result?.ok){const game=games.find(x=>x.id===id);if(game){game.genres=result.genres||[];game.genreSource=result.source||"Store metadata";}populateGenres();showDetails(id);render();}else{autoGenres.disabled=false;autoGenres.textContent="Auto-detect genres";const note=document.createElement("small");note.textContent=result?.error||"No genre metadata was returned.";autoGenres.parentElement.append(note);}}catch(err){autoGenres.disabled=false;autoGenres.textContent="Auto-detect genres";}}
  const enrichMetadata=e.target.closest("[data-enrich-metadata]");
  if(enrichMetadata){const id=enrichMetadata.dataset.enrichMetadata;enrichMetadata.disabled=true;enrichMetadata.textContent="Loading…";try{const result=await chrome.runtime.sendMessage({type:"ENRICH_GAME_METADATA",id});if(result?.ok){const game=games.find(x=>x.id===id);if(game)Object.assign(game,result.metadata,{metadataSource:result.metadata.source,metadataCheckedAt:result.metadata.checkedAt});showDetails(id);render();}else{enrichMetadata.disabled=false;enrichMetadata.textContent="Refresh game information";showInlineMessage(result?.error||"Metadata is unavailable.");}}catch(err){enrichMetadata.disabled=false;enrichMetadata.textContent="Refresh game information";showInlineMessage(String(err));}}
  const saveGenres=e.target.closest("[data-game-genres]");
  if(saveGenres){const id=saveGenres.dataset.gameGenres;const selected=[...$("#detailGenres").selectedOptions].map(o=>o.value);gameGenres[id]=selected;await chrome.storage.local.set({gameGenres});const game=games.find(x=>x.id===id);if(game)game.genres=selected;populateGenres();render();saveGenres.textContent="Saved ✓";}
  const retry=e.target.closest("[data-retry]");
  if(retry){const data=await chrome.storage.local.get("games");const game=(data.games||[]).find(g=>g.id===retry.dataset.retry);if(game){retry.disabled=true;const r=await chrome.runtime.sendMessage({type:"RETRY_CLAIM",game});retry.textContent=r?.status||"Started";}}
  const marked = e.target.closest("[data-mark-claimed]");
  if (marked) { const game=games.find(g=>g.id===marked.dataset.markClaimed); if(game){await chrome.runtime.sendMessage({type:"MARK_CLAIMED",game});const owned=await chrome.storage.local.get("claimedGames");claimedGames=owned.claimedGames||[];render();$("#status").textContent="Saved in Claimed games.";} }
  const verify=e.target.closest("[data-verify]");
  if(verify){const game=games.find(g=>g.id===verify.dataset.verify);if(game)chrome.runtime.sendMessage({type:"VERIFY_GAME",game},r=>{$("#status").textContent=r?.message||"Verification unavailable.";});}
  const claim = e.target.closest("[data-claim]");
  if (claim) {
    const game = games.find(g => g.id === claim.dataset.claim);
    if (game && isVisibleForLoggedInStore(game)) {
      chrome.runtime.sendMessage({type:"CLAIM_GAME", game, url:game.url, store:game.store}, result => { if (result?.message) $("#status").textContent = result.message; chrome.storage.local.get("claimAttempts",d=>{claimAttempts=d.claimAttempts||[];render();}); });
    }
  }
  if (e.target === $("#details")) $("#details").classList.add("hidden");
});
(async () => {
  const saved = await chrome.storage.local.get(["favorites","compareIds","gameGenres"]);
  gameGenres = saved.gameGenres || {}; favorites = saved.favorites || []; compareIds=saved.compareIds||[]; updateCompareCount(); const pref=(await chrome.storage.local.get("settings")).settings||{}; quickMinRating=Number(pref.minRating)||0; if($("#ratingFilter")) $("#ratingFilter").value=String([0,5,6,7,7.5,8,8.5,9].includes(quickMinRating)?quickMinRating:0);
  const owned = await chrome.storage.local.get(["claimedGames","claimAttempts"]); claimedGames = owned.claimedGames || []; claimAttempts=owned.claimAttempts||[];
  refresh();
})();
// Internal popup navigation: no extension pages are opened in separate tabs.
document.querySelectorAll(".view-tab[data-view]").forEach(button=>button.addEventListener("click",()=>showView(button.dataset.view)));
document.querySelectorAll(".more-link").forEach(button=>button.addEventListener("click",()=>{showView(button.dataset.view);$("#moreMenu").classList.add("hidden");$("#moreToggle").setAttribute("aria-expanded","false");}));
$("#moreToggle").addEventListener("click",()=>{const menu=$("#moreMenu"),open=menu.classList.toggle("hidden")===false;$("#moreToggle").setAttribute("aria-expanded",String(open));});
$("#ratingFilter").addEventListener("change",async()=>{quickMinRating=Number($("#ratingFilter").value)||0;const d=await chrome.storage.local.get("settings"),settings={...(d.settings||{}),minRating:quickMinRating};await chrome.storage.local.set({settings});render();});
function showView(view){
  ["games","settings","claimed","recommendations","wishlist","compare","dashboard","automation","prices","crossstore","discovery","library","sync","intelligence","calendar","diagnostics"].forEach(name=>$("#"+name+"View").classList.toggle("hidden",name!==view));
  document.querySelectorAll(".view-tab").forEach(b=>b.classList.toggle("active",b.dataset.view===view || (b.id==="moreToggle" && !["games","recommendations","wishlist","claimed"].includes(view))));
  if(view==="settings") loadSettings();
  if(view==="claimed") loadClaimed(); if(view==="games") render();
  if(view==="discovery") renderDiscovery(); if(view==="library") renderLibrary(); if(view==="recommendations") renderRecommendations(); if(view==="wishlist") renderWishlist(); if(view==="compare") renderComparison(); if(view==="dashboard") renderDashboard(); if(view==="automation") renderAutomation(); if(view==="prices") renderPriceHistory(); if(view==="calendar") renderCalendar(); if(view==="intelligence") renderDealIntelligence(); if(view==="diagnostics") renderDiagnostics();
}
async function loadSettings(){
  const s=(await chrome.storage.local.get("settings")).settings||{};
  $("#preferredGenres").value=(s.preferredGenres||[]).join(", ");
  $("#claimOnly100").checked=!!s.claimOnly100; $("#claimMinRating").value=s.claimMinRating??0;
  $("#listOnly").checked=!!s.listOnly;
  $("#intervalHours").value=String(s.intervalHours??1); $("#minRating").value=s.minRating??0; quickMinRating=Number(s.minRating)||0; if($("#ratingFilter")) $("#ratingFilter").value=String([0,5,6,7,7.5,8,8.5,9].includes(quickMinRating)?quickMinRating:0);
  document.querySelectorAll("#types input").forEach(x=>x.checked=(s.skipTypes||[]).includes(x.value));
  document.querySelectorAll("#storeEngines input").forEach(x=>x.checked=s.enabledStores?.[x.value]!==false);
}
$("#saveSettings").addEventListener("click",async()=>{
  const settings={preferredGenres:$("#preferredGenres").value.split(",").map(x=>x.trim()).filter(Boolean),claimOnly100:$("#claimOnly100").checked,claimMinRating:Number($("#claimMinRating").value),listOnly:$("#listOnly").checked,intervalHours:Number($("#intervalHours").value),minRating:Number($("#minRating").value),skipTypes:[...document.querySelectorAll("#types input:checked")].map(x=>x.value),enabledStores:Object.fromEntries([...document.querySelectorAll("#storeEngines input")].map(x=>[x.value,x.checked]))};
  await chrome.runtime.sendMessage({type:"SAVE_SETTINGS",settings}); quickMinRating=settings.minRating; if($("#ratingFilter")) $("#ratingFilter").value=String([0,5,6,7,7.5,8,8.5,9].includes(quickMinRating)?quickMinRating:0); render(); $("#settingsStatus").textContent="Saved ✓";
});
async function loadClaimed(){
  const data=await chrome.storage.local.get(["claimedGames","claimAttempts"]); claimedGames=data.claimedGames||[]; const attempts=data.claimAttempts||[]; claimAttempts=attempts;
  $("#claimedList").innerHTML=(claimedGames.length||attempts.length)?`<h3>Confirmed / manually marked</h3>${claimedGames.map(g=>`<article class="claimed-item"><b>${escapeHtml(g.title)}</b><div>${escapeHtml(g.store)} · ${escapeHtml(g.originalPriceText||"")}</div><small>${escapeHtml(g.claimStatus||"Claimed")}</small></article>`).join("")}<h3>Claim attempts & verification</h3>${attempts.map(g=>`<article class="claimed-item"><b>${escapeHtml(g.title||"Game")}</b><div>${escapeHtml(g.store||"")} · <strong>${escapeHtml(g.status||"UNKNOWN")}</strong></div><small>${escapeHtml(g.message||"No details")}</small>${["FAILED","UNKNOWN","NEEDS_MANUAL","LOGIN_REQUIRED","NOT_OWNED"].includes(g.status)?` <button data-retry="${escapeAttr(g.id)}">Retry</button>`:""}</article>`).join("")}`:'<div class="empty">No games marked as claimed yet.</div>';
}
$("#exportCsv").addEventListener("click",()=>{
  const cols=["title","store","type","originalPriceText","currency","url","startDate","endDate","claimedAt","claimStatus"];
  const csv=[cols.join(","),...claimedGames.map(g=>cols.map(k=>'"'+String(g[k]??"").replace(/"/g,'""')+'"').join(","))].join("\r\n");
  const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="claimed-games.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});

$("#claimAll")?.addEventListener("click",async()=>{const candidates=games.filter(g=>isVisibleForLoggedInStore(g));if(!candidates.length){$("#status").textContent="No eligible games to claim.";return;}if(!confirm(`Start claim attempts for ${candidates.length} games? Claim attempts will run in background store pages; some stores may require manual confirmation.`))return;$("#status").textContent="Starting Claim All…";const r=await chrome.runtime.sendMessage({type:"CLAIM_ALL",games:candidates});$("#status").textContent=r?.message||"Claim attempts finished.";});


// V15: explainable personalization, wishlist, comparison and catalog dashboard.
function updateCompareCount(){ const el=$("#compareCount"); if(el) el.textContent=String(compareIds.length); }
async function toggleCompare(id){
  if(compareIds.includes(id)) compareIds=compareIds.filter(x=>x!==id);
  else if(compareIds.length>=3){$("#status").textContent="You can compare up to 3 games at once.";return;}
  else compareIds.push(id);
  await chrome.storage.local.set({compareIds}); updateCompareCount(); render();
  if(!$("#compareView").classList.contains("hidden")) renderComparison();
}
function qualityScore(g){ const r=Number(g.rating); return Number.isFinite(r)&&r>0?`${r.toFixed(1)}/10 (source rating)`:"Not rated"; }
function discountScore(g){
  const d=Number(g.discountPercent); if(Number.isFinite(d)&&d>0) return `${Math.max(0,Math.min(100,d))}% discount`;
  if(gameType(g)==="giveaway") return "100% (giveaway classification)";
  if(gameType(g)==="free") return "Free-to-play; no discount score";
  return "Insufficient price data";
}
function reliabilityLabel(g){
  const candidates=sourceStates.filter(x=>String(x.name||"").toLowerCase().includes(String(g.store||"").toLowerCase()) || String(g.store||"").toLowerCase().includes(String(x.name||"").toLowerCase()));
  if(!candidates.length) return "Not independently assessed";
  return candidates.some(x=>x.ok)?"Source responding at last check":"Source error at last check";
}
function makeMiniCard(g,reason){return `<article class="claimed-item"><b>${escapeHtml(g.title)}</b><div>${escapeHtml(g.store)} · ${escapeHtml(genreOf(g))}</div><small>${escapeHtml(reason||"")}</small><div class="mini-actions"><button data-mini-compare="${escapeAttr(g.id)}">Compare</button><button data-mini-save="${escapeAttr(g.id)}">${isFavorite(g)?"Remove saved":"Save"}</button><button data-mini-visit="${escapeAttr(g.id)}">Visit</button></div></article>`;}
function renderRecommendations(){
 const settings={}; chrome.storage.local.get("settings",data=>{
  const preferred=(data.settings?.preferredGenres||[]).map(x=>x.toLowerCase());
  const favGenres=[...new Set(games.filter(isFavorite).flatMap(genreList).map(x=>x.toLowerCase()))];
  const pool=games.filter(g=>isVisibleForLoggedInStore(g)&&!isOwned(g));
  const ranked=pool.map(g=>{const genres=genreList(g).map(x=>x.toLowerCase()),match=genres.some(x=>preferred.includes(x)),similar=genres.some(x=>favGenres.includes(x)),rating=Number(g.rating)||0;return {g,score:(match?5:0)+(similar?3:0)+(rating?Math.min(2,rating/5):0),reason:match?"Matches a preferred genre":similar?"Similar to a saved game's genre":rating?`Rated ${rating.toFixed(1)}/10; no genre preference match`:"Catalog match; limited personalization data"};}).sort((a,b)=>b.score-a.score);
  const chosen=ranked.slice(0,12); $("#recommendationList").innerHTML=chosen.length?chosen.map(x=>makeMiniCard(x.g,x.reason)).join():"<div class='empty'>No recommendations yet. Refresh the catalog or save games to build preference signals.</div>";
 });
}
function renderWishlist(){const list=games.filter(g=>isFavorite(g));$("#wishlistList").innerHTML=list.length?list.map(g=>makeMiniCard(g,"Saved to your wishlist")).join():"<div class='empty'>Your wishlist is empty. Use ☆ on a game card to save it.</div>";}
function renderComparison(){const list=compareIds.map(id=>games.find(g=>g.id===id)).filter(Boolean);$("#comparisonList").innerHTML=list.length?`<div class="compare-grid">${list.map(g=>`<article class="claimed-item"><b>${escapeHtml(g.title)}</b><div>Store: ${escapeHtml(g.store)}</div><div>Type: ${escapeHtml(gameType(g))}</div><div>Original price: ${escapeHtml(g.originalPriceText||"Unknown")}</div><div>Discount: ${escapeHtml(discountScore(g))}</div><div>Game quality: ${escapeHtml(qualityScore(g))}</div><div>Genre: ${escapeHtml(genreOf(g))}</div><div>Ends: ${escapeHtml(g.endDate?formatDate(g.endDate):"Unknown")}</div><small>Source reliability: ${escapeHtml(reliabilityLabel(g))}</small><button data-remove-compare="${escapeAttr(g.id)}">Remove</button></article>`).join("")}</div>`:"<div class='empty'>No games selected. Add games with Compare from the Games tab.</div>";}
async function renderDashboard(){
 const visible=games.filter(isVisibleForLoggedInStore),temp=visible.filter(g=>["giveaway","giveaway-unknown"].includes(gameType(g))),free=visible.filter(g=>gameType(g)==="free"),wish=games.filter(isFavorite);
 const d=await chrome.storage.local.get(["claimedGames","claimAttempts","calendarMissedV22","automationLog","updatedAt"]);
 const owned=d.claimedGames||[], attempts=d.claimAttempts||[], missed=d.calendarMissedV22||[], log=d.automationLog||[];
 const totals={}; visible.forEach(g=>{const v=Number(g.originalPrice);if(v>0){const c=g.currency||"Unknown currency";totals[c]=(totals[c]||0)+v;}});
 const savings=Object.entries(totals).map(([c,v])=>`${v.toFixed(2)} ${c}`).join(" + ")||"No verified price totals";
 const confirmed=attempts.filter(a=>a.status==="OWNED_CONFIRMED").length;
 const attempted=attempts.length, manual=owned.length;
 const stats=[["Catalog games",visible.length],["Temporary offers",temp.length],["Free-to-play",free.length],["Wishlist",wish.length],["User-marked claimed",manual],["Store-confirmed ownership",confirmed],["Claim attempts",attempted],["Missed deals",missed.length],["Known original-price total",savings],["Sources responding",`${sourceStates.filter(x=>x.ok).length}/${sourceStates.length||0}`]];
 $("#dashboardStats").innerHTML=stats.map(([k,v])=>`<div class="stat-card"><small>${escapeHtml(k)}</small><b>${escapeHtml(v)}</b></div>`).join("");
 const byStore={};visible.forEach(g=>{const k=g.store||"Unknown";byStore[k]=(byStore[k]||0)+1;});
 $("#dashboardStores").innerHTML=Object.entries(byStore).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="dashboard-store"><b>${escapeHtml(k)}</b><span>${v} catalog game(s)</span></div>`).join("")||'<div class="activity-empty">No store data available yet.</div>';
 const events=[];
 attempts.forEach(a=>events.push({at:a.updatedAt||a.timestamp||a.createdAt,label:`Claim: ${a.title||a.name||a.id||"Game"}`,detail:a.status||"Attempt recorded"}));
 log.slice(-15).forEach(a=>events.push({at:a.at||a.timestamp||a.time,label:a.message||a.action||"Automation activity",detail:a.status||"Automation"}));
 missed.forEach(g=>events.push({at:g.missedAt||g.endDate,label:`Missed offer: ${g.title||"Unknown game"}`,detail:g.store||"Store unavailable"}));
 const timeline=events.filter(e=>e.at&&Number.isFinite(new Date(e.at).getTime())).sort((a,b)=>new Date(b.at)-new Date(a.at)).slice(0,12);
 $("#dashboardTimeline").innerHTML=timeline.length?timeline.map(e=>`<div class="activity-item"><b>${escapeHtml(e.label)}</b><small>${escapeHtml(e.detail)} · ${escapeHtml(new Date(e.at).toLocaleString())}</small></div>`).join(""):'<div class="activity-empty">No recorded activity yet. Claim attempts and missed offers will appear here when timestamped records are available.</div>';
}
function handleMiniActions(e){
 const c=e.target.closest("[data-mini-compare]"),s=e.target.closest("[data-mini-save]"),v=e.target.closest("[data-mini-visit]"),r=e.target.closest("[data-remove-compare]");
 if(c)toggleCompare(c.dataset.miniCompare);
 if(s)toggleFavorite(s.dataset.miniSave);
 if(v){const g=games.find(x=>x.id===v.dataset.miniVisit);if(g?.url)chrome.runtime.sendMessage({type:"OPEN_GAME_PAGE",url:g.url});}
 if(r)toggleCompare(r.dataset.removeCompare);
}
["recommendationList","wishlistList","comparisonList"].forEach(id=>$("#"+id).addEventListener("click",handleMiniActions));
$("#clearCompare").addEventListener("click",async()=>{compareIds=[];await chrome.storage.local.set({compareIds});updateCompareCount();renderComparison();render();});

// V16 automation UI
async function renderAutomation(){const state=await chrome.runtime.sendMessage({type:"GET_AUTOMATION_STATE"});const q=state?.queue||[],log=state?.log||[];$("#queueSummary").textContent=`${q.length} queued · ${state?.paused?"Paused":"Active"} · ${state?.running?"Processing a game":"Idle"}`;$("#queueItems").innerHTML=q.length?q.map((g,i)=>`<article class="claimed-item"><b>${escapeHtml(g.title)}</b><div>${escapeHtml(g.store)} · Position ${i+1}</div></article>`).join(""):'<div class="empty">Queue is empty.</div>';
$("#automationLog").innerHTML=log.length?log.slice(0,40).map(x=>`<article class="claimed-item"><b>${escapeHtml(x.title||"Game")}</b><div>${escapeHtml(x.store||"")} · <strong>${escapeHtml(x.status||"UNKNOWN")}</strong> · ${escapeHtml(formatDate(x.at))}</div><small>${escapeHtml(x.message||"")}</small></article>`).join(""):'<div class="empty">No automation activity yet.</div>';}
$("#queueVisible")?.addEventListener("click",async()=>{const s=(await chrome.storage.local.get("settings")).settings||{};const candidates=games.filter(g=>isVisibleForLoggedInStore(g)&&(!s.claimOnly100||gameType(g)==="giveaway")&&(!Number(s.claimMinRating)||Number(g.rating)>=Number(s.claimMinRating))&&(!Number(s.claimMinRating)||Number(g.rating)>0));const r=await chrome.runtime.sendMessage({type:"QUEUE_CLAIMS",games:candidates});$("#queueSummary").textContent=r?.message||"Queue request completed.";renderAutomation();});
$("#pauseQueue")?.addEventListener("click",async()=>{await chrome.runtime.sendMessage({type:"PAUSE_CLAIM_QUEUE"});renderAutomation();});
$("#resumeQueue")?.addEventListener("click",async()=>{await chrome.runtime.sendMessage({type:"RESUME_CLAIM_QUEUE"});renderAutomation();});
$("#clearQueue")?.addEventListener("click",async()=>{await chrome.runtime.sendMessage({type:"CLEAR_CLAIM_QUEUE"});renderAutomation();});


// V17 Price Tracker UI and portable local backup.
let priceHistoryCache={};
async function renderPriceHistory(){
 const data=await chrome.storage.local.get("priceHistory"); priceHistoryCache=data.priceHistory||{};
 const rows=Object.values(priceHistoryCache).flat().sort((a,b)=>String(b.at).localeCompare(String(a.at)));
 const q=(document.querySelector("#priceSearch")?.value||"").trim().toLowerCase();
 const filtered=rows.filter(x=>!q||`${x.title} ${x.store}`.toLowerCase().includes(q));
 const gamesTracked=Object.keys(priceHistoryCache).length;
 $("#priceSummary").textContent=`${gamesTracked} games tracked · ${rows.length} recorded price changes`;
 $("#priceHistoryList").innerHTML=filtered.length?filtered.slice(0,250).map(x=>`<article class="claimed-item"><b>${escapeHtml(x.title)}</b><div>${escapeHtml(x.store)} · ${escapeHtml(x.type)}</div><div>Observed price: ${x.currentPrice===0?"0 (listed free)":escapeHtml(String(x.currentPrice))} ${escapeHtml(x.currency||"")}</div><div>Original price: ${x.originalPrice===null?"Unknown":escapeHtml(String(x.originalPrice)+" "+(x.currency||""))} · Discount: ${x.discountPercent===null?"Unknown":escapeHtml(String(x.discountPercent)+"%")}</div><small>${escapeHtml(formatDate(x.at))}</small>${x.url?`<button data-price-visit="${escapeAttr(x.id)}">Visit offer</button>`:""}</article>`).join(""):'<div class="empty">No price history yet. Refresh the catalog after installing V17 to start recording observations.</div>';
}
$("#priceSearch")?.addEventListener("input",renderPriceHistory);
$("#priceHistoryList")?.addEventListener("click",e=>{const b=e.target.closest("[data-price-visit]");if(!b)return;const rows=priceHistoryCache[b.dataset.priceVisit]||[];const url=rows.at(-1)?.url;if(url)chrome.runtime.sendMessage({type:"OPEN_GAME_PAGE",url});});
$("#exportPriceCsv")?.addEventListener("click",async()=>{const d=await chrome.storage.local.get("priceHistory"),rows=Object.values(d.priceHistory||{}).flat(),cols=["title","store","type","currentPrice","originalPrice","currency","discountPercent","at","url"];const csv=[cols.join(","),...rows.map(r=>cols.map(k=>'"'+String(r[k]??"").replace(/"/g,'""')+'"').join(","))].join("\r\n");const blob=new Blob(["\ufeff"+csv],{type:"text/csv;charset=utf-8"}),u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download="multigame-price-history.csv";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});
$("#backupPriceJson")?.addEventListener("click",async()=>{const d=await chrome.storage.local.get(["priceHistory","favorites"]),blob=new Blob([JSON.stringify({format:"MultiGameClaimerPriceHistory",version:1,...d},null,2)],{type:"application/json"}),u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download="multigame-price-backup.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});
$("#importPriceJson")?.addEventListener("click",()=>$("#priceImportFile").click());
$("#priceImportFile")?.addEventListener("change",async e=>{const file=e.target.files?.[0];if(!file)return;try{const obj=JSON.parse(await file.text());if(obj.format!=="MultiGameClaimerPriceHistory"||!obj.priceHistory||typeof obj.priceHistory!=="object")throw new Error("Invalid backup format");const d=await chrome.storage.local.get("priceHistory"),merged={...(d.priceHistory||{})};for(const [id,arr] of Object.entries(obj.priceHistory)){if(!Array.isArray(arr))continue;const map=new Map([...(merged[id]||[]),...arr].filter(x=>x&&typeof x.at==="string").map(x=>[`${x.at}|${x.currentPrice}|${x.originalPrice}`,x]));merged[id]=[...map.values()].sort((a,b)=>a.at.localeCompare(b.at)).slice(-100);}await chrome.storage.local.set({priceHistory:merged});await renderPriceHistory();$("#priceSummary").textContent="Backup imported successfully.";}catch(err){$("#priceSummary").textContent="Import failed: "+String(err.message||err);}e.target.value="";});
$("#clearPriceHistory")?.addEventListener("click",async()=>{if(!confirm("Delete all locally recorded price history? This cannot be undone unless you exported a backup."))return;await chrome.storage.local.set({priceHistory:{}});await renderPriceHistory();});


// V18: cross-store discovery and source diagnostics.
async function loadCrossStore(){const d=await chrome.storage.local.get(["crossStoreGroups","possibleCrossStoreMatches","sources","sourceHistory"]);sourceStates=d.sources||sourceStates;renderCrossStore(d.crossStoreGroups||[],d.possibleCrossStoreMatches||[]);}
function renderCrossStore(groups,possible=[]){const host=$("#crossStoreList"),suggestions=$("#possibleCrossStoreList");if(host)host.innerHTML=groups.length?groups.map(group=>`<article class="claimed-item"><b>${escapeHtml(group.title)}</b><div>${group.storeCount} stores found · Exact normalized title</div>${group.stores.map(item=>`<div class="detail-line"><strong>${escapeHtml(item.store)}</strong> · ${escapeHtml(item.status||item.type||"Offer") + " · " + escapeHtml(item.currency||"Currency unknown") + " " + escapeHtml(item.currentPrice==null?"Price unknown":String(item.currentPrice))} · <button data-cross-visit="${escapeAttr(item.url)}">Visit ↗</button></div>`).join("")}</article>`).join(""):`<div class="empty">No exact-title matches across multiple stores yet.</div>`;if(suggestions)suggestions.innerHTML=possible.length?possible.map(pair=>`<article class="claimed-item"><b>${escapeHtml(pair.title)}</b><div>Possible title match · ${pair.score}% similarity · Not merged</div>${pair.entries.map(item=>`<div class="detail-line"><strong>${escapeHtml(item.store)}</strong> · ${escapeHtml(item.title)} · <button data-cross-visit="${escapeAttr(item.url)}">Visit ↗</button></div>`).join("")}<small>Check editions, platform versions and product pages before treating these as the same game.</small></article>`).join(""):`<div class="empty">No high-confidence similar-title candidates found. Similarity suggestions are never merged automatically.</div>`;}
document.addEventListener("click",e=>{const b=e.target.closest("[data-cross-visit]");if(b){chrome.runtime.sendMessage({type:"OPEN_GAME_PAGE",url:b.dataset.crossVisit});}});


// V19: metadata-backed discovery and transparent community signals.
function discoveryTags(g){
 const raw=[g.genre,g.genres,g.category,g.tags].filter(Boolean).join(",");
 return [...new Set(raw.split(/[;,|]/).map(x=>x.trim()).filter(Boolean))];
}
function renderDiscovery(){
 const q=(document.querySelector("#discoverySearch")?.value||"").trim().toLowerCase();
 const filter=document.querySelector("#discoveryFilter")?.value||"all";
 let pool=games.filter(g=>isVisibleForLoggedInStore(g));
 if(q) pool=pool.filter(g=>`${g.title} ${g.store} ${discoveryTags(g).join(" ")} ${g.platforms||""}`.toLowerCase().includes(q));
 if(filter==="rated") pool=pool.filter(g=>Number(g.rating)>0);
 if(filter==="upcoming") pool=pool.filter(g=>gameType(g)==="upcoming");
 if(filter==="multiplayer") pool=pool.filter(g=>/multi.?player|co.?op/i.test(String(g.multiplayer||"")+" "+String(g.tags||"")));
 if(filter==="indie") pool=pool.filter(g=>/indie/i.test(String(g.category||"")+" "+String(g.tags||"")));
 const rated=pool.filter(g=>Number(g.rating)>0).length,upcoming=pool.filter(g=>gameType(g)==="upcoming").length;
 $("#discoverySummary").textContent=`${pool.length} results · ${rated} with supplied ratings · ${upcoming} upcoming offers`;
 pool.sort((a,b)=>(Number(b.rating)||0)-(Number(a.rating)||0));
 $("#discoveryList").innerHTML=pool.length?pool.slice(0,100).map(g=>{const tags=discoveryTags(g);const rating=Number(g.rating)>0?`★ ${Number(g.rating).toFixed(1)}/10 · ${escapeHtml(g.ratingSource||"source not specified")}`:"No community rating supplied";const platform=g.platforms?`Platforms: ${escapeHtml(g.platforms)}`:"Platforms: not supplied";const release=g.releaseDate?`Release: ${escapeHtml(formatDate(g.releaseDate))}`:"Release date: not supplied";return `<article class="claimed-item"><b>${escapeHtml(g.title)}</b><div>${escapeHtml(g.store)} · ${escapeHtml(gameType(g))}</div><div>${rating}</div><div>${platform} · ${release}</div><div>Tags: ${tags.length?tags.map(escapeHtml).join(", "):"Not supplied"}</div><small>${escapeHtml(g.multiplayer?"Multiplayer metadata supplied":"No multiplayer metadata")}</small><button data-discovery-visit="${escapeAttr(g.id)}">Visit ↗</button></article>`;}).join(""):`<div class="empty">No games match this discovery filter. The catalog may not provide the requested metadata.</div>`;
}
$("#discoverySearch")?.addEventListener("input",renderDiscovery);
$("#discoveryFilter")?.addEventListener("change",renderDiscovery);
$("#discoveryList")?.addEventListener("click",e=>{const b=e.target.closest("[data-discovery-visit]");if(!b)return;const g=games.find(x=>x.id===b.dataset.discoveryVisit);if(g?.url)chrome.runtime.sendMessage({type:"OPEN_GAME_PAGE",url:g.url});});


// V20: unified local library, backlog, collections and portable backup.
const LIB_KEYS = ["claimedGames","backlog","gameCollections","libraryNotes","libraryRecords"];
function libraryCatalog(data){
 const map=new Map();
 for(const g of (games||[])) if(g?.id) map.set(g.id,{...g});
 for(const g of (data.libraryRecords||[])) if(g?.id) map.set(g.id,{...(map.get(g.id)||{}),...g});
 for(const g of (data.claimedGames||[])) if(g?.id) map.set(g.id,{...(map.get(g.id)||{}),...g});
 return [...map.values()];
}
function ownershipLabel(g, claimed){
 const a=(claimAttempts||[]).find(x=>x.id===g.id);
 if(a?.status==="OWNED_CONFIRMED") return "Ownership confirmed by store-specific check";
 if(claimed.some(x=>x.id===g.id)) return "User-marked as claimed · not independently verified";
 if(g.ownershipSource==="csv-import") return "Imported ownership entry · not store-verified";
 if(a?.status==="NOT_OWNED") return "Not owned (last check)";
 return "Unknown · ownership not verified";
}
async function renderLibrary(){
 const d=await chrome.storage.local.get([...LIB_KEYS,"claimAttempts"]); claimedGames=d.claimedGames||[]; claimAttempts=d.claimAttempts||[];
 const catalog=libraryCatalog(d), backlog=d.backlog||{}, collections=d.gameCollections||[];
 if(catalog.length) await chrome.storage.local.set({libraryRecords:catalog});
 const confirmed=claimAttempts.filter(x=>x.status==="OWNED_CONFIRMED").length;
 $("#libraryStats").innerHTML=[["Catalog entries",catalog.length],["User-marked claimed",claimedGames.length],["Store-confirmed",confirmed],["Backlog",Object.keys(backlog).length]].map(([a,b])=>`<div class="stat-card"><small>${a}</small><b>${b}</b></div>`).join("");
 $("#libraryList").innerHTML=catalog.length?catalog.map(g=>{const state=backlog[g.id]||"Not Started";return `<article class="claimed-item"><b>${escapeHtml(g.title||"Untitled game")}</b><div>${escapeHtml(g.store||"Unknown store")} · ${escapeHtml(ownershipLabel(g,claimedGames))}</div><label class="setting-field">Backlog status<select data-backlog="${escapeAttr(g.id)}"><option ${state==="Not Started"?"selected":""}>Not Started</option><option ${state==="Playing"?"selected":""}>Playing</option><option ${state==="Completed"?"selected":""}>Completed</option><option ${state==="On Hold"?"selected":""}>On Hold</option></select></label><div class="actions"><button data-library-note="${escapeAttr(g.id)}">Add/edit note</button>${collections.map(c=>`<button data-add-collection="${escapeAttr(c.id)}" data-game="${escapeAttr(g.id)}">+ ${escapeHtml(c.name)}</button>`).join("")}</div></article>`;}).join(""):'<div class="empty">No games in the library yet. Refresh game catalogs to populate it.</div>';
 $("#collectionsList").innerHTML=collections.length?collections.map(c=>`<article class="claimed-item"><b>${escapeHtml(c.name)}</b><div>${(c.gameIds||[]).length} game(s)</div><button data-delete-collection="${escapeAttr(c.id)}">Delete collection</button></article>`).join(""):'<div class="empty">No custom collections yet.</div>';
}
$("#libraryList")?.addEventListener("change",async e=>{const el=e.target.closest("[data-backlog]");if(!el)return;const d=await chrome.storage.local.get("backlog"),b=d.backlog||{};b[el.dataset.backlog]=el.value;await chrome.storage.local.set({backlog:b});renderLibrary();});
$("#libraryList")?.addEventListener("click",async e=>{
 const note=e.target.closest("[data-library-note]"),add=e.target.closest("[data-add-collection]");
 if(note){const id=note.dataset.libraryNote,d=await chrome.storage.local.get("libraryNotes"),notes=d.libraryNotes||{},value=prompt("Game note:",notes[id]||"");if(value!==null){notes[id]=value;await chrome.storage.local.set({libraryNotes:notes});}}
 if(add){const d=await chrome.storage.local.get("gameCollections"),cs=d.gameCollections||[],c=cs.find(x=>x.id===add.dataset.addCollection);if(c){c.gameIds=[...new Set([...(c.gameIds||[]),add.dataset.game])];await chrome.storage.local.set({gameCollections:cs});renderLibrary();}}
});
$("#createCollection")?.addEventListener("click",async()=>{const name=$("#newCollectionName").value.trim();if(!name)return;const d=await chrome.storage.local.get("gameCollections"),cs=d.gameCollections||[];if(cs.some(c=>c.name.toLowerCase()===name.toLowerCase()))return;cs.push({id:"col_"+Date.now(),name,gameIds:[]});await chrome.storage.local.set({gameCollections:cs});$("#newCollectionName").value="";renderLibrary();});
$("#collectionsList")?.addEventListener("click",async e=>{const b=e.target.closest("[data-delete-collection]");if(!b)return;const d=await chrome.storage.local.get("gameCollections"),cs=(d.gameCollections||[]).filter(c=>c.id!==b.dataset.deleteCollection);await chrome.storage.local.set({gameCollections:cs});renderLibrary();});
function downloadJson(name,obj){const blob=new Blob([JSON.stringify(obj,null,2)],{type:"application/json"}),u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
$("#exportLibrary")?.addEventListener("click",async()=>{const d=await chrome.storage.local.get([...LIB_KEYS,"favorites","compareIds"]);downloadJson("multigame-library-backup.json",{format:"MultiGameClaimerLibrary",version:1,exportedAt:new Date().toISOString(),data:d});});
$("#importLibrary")?.addEventListener("click",()=>$("#libraryImportFile").click());
$("#libraryImportFile")?.addEventListener("change",async e=>{const f=e.target.files?.[0];if(!f)return;try{const obj=JSON.parse(await f.text());if(obj.format!=="MultiGameClaimerLibrary"||!obj.data||typeof obj.data!=="object")throw new Error("Invalid library backup");const allowed=[...LIB_KEYS,"favorites","compareIds"],clean={};for(const k of allowed)if(obj.data[k]!==undefined)clean[k]=obj.data[k];const current=await chrome.storage.local.get(allowed);for(const key of ["claimedGames","libraryRecords"]){if(Array.isArray(clean[key])){const map=new Map((current[key]||[]).filter(x=>x?.id).map(x=>[String(x.id),x]));for(const row of clean[key])if(row?.id)map.set(String(row.id),{...(map.get(String(row.id))||{}),...row});clean[key]=[...map.values()];}}for(const key of ["backlog","libraryNotes"]){if(clean[key]&&typeof clean[key]==="object")clean[key]={...(current[key]||{}),...clean[key]};}if(Array.isArray(clean.gameCollections)){const map=new Map((current.gameCollections||[]).map(x=>[x.id,x]));for(const c of clean.gameCollections)if(c?.id)map.set(c.id,{...(map.get(c.id)||{}),...c,gameIds:[...new Set([...(map.get(c.id)?.gameIds||[]),...(c.gameIds||[])])]});clean.gameCollections=[...map.values()];}await chrome.storage.local.set(clean);await renderLibrary();showInlineMessage("Library backup merged. Existing local records were preserved.");}catch(err){showInlineMessage("Import failed: "+err.message);}e.target.value="";});


// V39: reconcile local catalog, claimed records and portable library imports without cloud access.
function normalizeLibraryTitle(value){return String(value||"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();}
async function syncLocalLibrary(){
 const keys=["games","claimedGames","libraryRecords","backlog","gameCollections","libraryNotes"];
 const d=await chrome.storage.local.get(keys),map=new Map();
 const add=(row,source)=>{if(!row||!row.id)return;const id=String(row.id);const prev=map.get(id)||{};map.set(id,{...prev,...row,id,librarySources:[...new Set([...(prev.librarySources||[]),source])]});};
 for(const g of d.libraryRecords||[])add(g,"saved-library");
 for(const g of d.games||[])add(g,"offer-catalog");
 for(const g of d.claimedGames||[])add(g,"claimed-record");
 const records=[...map.values()];
 await chrome.storage.local.set({libraryRecords:records,libraryLastSyncedAt:new Date().toISOString()});
 await renderLibrary();
 const confirmed=(claimAttempts||[]).filter(x=>x.status==="OWNED_CONFIRMED").length;
 $("#librarySyncStatus").textContent=`Local sync complete · ${records.length} unique game records · ${confirmed} store-confirmed claim checks. No external account was accessed.`;
}
function csvCell(value){const s=String(value??"");return /[",\r\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
function parseLibraryCsv(text){
 const rows=[];let row=[],cell="",quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(c==='"')quoted=false;else cell+=c;}else if(c==='"')quoted=true;else if(c===","){row.push(cell);cell="";}else if(c==="\n"){row.push(cell.replace(/\r$/,""));if(row.some(x=>x.trim()))rows.push(row);row=[];cell="";}else cell+=c;}
 row.push(cell.replace(/\r$/,""));if(row.some(x=>x.trim()))rows.push(row);if(!rows.length)return [];
 const headers=rows.shift().map(x=>x.trim().toLowerCase());
 return rows.map(cols=>Object.fromEntries(headers.map((h,i)=>[h,cols[i]??""]))).filter(r=>r.title||r.name||r.appid||r.url);
}
$("#syncLibrary")?.addEventListener("click",syncLocalLibrary);
$("#exportLibraryCsv")?.addEventListener("click",async()=>{const d=await chrome.storage.local.get(["games","claimedGames","libraryRecords"]),map=new Map();for(const g of [...(d.games||[]),...(d.libraryRecords||[]),...(d.claimedGames||[])])if(g?.id)map.set(g.id,{...(map.get(g.id)||{}),...g});const header=["id","title","store","url","ownership","ownershipSource","addedAt"];const lines=[header.join(","),...[...map.values()].map(g=>[g.id,g.title,g.store,g.url,g.ownershipStatus||((d.claimedGames||[]).some(x=>x.id===g.id)?"user-marked":"unknown"),g.ownershipSource||"",g.claimedAt||g.addedAt||""].map(csvCell).join(","))];const blob=new Blob(["\uFEFF"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="multigame-library.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
$("#importLibraryCsv")?.addEventListener("click",()=>$("#libraryCsvFile").click());
$("#libraryCsvFile")?.addEventListener("change",async e=>{const file=e.target.files?.[0];if(!file)return;try{const rows=parseLibraryCsv(await file.text());if(!rows.length)throw new Error("No game rows found. Expected columns include title/name, store and optionally url/appid/ownership.");const d=await chrome.storage.local.get(["libraryRecords","claimedGames"]),map=new Map();for(const g of [...(d.libraryRecords||[]),...(d.claimedGames||[])])if(g?.id)map.set(String(g.id),g);let added=0,updated=0;for(const r of rows){const title=String(r.title||r.name||"").trim(),store=String(r.store||"Imported list").trim(),url=String(r.url||r.link||"").trim(),appid=String(r.appid||r.app_id||"").trim();const id=String(r.id|| (appid?`${store.toLowerCase()}-${appid}`:url||`${store.toLowerCase()}-${normalizeLibraryTitle(title)}`));if(!title&&!appid)continue;const prev=map.get(id);const owned=/^(owned|installed|yes|true|1|user.?marked|claimed)$/i.test(String(r.ownership||r.status||""));map.set(id,{...(prev||{}),id,title:title||prev?.title||`App ${appid}`,store,url:url||prev?.url||"",appid:appid||prev?.appid||"",ownershipSource:owned?"csv-import":(prev?.ownershipSource||""),ownershipStatus:owned?"IMPORTED_USER_DATA":(prev?.ownershipStatus||"UNKNOWN"),importedAt:new Date().toISOString()});if(prev)updated++;else added++;}await chrome.storage.local.set({libraryRecords:[...map.values()]});await renderLibrary();$("#librarySyncStatus").textContent=`CSV import complete · ${added} new · ${updated} updated. Imported ownership is not store-verified.`;}catch(err){$("#librarySyncStatus").textContent=`CSV import failed: ${err.message}`;}e.target.value="";});


// V21: local multi-profile workspaces and encrypted portable backups.
const PROFILE_META_KEY = "mgcProfilesV21";
const ACTIVE_PROFILE_KEY = "mgcActiveProfileV21";
const PROFILE_EXCLUDE = new Set([PROFILE_META_KEY, ACTIVE_PROFILE_KEY]);
async function allLocalData(){
 const all=await chrome.storage.local.get(null);
 return Object.fromEntries(Object.entries(all).filter(([k])=>!PROFILE_EXCLUDE.has(k)));
}
async function renderSyncManager(){
 const d=await chrome.storage.local.get([PROFILE_META_KEY,ACTIVE_PROFILE_KEY]);
 const profiles=d[PROFILE_META_KEY]||[], active=d[ACTIVE_PROFILE_KEY]||"default";
 $("#profileList").innerHTML=profiles.length?profiles.map(p=>`<article class="claimed-item"><b>${escapeHtml(p.name)}</b><div>${p.id===active?"Currently active":"Saved local profile"} · Updated ${escapeHtml(p.updatedAt?formatDate(p.updatedAt):"unknown")}</div><div class="actions"><button data-profile-load="${escapeAttr(p.id)}" ${p.id===active?"disabled":""}>Switch to profile</button><button data-profile-save="${escapeAttr(p.id)}">Save current data here</button><button data-profile-delete="${escapeAttr(p.id)}">Delete</button></div></article>`).join(""):`<div class="empty">No saved profiles yet. The default workspace is active.</div>`;
 $("#snapshotList").innerHTML=profiles.filter(p=>p.snapshot).map(p=>`<div class="detail-line">${escapeHtml(p.name)} · snapshot ${escapeHtml(p.updatedAt?formatDate(p.updatedAt):"")}</div>`).join("")||"<div class='empty'>No profile snapshots saved.</div>";
 $("#syncStatus").textContent=`Local-only mode · ${profiles.length} saved profile(s) · active: ${profiles.find(p=>p.id===active)?.name||"Default"}. No cloud sync service is configured.`;
}
async function saveProfileSnapshot(id){
 const d=await chrome.storage.local.get(PROFILE_META_KEY),profiles=d[PROFILE_META_KEY]||[];
 const p=profiles.find(x=>x.id===id);if(!p)throw new Error("Profile not found");
 p.snapshot=await allLocalData();p.updatedAt=new Date().toISOString();
 await chrome.storage.local.set({[PROFILE_META_KEY]:profiles});
}
async function switchProfile(id){
 const d=await chrome.storage.local.get([PROFILE_META_KEY,ACTIVE_PROFILE_KEY]);
 const profiles=d[PROFILE_META_KEY]||[], target=profiles.find(p=>p.id===id);if(!target)throw new Error("Profile not found");
 if(!confirm(`Switch to ${target.name}? Current workspace data will be saved in its active profile first.`))return;
 const active=d[ACTIVE_PROFILE_KEY]||"default";
 if(active!=="default" && profiles.some(p=>p.id===active)) await saveProfileSnapshot(active);
 const current=await allLocalData();
 // Keep a recoverable snapshot of the outgoing default workspace as well.
 if(active==="default"){
   let def=profiles.find(p=>p.id==="default");if(!def){def={id:"default",name:"Default",createdAt:new Date().toISOString()};profiles.push(def);}def.snapshot=current;def.updatedAt=new Date().toISOString();
 }
 await chrome.storage.local.set({[PROFILE_META_KEY]:profiles});
 const latest=(await chrome.storage.local.get(PROFILE_META_KEY))[PROFILE_META_KEY]||profiles;
 const t=latest.find(p=>p.id===id);if(!t?.snapshot)throw new Error("This profile has no saved snapshot yet.");
 const keys=Object.keys(current);if(keys.length)await chrome.storage.local.remove(keys);
 await chrome.storage.local.set({...t.snapshot,[PROFILE_META_KEY]:latest,[ACTIVE_PROFILE_KEY]:id});
 await renderSyncManager();showInlineMessage(`Switched to ${target.name}. Reopen the popup if some views do not refresh automatically.`);
}
$("#createProfile")?.addEventListener("click",async()=>{const name=$("#profileName").value.trim();if(!name)return;const d=await chrome.storage.local.get([PROFILE_META_KEY,ACTIVE_PROFILE_KEY]),profiles=d[PROFILE_META_KEY]||[];if(profiles.some(p=>p.name.toLowerCase()===name.toLowerCase())){showInlineMessage("A profile with this name already exists.");return;}const profile={id:"profile_"+Date.now(),name,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),snapshot:await allLocalData()};profiles.push(profile);await chrome.storage.local.set({[PROFILE_META_KEY]:profiles});$("#profileName").value="";await renderSyncManager();});
$("#profileList")?.addEventListener("click",async e=>{const load=e.target.closest("[data-profile-load]"),save=e.target.closest("[data-profile-save]"),del=e.target.closest("[data-profile-delete]");try{if(load)await switchProfile(load.dataset.profileLoad);if(save){await saveProfileSnapshot(save.dataset.profileSave);await renderSyncManager();}if(del){if(!confirm("Delete this saved profile snapshot? This does not delete the active workspace."))return;const d=await chrome.storage.local.get(PROFILE_META_KEY),ps=(d[PROFILE_META_KEY]||[]).filter(p=>p.id!==del.dataset.profileDelete);await chrome.storage.local.set({[PROFILE_META_KEY]:ps});await renderSyncManager();}}catch(err){showInlineMessage("Profile operation failed: "+err.message);}});
async function deriveBackupKey(pass,salt){const material=await crypto.subtle.importKey("raw",new TextEncoder().encode(pass),"PBKDF2",false,["deriveKey"]);return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:250000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);}
$("#exportFullBackup")?.addEventListener("click",async()=>{try{const data=await allLocalData(),pass=$("#backupPassphrase").value;let payload={format:"MultiGameClaimerFullBackup",version:21,exportedAt:new Date().toISOString(),encrypted:false,data};if(pass){const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await deriveBackupKey(pass,salt),plain=new TextEncoder().encode(JSON.stringify(data)),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,plain);payload={format:"MultiGameClaimerFullBackup",version:21,exportedAt:new Date().toISOString(),encrypted:true,kdf:"PBKDF2-SHA256",iterations:250000,salt:Array.from(salt),iv:Array.from(iv),ciphertext:Array.from(new Uint8Array(cipher))};}downloadJson("multigame-full-backup-v21.json",payload);$("#syncStatus").textContent=`Backup exported (${payload.encrypted?"encrypted":"unencrypted"}).`; }catch(err){$("#syncStatus").textContent="Export failed: "+err.message;}});
$("#importFullBackup")?.addEventListener("click",()=>$("#fullBackupFile").click());
$("#fullBackupFile")?.addEventListener("change",async e=>{const file=e.target.files?.[0];if(!file)return;try{const obj=JSON.parse(await file.text());if(obj.format!=="MultiGameClaimerFullBackup"||obj.version!==21)throw new Error("Unsupported backup format");let data=obj.data;if(obj.encrypted){const pass=$("#backupPassphrase").value;if(!pass)throw new Error("Enter the backup passphrase first.");const key=await deriveBackupKey(pass,new Uint8Array(obj.salt)),plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:new Uint8Array(obj.iv)},key,new Uint8Array(obj.ciphertext));data=JSON.parse(new TextDecoder().decode(plain));}if(!data||typeof data!=="object"||Array.isArray(data))throw new Error("Invalid backup data");if(!confirm("Restore this backup? Existing extension data with matching keys will be overwritten."))return;const clean={...data};delete clean[PROFILE_META_KEY];delete clean[ACTIVE_PROFILE_KEY];await chrome.storage.local.set(clean);$("#syncStatus").textContent="Backup restored. Reopen the popup to refresh all views.";await renderSyncManager();}catch(err){$("#syncStatus").textContent="Import failed: "+(err.name==="OperationError"?"Wrong passphrase or damaged encrypted backup.":err.message);}e.target.value="";});
if(document.querySelector("#syncView")) renderSyncManager();


// V22: local giveaway calendar, ICS export, expiry reminders and missed-deal history.
let calendarCursor = new Date();
function validEnd(g){const t=g?.endDate?new Date(g.endDate).getTime():NaN;return Number.isFinite(t)?t:null;}
function calDate(d){return d.toLocaleString([], {year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});}
function escapeICS(v){return String(v||"").replace(/\\/g,"\\\\").replace(/\n/g,"\\n").replace(/,/g,"\\,").replace(/;/g,"\\;");}
async function syncMissedDeals(){
 const d=await chrome.storage.local.get(["calendarMissedV22","games","claimedGames"]),missed=d.calendarMissedV22||[],seen=new Set(missed.map(x=>x.id));
 const owned=new Set((d.claimedGames||[]).map(x=>x.id)),now=Date.now();let changed=false;
 for(const g of (d.games||[])){const end=validEnd(g);if(end!==null&&end<now&&!owned.has(g.id)&&!seen.has(g.id)){missed.push({id:g.id,title:g.title,store:g.store,url:g.url,endDate:g.endDate,recordedAt:new Date().toISOString()});seen.add(g.id);changed=true;}}
 if(changed)await chrome.storage.local.set({calendarMissedV22:missed});return missed;
}
function startOfWeek(date){const d=new Date(date);d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return d;}
async function renderCalendar(){
 const d=await chrome.storage.local.get(["games"]),all=(d.games||[]).filter(g=>validEnd(g)!==null).sort((a,b)=>validEnd(a)-validEnd(b));
 const mode=$("#calMode").value, cursor=new Date(calendarCursor),start=mode==="week"?startOfWeek(cursor):new Date(cursor.getFullYear(),cursor.getMonth(),1),end=mode==="week"?new Date(start.getTime()+7*86400000):new Date(cursor.getFullYear(),cursor.getMonth()+1,1);
 const events=all.filter(g=>validEnd(g)>=start.getTime()&&validEnd(g)<end.getTime());
 $("#calPeriod").textContent=mode==="week"?`${calDate(start)} – ${calDate(new Date(end-1))}`:cursor.toLocaleDateString([], {month:"long",year:"numeric"});
 $("#calendarSummary").textContent=`${events.length} dated offer(s) in this ${mode}. ${all.length} dated offers total; ${((d.games||[]).length-all.length)} offer(s) have no known end date.`;
 const now=Date.now();$("#calendarEvents").innerHTML=events.length?events.map(g=>`<article class="claimed-item calendar-event"><b>${escapeHtml(g.title)}</b><div>${escapeHtml(g.store)} · ${escapeHtml(gameType(g)==="free"?"Free to play":"Temporary offer")}</div><div>Ends: ${escapeHtml(calDate(new Date(validEnd(g))))} · ${escapeHtml(countdown(g.endDate))}</div><div class="actions"><button data-cal-visit="${escapeAttr(g.id)}">Visit</button><button data-cal-claim="${escapeAttr(g.id)}">Claim</button></div></article>`).join(""):`<div class="empty">No offers with known end dates in this period.</div>`;
 const missed=await syncMissedDeals();$("#missedDeals").innerHTML=missed.length?missed.slice().reverse().map(g=>`<article class="claimed-item"><b>${escapeHtml(g.title)}</b><div>${escapeHtml(g.store)} · Ended ${escapeHtml(g.endDate?calDate(new Date(g.endDate)):"unknown")}</div></article>`).join(""):`<div class="empty">No missed deals recorded.</div>`;
}
$("#calPrev")?.addEventListener("click",()=>{const mode=$("#calMode").value;calendarCursor.setDate(calendarCursor.getDate()-(mode==="week"?7:30));renderCalendar();});
$("#calNext")?.addEventListener("click",()=>{const mode=$("#calMode").value;calendarCursor.setDate(calendarCursor.getDate()+(mode==="week"?7:30));renderCalendar();});
$("#calMode")?.addEventListener("change",renderCalendar);
$("#calendarEvents")?.addEventListener("click",e=>{const v=e.target.closest("[data-cal-visit]"),c=e.target.closest("[data-cal-claim]");const g=games.find(x=>x.id===(v||c)?.dataset[v?"calVisit":"calClaim"]);if(!g)return;if(v)chrome.runtime.sendMessage({type:"OPEN_GAME_PAGE",url:g.url});if(c)chrome.runtime.sendMessage({type:"CLAIM_GAME",game:g,url:g.url,store:g.store},r=>{$("#calendarSummary").textContent=r?.message||"Claim attempt started.";});});
$("#exportCalendar")?.addEventListener("click",async()=>{const d=await chrome.storage.local.get("games"),rows=(d.games||[]).filter(g=>validEnd(g)!==null),stamp=x=>new Date(x).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/, "Z");const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//MultiGame Claimer//Giveaway Calendar//EN","CALSCALE:GREGORIAN"];for(const g of rows){lines.push("BEGIN:VEVENT","UID:"+escapeICS(g.id)+"@multigame-claimer","DTSTAMP:"+stamp(Date.now()),"DTEND:"+stamp(validEnd(g)),"DTSTART:"+stamp(validEnd(g)-3600000),"SUMMARY:"+escapeICS(g.title+" — "+g.store+" offer ends"),"DESCRIPTION:"+escapeICS("Offer end time supplied by the game source. Verify on the store page."),"URL:"+escapeICS(g.url||""),"END:VEVENT");}lines.push("END:VCALENDAR");const blob=new Blob([lines.join("\r\n")],{type:"text/calendar;charset=utf-8"}),u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download="multigame-giveaway-calendar.ics";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);});
$("#clearMissed")?.addEventListener("click",async()=>{if(!confirm("Clear missed-deal history?"))return;await chrome.storage.local.set({calendarMissedV22:[]});renderCalendar();});


// V24: transparent, local-only price intelligence. No predicted prices or currency conversion.
function dealIntelStats(history){
 const rows=Object.values(history||{}).flat().filter(x=>Number.isFinite(Number(x.currentPrice))&&x.currency);
 const byId={};
 for(const row of rows){(byId[row.id]??=[]).push(row);}
 const analyzed=[];
 for(const [id,arr] of Object.entries(byId)){
   const sorted=arr.slice().sort((a,b)=>String(a.at).localeCompare(String(b.at)));
   const latest=sorted.at(-1); if(!latest)continue;
   const sameCurrency=sorted.filter(x=>x.currency===latest.currency&&Number.isFinite(Number(x.currentPrice)));
   if(!sameCurrency.length)continue;
   const prices=sameCurrency.map(x=>Number(x.currentPrice));
   const low=Math.min(...prices),high=Math.max(...prices),current=Number(latest.currentPrice);
   const original=Number.isFinite(Number(latest.originalPrice))?Number(latest.originalPrice):null;
   const observedCount=sameCurrency.length;
   let signal="Not enough history",detail="Record more price observations to compare this offer.";
   if(observedCount>=2){
     if(current<=low) {signal="At observed low";detail="Current price matches the lowest price recorded on this device.";}
     else if(current<high){signal="Below observed high";detail="Current price is below the highest recorded price, but not the recorded low.";}
     else {signal="At observed high";detail="Current price matches the highest price recorded on this device.";}
   }
   analyzed.push({...latest,id,low,high,current,original,observedCount,signal,detail,firstSeen:sorted[0].at});
 }
 return analyzed.sort((a,b)=>a.current-b.current);
}
async function renderDealIntelligence(){
 const d=await chrome.storage.local.get("priceHistory"),rows=dealIntelStats(d.priceHistory||{});
 const totalObs=Object.values(d.priceHistory||{}).reduce((n,a)=>n+(Array.isArray(a)?a.length:0),0);
 const lows=rows.filter(x=>x.observedCount>=2&&x.current===x.low).length;
 const enough=rows.filter(x=>x.observedCount>=2).length;
 $("#dealIntelSummary").innerHTML=[[
  "Games analyzed",rows.length], ["Price observations",totalObs], ["With comparable history",enough], ["At recorded low",lows]
 ].map(([label,value])=>`<div class="stat-card"><small>${label}</small><b>${value}</b></div>`).join("");
 const q=( $("#dealIntelSearch")?.value||"").trim().toLowerCase();
 const filtered=rows.filter(x=>!q||`${x.title} ${x.store} ${x.currency}`.toLowerCase().includes(q));
 $("#dealIntelList").innerHTML=filtered.length?filtered.slice(0,200).map(x=>`<article class="claimed-item"><b>${escapeHtml(x.title||"Unknown game")}</b><div>${escapeHtml(x.store||"Unknown store")} · ${escapeHtml(x.currency)}</div><div>Current: <strong>${x.current}</strong> · Observed range: ${x.low}–${x.high}</div><div>Original listed price: ${x.original===null?"Unknown":x.original}</div><div><strong>${escapeHtml(x.signal)}</strong> · ${x.observedCount} observation(s)</div><small>${escapeHtml(x.detail)} Latest observation: ${escapeHtml(formatDate(x.at))}</small>${x.url?`<button data-intel-visit="${escapeAttr(x.id)}">Visit offer</button>`:""}</article>`).join(""):'<div class="empty">No price observations available yet. Refresh offers over time to build a local history.</div>';
 const currencies=[...new Set(rows.map(x=>x.currency))];
 $("#dealIntelInsights").innerHTML=currencies.length?currencies.map(currency=>{const group=rows.filter(x=>x.currency===currency);const min=group.filter(x=>x.observedCount>=2&&x.current===x.low).length;return `<article class="claimed-item"><b>${escapeHtml(currency)}</b><div>${group.length} game(s) with recorded prices · ${min} currently at their observed low.</div><small>Only local historical observations; this is not the store's all-time price history.</small></article>`;}).join(""):'<div class="empty">Insights will appear after price history is collected.</div>';
}
$("#dealIntelSearch")?.addEventListener("input",renderDealIntelligence);
$("#dealIntelList")?.addEventListener("click",e=>{const b=e.target.closest("[data-intel-visit]");if(!b)return;const arr=priceHistoryCache[b.dataset.intelVisit];const url=arr?.at(-1)?.url;if(url)chrome.runtime.sendMessage({type:"OPEN_GAME_PAGE",url});});


let lastDataQualityScan=null;
async function scanDataQualityUI(){
 const b=$('#scanDataQuality');if(b)b.disabled=true;
 $('#dataQualityStatus').textContent='Scanning local records…';
 try{
  const r=await chrome.runtime.sendMessage({type:'SCAN_DATA_QUALITY'});if(!r?.ok)throw new Error(r?.message||'Scan failed');lastDataQualityScan=r;
  $('#dataQualitySummary').innerHTML=Object.entries(r.counts).filter(([k])=>k!=='possibleDuplicateGroups').map(([k,v])=>`<div class="stat-card"><small>${escapeHtml(k.replace(/([A-Z])/g,' $1'))}</small><b>${escapeHtml(v)}</b></div>`).join('');
  $('#dataQualityReview').innerHTML=r.possibleDuplicateGroups.length?`<h4>Possible same-store duplicates — manual review only</h4>${r.possibleDuplicateGroups.map(g=>`<article class="claimed-item"><b>${escapeHtml(g.title)}</b><div>${escapeHtml(g.store)} · ${g.ids.length} records</div><small>${g.ids.map(escapeHtml).join(' · ')}</small></article>`).join('')}`:'<div class="empty">No possible same-store title duplicates found.</div>';
  $('#applySafeCleanup').disabled=r.safeChangesAvailable===0;
  $('#dataQualityStatus').textContent=`Scan complete. ${r.safeChangesAvailable} safe duplicate/reference cleanup change(s) available. No data has been changed.`;
 }catch(e){$('#dataQualityStatus').textContent='Scan failed: '+String(e.message||e);}
 finally{if(b)b.disabled=false;}
}
$('#scanDataQuality')?.addEventListener('click',scanDataQualityUI);
$('#applySafeCleanup')?.addEventListener('click',async()=>{
 if(!lastDataQualityScan){$('#dataQualityStatus').textContent='Run a scan first.';return;}
 const b=$('#applySafeCleanup');b.disabled=true;$('#dataQualityStatus').textContent='Saving backup and cleaning exact duplicates…';
 try{const r=await chrome.runtime.sendMessage({type:'APPLY_SAFE_CLEANUP'});$('#dataQualityStatus').textContent=r?.message||'Cleanup finished.';await scanDataQualityUI();await renderDiagnostics();}
 catch(e){$('#dataQualityStatus').textContent='Cleanup failed: '+String(e.message||e);b.disabled=false;}
});

async function renderDiagnostics(){
 const d=await chrome.runtime.sendMessage({type:"GET_DIAGNOSTICS"});if(!d)return;
 $("#diagnosticsSummary").innerHTML=[["Storage estimate",`${d.storageKB} KB`],["Catalog games",d.gameCount],["Claim attempts",d.claimAttemptCount],["Price-history games",d.priceHistoryGames],["IndexedDB catalog",d.indexedDBStats?.games??"Unavailable"],["IndexedDB price snapshots",d.indexedDBStats?.priceSnapshots??"Unavailable"]].map(([k,v])=>`<div class="stat-card"><small>${escapeHtml(k)}</small><b>${escapeHtml(v)}</b></div>`).join("");
 const history=d.sourceHistory||{};
 const rows=(d.sourceRegistry||[]).map(reg=>{
  const live=(d.sources||[]).find(x=>x.name===reg.name)||{};const h=history[reg.name]||{};
  const status=live.disabled||h.lastAttemptStatus==="DISABLED"?"Disabled":live.ok===false||h.lastAttemptStatus==="ERROR"?"Error":live.ok===true?"Online":h.lastSuccessAt?"Cached":"Not checked";
  const count=live.ok===true?Number(live.gameCount)||0:(h.lastSuccessGameCount??(Number(live.gameCount)||0));
  const checked=h.lastAttemptAt||live.checkedAt||null;const success=h.lastSuccessAt||null;
  const date=v=>v?new Date(v).toLocaleString():"Never";
  return `<article class="claimed-item source-health"><b>${escapeHtml(reg.name)} <span class="source-pill ${status.toLowerCase().replace(/\s+/g,'-')}">${status}</span></b><div>${count} games in last successful refresh · ${Number(live.attempts)||0} request attempt(s)${Number.isFinite(Number(live.durationMs))?` · ${Math.round(live.durationMs)} ms`:""}</div><small>Last attempt: ${escapeHtml(date(checked))} · Last success: ${escapeHtml(date(success))}</small><small>${escapeHtml(live.error||h.lastError||reg.coverage||"No error reported")}${h.consecutiveFailures?` · ${h.consecutiveFailures} consecutive failure(s)`:""}</small></article>`;
 }).join("");
 $("#diagnosticsSources").innerHTML=rows||"<div class='empty'>No source checks recorded yet.</div>";
 $("#diagnosticsLog").innerHTML=(d.systemLog||[]).slice(0,30).map(x=>`<article class="claimed-item"><b>${escapeHtml(x.level)} · ${escapeHtml(x.scope)}</b><div>${escapeHtml(x.message)}</div><small>${escapeHtml(x.at||"")}</small></article>`).join("")||"<div class='empty'>No system log entries.</div>";
}
$("#refreshDiagnostics")?.addEventListener("click",renderDiagnostics);$("#cleanupStorage")?.addEventListener("click",async()=>{const r=await chrome.runtime.sendMessage({type:"CLEANUP_STORAGE"});$("#diagnosticsStatus").textContent=r?.message||"Storage maintenance finished.";await renderDiagnostics();});
$("#databaseSearchButton")?.addEventListener("click",async()=>{const q=$("#databaseSearch").value.trim();const rows=await chrome.runtime.sendMessage({type:"SEARCH_DATABASE",query:q,limit:100});$("#databaseSearchResults").innerHTML=Array.isArray(rows)&&rows.length?rows.map(g=>`<article class="claimed-item"><b>${escapeHtml(g.title||"Unknown game")}</b><div>${escapeHtml(g.store||"Unknown store")} · ${escapeHtml(g.stale?"Cached observation":"Catalog record")}</div><small>${escapeHtml(g.url||"")}</small></article>`).join(""):"<div class='empty'>No matching database records.</div>";});
$("#databaseSearch")?.addEventListener("keydown",e=>{if(e.key==="Enter")$("#databaseSearchButton").click();});
$("#databaseMaintenance")?.addEventListener("click",async()=>{const r=await chrome.runtime.sendMessage({type:"DATABASE_MAINTENANCE"});$("#diagnosticsStatus").textContent=r?.message||"Database maintenance finished.";await renderDiagnostics();});

$("#previewQueue")?.addEventListener("click",async()=>{
 const host=$("#queuePreview");
 try {
  const rows=await chrome.runtime.sendMessage({type:"PREVIEW_CLAIMS",games:games.filter(g=>isVisibleForLoggedInStore(g))});
  if(!Array.isArray(rows)) throw Error(rows?.error||"Preview unavailable");
  const eligible=rows.filter(x=>x.eligible).length;
  host.innerHTML="<p>"+eligible+" of "+rows.length+" pass preliminary checks.</p>"+rows.map(x=>"<div>"+escapeHtml(x.title)+" · "+escapeHtml(x.eligible?"Eligible": "Skipped")+" · "+escapeHtml(x.reason)+"</div>").join("");
 } catch(e) { host.textContent=String(e.message||e); }
});
