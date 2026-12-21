// MultiGame Claimer 1.1.2
// ==========================================
// MultiGame Claimer - Game Sources
// Version 1.1.2
// ==========================================

let COUNTRY = "US";
function setSourceRegion(value) { COUNTRY = MGCOfferInsights.region(value); }
const LOCALE = "en-US";

// ==========================================
// MAIN SOURCE MANAGER
// ==========================================

const SOURCE_REGISTRY = [
    { name: "Epic Games", category: "store", coverage: "Current and upcoming free promotions" },
    { name: "Steam", category: "store", coverage: "Free-to-play catalog and 100% off specials feed" },
    { name: "GOG", category: "store", coverage: "Games listed at zero price" },
    { name: "itch.io", category: "store", coverage: "Free games RSS feed" },
    { name: "IndieGala", category: "store", coverage: "Official Freebies catalog; public listings only" },
    { name: "Microsoft Store", category: "store", coverage: "Official PC Top Free games page; best-effort public catalog parsing" },
    { name: "Fanatical", category: "store", coverage: "Official limited free game-key promotions only; prize draws and contests excluded" },
    { name: "Amazon Luna", category: "store", coverage: "Prime-included downloadable PC game claims; public page parsing is best-effort and region-dependent" },
    { name: "Ubisoft Store", category: "store", coverage: "Official Free Games catalog; free-to-play and free-access listings only" },
    { name: "Giveaway feed", category: "aggregator", coverage: "Third-party game giveaway listings" }
];

async function getGamesFromSources(enabledStores = {}) {

    const adapters = [
        ["Epic Games", getEpicGames],
        ["Steam", getSteamFreeGames],
        ["GOG", getGogFreeGames],
        ["itch.io", getItchFreeGames],
        ["IndieGala", getIndieGalaFreebies],
        ["Microsoft Store", getMicrosoftStoreFreeGames],
        ["Fanatical", getFanaticalFreebies],
        ["Amazon Luna", getAmazonLunaClaims],
        ["Ubisoft Store", getUbisoftFreeGames],
        ["Giveaway feed", getGiveaways]
    ];

    const activeAdapters = adapters.filter(([name]) => enabledStores[name] !== false);
    const disabled = adapters.filter(([name]) => enabledStores[name] === false).map(([name]) => ({ name, games: [], ok: null, error: null, disabled: true }));
    const settled = await Promise.all(
        activeAdapters.map(async ([name, fn]) => {

            try {

                const startedAt = Date.now();
                let result, lastError, attempts = 0;
                // Bounded retry with exponential backoff. One failing store never blocks others.
                for (let attempt = 0; attempt < 3; attempt++) {
                    attempts++;
                    try { result = await fn(); lastError = null; break; }
                    catch (error) { lastError = error; const retryable = !(name === "itch.io" && error?.status === 429) && (error?.status ? [408, 429].includes(error.status) || error.status >= 500 : error instanceof TypeError || error?.name === "AbortError"); if (!retryable) break; if (attempt < 2) await new Promise(resolve => setTimeout(resolve, Math.round(700 * (2 ** attempt) * (0.8 + Math.random() * 0.4)))); }
                }
                if (lastError) throw lastError;
                const cleaned = (Array.isArray(result) ? result : []).filter(game => {
                    if (!game || typeof game !== "object" || !String(game.title || "").trim() || !game.id || !game.url) return false;
                    try { const u = new URL(game.url); return u.protocol === "https:"; } catch { return false; }
                }).map(game => ({ ...game, title: String(game.title).trim().slice(0, 240), sourceName: name, sourceFetchedAt: new Date().toISOString() }));
                return { name, games: cleaned, ok: true, error: null, durationMs: Date.now() - startedAt, attempts };

            } catch (error) {

                if (!(name === "itch.io" && error?.status === 429)) console.error(name + " error:", error);

                return {
                    name,
                    games: [],
                    ok: false,
                    error: String(error?.message || error),
                    durationMs: null,
                    attempts: 3
                };
            }
        })
    );

    const allStates = [...settled, ...disabled];
    const allGames = settled.flatMap(source => source.games);

    const seen = new Set();

    const games = allGames.filter(game => {

        if (!game || !game.title || !game.id) {
            return false;
        }

        const normalized = normalizeTitle(game.title);
        // Never collapse records whose title cannot be normalized. Use their
        // stable source ID instead, so non-Latin titles remain independently visible.
        const identity = normalized || `id:${String(game.id)}`;
        const key = String(game.store || "Unknown") + "|" + identity;

        if (seen.has(key)) return false;
        seen.add(key);

        return true;
    });

    return {
        games,

        sources: allStates.map(source => ({
            name: source.name,
            ok: source.ok,
            error: source.error,
            disabled: !!source.disabled,
            gameCount: source.games.length,
            durationMs: source.durationMs ?? null,
            attempts: source.attempts ?? 1,
            checkedAt: new Date().toISOString(),
            coverage: SOURCE_REGISTRY.find(x => x.name === source.name)?.coverage || ""
        })),
        crossStoreGroups: buildCrossStoreGroups(games),
        possibleCrossStoreMatches: buildPossibleCrossStoreMatches(games),
        sourceRegistry: SOURCE_REGISTRY,
        updatedAt: new Date().toISOString()
    };
}


// Conservative cross-store matching: only exact normalized titles are grouped.
// Similar-but-not-identical titles are deliberately kept separate to avoid false merges.
function buildCrossStoreGroups(games) {
    const groups = new Map();
    for (const game of games) {
        const key = normalizeTitle(game.title);
        if (!key) continue;
        if (!key) continue;
        if (!groups.has(key)) groups.set(key, []);
        const list = groups.get(key);
        // Keep multiple distinct offers from the same store; dedupe only an
        // identical store+URL listing, never by title alone.
        const duplicate = list.some(x => x.store === game.store && x.url === game.url);
        if (!duplicate) list.push({
            id: game.id, title: game.title, store: game.store, url: game.url,
            type: game.type, currency: game.currency || "", currentPrice: game.currentPrice ?? null,
            originalPrice: Number.isFinite(Number(game.originalPrice)) ? Number(game.originalPrice) : null,
            currency: game.currency || "", status: game.status || ""
        });
    }
    return [...groups.entries()]
        .filter(([, entries]) => new Set(entries.map(x => x.store)).size > 1)
        .map(([normalizedTitle, entries]) => ({
            normalizedTitle, title: entries[0].title, stores: entries,
            storeCount: new Set(entries.map(x => x.store)).size
        }));
}

// Possible matches are suggestions only: records are never merged or re-keyed.
// A conservative score combines token overlap and edit similarity, while guarding
// sequel numbers and edition labels against accidental matches.
function titleSimilarity(a, b) {
    const left = normalizeTitle(a), right = normalizeTitle(b);
    if (!left || !right || left === right) return left === right ? 1 : 0;
    const tokensA = left.split(' '), tokensB = right.split(' ');
    const setA = new Set(tokensA), setB = new Set(tokensB);
    const intersection = [...setA].filter(x => setB.has(x)).length;
    const union = new Set([...setA, ...setB]).size;
    const jaccard = union ? intersection / union : 0;
    const numbersA = tokensA.filter(x => /^\d+$/.test(x)).sort().join('|');
    const numbersB = tokensB.filter(x => /^\d+$/.test(x)).sort().join('|');
    if (numbersA !== numbersB) return 0;
    const editions = new Set(['deluxe','ultimate','definitive','remastered','remake','goty','game','year','edition','complete','standard','collector','collectors','enhanced']);
    const editionA = tokensA.filter(x => editions.has(x)).sort().join('|');
    const editionB = tokensB.filter(x => editions.has(x)).sort().join('|');
    if (editionA !== editionB) return 0;
    const rows = Array.from({length: left.length + 1}, (_, i) => i);
    let previous = rows;
    for (let i = 1; i <= right.length; i++) {
        const current = [i];
        for (let j = 1; j <= left.length; j++) {
            current[j] = Math.min(current[j-1] + 1, previous[j] + 1, previous[j-1] + (right[i-1] === left[j-1] ? 0 : 1));
        }
        previous = current;
    }
    const edit = 1 - previous[left.length] / Math.max(left.length, right.length);
    // Require strong token overlap as well as a close spelling.
    return { score: Math.min(1, edit * 0.55 + jaccard * 0.45), jaccard, edit };
}

function buildPossibleCrossStoreMatches(games) {
    const rows = (games || []).filter(g => g && g.title && g.store && normalizeTitle(g.title));
    // Keep pairwise work bounded for unusually large catalogs.
    const pool = rows.length > 1200 ? rows.slice(0, 1200) : rows;
    const pairs = [];
    for (let i = 0; i < pool.length; i++) {
        for (let j = i + 1; j < pool.length; j++) {
            const a = pool[i], b = pool[j];
            if (a.store === b.store || a.id === b.id || normalizeTitle(a.title) === normalizeTitle(b.title)) continue;
            const similarity = titleSimilarity(a.title, b.title);
            if (!similarity || typeof similarity === 'number') continue;
            if (similarity.score < 0.82 || similarity.jaccard < 0.72 || similarity.edit < 0.78) continue;
            const key = [String(a.id), String(b.id)].sort().join('|');
            pairs.push({ key, score: Math.round(similarity.score * 100), title: a.title, entries: [a,b].map(g => ({
                id:g.id, title:g.title, store:g.store, url:g.url, type:g.type || '', status:g.status || ''
            })) });
        }
    }
    const seen = new Set();
    return pairs.sort((a,b)=>b.score-a.score).filter(p=>{if(seen.has(p.key))return false;seen.add(p.key);return true;})
        .slice(0,100).map(({key,...p})=>p);
}

// ==========================================
// FETCH HELPERS
// ==========================================

async function fetchData(url, type = "json") {

    const controller = new AbortController();

    const timeout = setTimeout(
        () => controller.abort(),
        20000
    );

    try {

        const response = await fetch(url, {
            cache: "no-store",
            credentials: "omit",
            signal: controller.signal
        });

        if (!response.ok) {
            const error = new Error("HTTP " + response.status);
            error.status = response.status;
            const header = response.headers.get("Retry-After");
            if (header) {
                const seconds = Number(header);
                const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
                if (Number.isFinite(ms)) error.retryAfterMs = Math.max(0, ms);
            }
            throw error;
        }

        if (type === "text") {
            return await response.text();
        }

        return await response.json();

    } finally {

        clearTimeout(timeout);

    }
}


// ==========================================
// EPIC GAMES
// ==========================================

async function getEpicGames() {

    const url =
        "https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions" +
        "?locale=" + LOCALE +
        "&country=" + COUNTRY +
        "&allowCountries=" + COUNTRY;

    const json = await fetchData(url);

    const elements =
        json?.data?.Catalog?.searchStore?.elements || [];

    const output = [];

    for (const game of elements) {

        if (
            game.offerType &&
            game.offerType !== "BASE_GAME"
        ) {
            continue;
        }

        const promo = game.promotions || {};

        const current = firstZeroDiscount(
            promo.promotionalOffers
        );

        const upcoming = firstZeroDiscount(
            promo.upcomingPromotionalOffers
        );

        if (!current && !upcoming) {
            continue;
        }

        const mapping =
            game.catalogNs?.mappings?.[0]?.pageSlug ||
            game.offerMappings?.[0]?.pageSlug ||
            game.productSlug;

        if (!mapping) {
            continue;
        }

        const price = game.price?.totalPrice || {};

        const original =
            Number(price.originalPrice || 0) / 100;

        const currency =
            price.currencyCode || "USD";

        const offer = current || upcoming;

        const image =
            game.keyImages?.find(item =>
                item.type === "DieselGameBox" ||
                item.type === "OfferImageWide"
            )?.url || "";

        output.push({

            id: "epic-" + (game.id || mapping),

            title: game.title,

            normalizedTitle: normalizeTitle(game.title),

            store: "Epic Games",

            type: current
                ? (original > 0 ? "giveaway" : "free")
                : "upcoming",

            originalPrice: original,

            currentPrice: 0,

            originalPriceText: formatMoney(
                original,
                currency
            ),

            currency,

            url:
                "https://store.epicgames.com/" +
                LOCALE +
                "/p/" +
                mapping,

            image,

            startDate: offer.startDate || "",

            endDate: offer.endDate || "",

            status: current
                ? "Available now"
                : "Upcoming"

        });
    }

    return output;
}


function firstZeroDiscount(groups) {

    for (const group of Array.isArray(groups) ? groups : []) {

        for (const offer of group?.promotionalOffers || []) {

            if (
                offer?.discountSetting?.discountPercentage != null &&
                offer.discountSetting.discountPercentage !== "" &&
                Number(offer.discountSetting.discountPercentage) === 0
            ) {
                return offer;
            }
        }
    }

    return null;
}


// ==========================================
// STEAM
// ==========================================

async function getSteamFreeGames() {

    const url =
        "https://store.steampowered.com/search/results/" +
        "?query=&start=0&count=100&infinite=1" +
        "&maxprice=free&json=1&cc=" + COUNTRY.toLowerCase() + "&l=english";

    const json = await fetchData(url);

    const html = String(json.results_html || "");

    const output = [];

    const regex =
        /<a\b(?=[^>]*\bdata-ds-appid="(\d+)")(?=[^>]*\bclass="[^"]*search_result_row)[^>]*>([\s\S]*?)<\/a>/gi;

    let match;

    while ((match = regex.exec(html)) !== null) {

        const appId = match[1];

        const row = match[2];

        const titleMatch =
            row.match(
                /<span class="title">([\s\S]*?)<\/span>/i
            );

        const title = decodeHtml(
            titleMatch ? titleMatch[1] : ""
        ).trim();

        if (!title) {
            continue;
        }

        // Steam search results expose a qualitative user-review summary.
        // Convert the summary to an approximate 0-10 score for the filter.
        const reviewHtml = (row.match(/<span[^>]*class="[^"]*search_review_summary[^"]*"[^>]*data-tooltip-html="([^"]+)"/i) || [])[1] || "";
        const reviewText = decodeHtml(reviewHtml).replace(/<br\s*\/?\s*>/gi, " ").replace(/<[^>]+>/g, " ").trim().toLowerCase();
        const ratingBands = [
            [/overwhelmingly positive/, 9.5], [/very positive/, 8.5], [/mostly positive/, 7.5],
            [/positive/, 7], [/mixed/, 5], [/mostly negative/, 4], [/very negative/, 2.5],
            [/overwhelmingly negative/, 1.5], [/negative/, 3]
        ];
        const ratingMatch = ratingBands.find(([pattern]) => pattern.test(reviewText));
        const userRating = ratingMatch ? ratingMatch[1] : null;

        const image =
            (
                row.match(
                    /<img[^>]+src="([^"]+)"/i
                ) || []
            )[1] || "";

        const originalText = stripTags(
            (
                row.match(
                    /<div[^>]*class="[^"]*discount_original_price[^"]*"[^>]*>([\s\S]*?)<\/div>/i
                ) || []
            )[1] || ""
        );

        const finalText = stripTags(
            (
                row.match(
                    /<div[^>]*class="[^"]*discount_final_price[^"]*"[^>]*>([\s\S]*?)<\/div>/i
                ) || []
            )[1] || ""
        );

        const original = parsePriceText(originalText);

        const paidGiveaway =
            original > 0 &&
            /^(free|0(?:[.,]00)?(?:\s|$))/i.test(finalText);

        output.push({

            id: "steam-" + appId,

            title,

            normalizedTitle: normalizeTitle(title),

            store: "Steam",

            type: paidGiveaway
                ? "giveaway"
                : "free",

            originalPrice: original,

            currentPrice: 0,

            originalPriceText:
                originalText || "Free",

            currency:
                currencyFromText(originalText) || "USD",

            url:
                "https://store.steampowered.com/app/" +
                appId + "/",

            image,

            rating: userRating,
            ratingSource: userRating === null ? "unavailable" : "Steam user reviews (approximate)",

            status: paidGiveaway
                ? "100% off"
                : "Free to Play"

        });
    }

    // Steam's free-price search can miss paid games temporarily reduced to $0.
    // The featured specials feed exposes those offers separately. Keep this
    // as a best-effort secondary feed so its failure does not hide free games.
    try {
        const specials = await fetchData(
            "https://store.steampowered.com/api/featuredcategories/?cc=" + COUNTRY + "&l=" + LOCALE
        );
        const items = specials?.specials?.items || [];
        for (const item of items) {
            const appId = String(item.id || item.appid || "");
            const originalCents = Number(item.original_price);
            const finalCents = Number(item.final_price);
            const discount = Number(item.discount_percent);
            if (!appId || !item.name || discount !== 100 || finalCents !== 0 || !(originalCents > 0)) continue;
            if (output.some(game => game.id === "steam-" + appId)) continue;
            const currency = item.currency || "USD";
            const original = originalCents / 100;
            output.push({
                id: "steam-" + appId,
                title: item.name,
                normalizedTitle: normalizeTitle(item.name),
                store: "Steam",
                type: "giveaway",
                originalPrice: original,
                currentPrice: 0,
                originalPriceText: formatMoney(original, currency),
                currency,
                discountPercent: 100,
                url: "https://store.steampowered.com/app/" + appId + "/",
                image: item.header_image || item.small_capsule || "",
                endDate: item.discount_expiration ? new Date(Number(item.discount_expiration) * 1000).toISOString() : "",
                status: "100% off — Steam specials feed"
            });
        }
    } catch (error) {
        console.warn("Steam specials feed unavailable; keeping primary free-game results:", error);
    }

    return output;
}


// ==========================================
// GOG
// ==========================================

async function getGogFreeGames() {

    const url =
        "https://embed.gog.com/games/ajax/filtered" +
        "?mediaType=game&price=free&page=1&limit=48";

    const json = await fetchData(url);

    return (json.products || [])

        .filter(product => {

            const raw =
                product.price?.finalAmount ??
                product.price?.amount;

            if (raw === undefined || raw === null) {
                return false;
            }

            return Number(raw) === 0;
        })

        .map(product => {

            const title =
                product.title || product.name || "";

            return {

                id: "gog-" + product.id,

                title,

                normalizedTitle: normalizeTitle(title),

                store: "GOG",

                type: "free",

                originalPrice: 0,

                currentPrice: 0,

                originalPriceText: "Free",

                currency: "USD",

                url: product.url
                    ? new URL(
                        product.url,
                        "https://www.gog.com"
                    ).href
                    : "https://www.gog.com/en/game/" +
                      (product.slug || ""),

                image: product.image || "",

                status: "Free to Play"

            };

        })

        .filter(game =>
            game.title &&
            game.url
        );
}


// ==========================================
// ITCH.IO
// ==========================================

const ITCH_CACHE_KEY = "mgc_itch_feed_v1";
const ITCH_CACHE_MS = 45 * 60 * 1000;
let itchMemory = null;
let itchInFlight = null;
async function readItchCache() {
    if (itchMemory) return itchMemory;
    try {
        if (globalThis.chrome?.storage?.local) {
            const data = await chrome.storage.local.get(ITCH_CACHE_KEY);
            return data[ITCH_CACHE_KEY] || {};
        }
    } catch {}
    return {};
}
async function writeItchCache(value) {
    itchMemory = value;
    try {
        if (globalThis.chrome?.storage?.local) await chrome.storage.local.set({ [ITCH_CACHE_KEY]: value });
    } catch {}
}
function getItchFreeGames() {
    if (!itchInFlight) itchInFlight = loadItchFreeGames().finally(() => { itchInFlight = null; });
    return itchInFlight;
}
async function loadItchFreeGames() {
    const cache = await readItchCache();
    const now = Date.now();
    if (Array.isArray(cache.games) && (now < (cache.nextAllowedAt || 0) || now - (cache.fetchedAt || 0) < ITCH_CACHE_MS)) return cache.games;
    if (now < (cache.nextAllowedAt || 0)) {
        const error = new Error("HTTP 429 (itch.io cooldown)");
        error.status = 429;
        throw error;
    }
    try {
        const games = await fetchItchFreeGames();
        await writeItchCache({ games, fetchedAt: Date.now(), nextAllowedAt: 0 });
        return games;
    } catch (error) {
        if (error?.status === 429) {
            const wait = Math.max(60 * 60 * 1000, error.retryAfterMs || 0);
            await writeItchCache({ ...cache, nextAllowedAt: Date.now() + wait });
            if (Array.isArray(cache.games)) return cache.games;
        }
        throw error;
    }
}

async function fetchItchFreeGames() {

    const xml = await fetchData(
        "https://itch.io/games/price-free.xml",
        "text"
    );

    const items =
        xml.match(/<item>[\s\S]*?<\/item>/gi) || [];

    return items.map((item, index) => {

        const title = xmlTag(item, "title");

        const link = xmlTag(item, "link");

        const image =
            xmlTag(item, "image") ||
            xmlTag(item, "thumbnail");

        return {

            id: "itch-" + index + "-" + link,

            title,

            normalizedTitle: normalizeTitle(title),

            store: "itch.io",

            type: "free",

            originalPrice: 0,

            currentPrice: 0,

            originalPriceText: "Free",

            currency: "USD",

            url: link,

            image,

            status: "Free to Play"

        };

    }).filter(game =>
        game.title &&
        /^https:\/\//i.test(game.url)
    );
}



// ==========================================
// INDIEGALA FREEBIES
// ==========================================
// IndieGala's public Freebies page is used as a discovery feed. It is not a
// documented API, so parsing is deliberately conservative and may return
// fewer entries when the site's markup changes. No login or claim is automated.
async function getIndieGalaFreebies() {
    const html = await fetchData("https://freebies.indiegala.com/", "text");
    const output = [];
    const seen = new Set();
    const linkRe = /<a\b([^>]*href=["']([^"']+)["'][^>]*)>([\s\S]*?)<\/a>/gi;
    let match;
    while ((match = linkRe.exec(html)) !== null) {
        const attrs = match[1] || "", hrefRaw = match[2] || "", inner = match[3] || "";
        let url; try { url = new URL(decodeHtml(hrefRaw), "https://freebies.indiegala.com/"); } catch { continue; }
        if (url.hostname !== "freebies.indiegala.com" || url.pathname === "/") continue;
        url.hash = "";
        const key = url.href.replace(/\/$/, ""); if (seen.has(key)) continue;
        const nearby = html.slice(Math.max(0, match.index - 900), Math.min(html.length, linkRe.lastIndex + 900));
        const imgAlt = (inner.match(/<img\b[^>]*alt=["']([^"']+)["']/i) || [])[1] || (nearby.match(/<img\b[^>]*alt=["']([^"']+)["']/i) || [])[1] || "";
        const titleAttr = (attrs.match(/(?:title|aria-label)=["']([^"']+)["']/i) || [])[1] || "";
        const textTitle = stripTags(inner);
        let title = decodeHtml(titleAttr || imgAlt || textTitle).trim();
        title = title.replace(/\b(get|download|free)\b$/i, "").trim();
        if (!title || title.length > 160 || /^(get|view|more|freebies|showcase)$/i.test(title)) {
            const slug = url.pathname.split("/").filter(Boolean).pop() || "";
            title = decodeURIComponent(slug).replace(/[-_]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
        }
        if (!title || title.length > 160) continue;
        seen.add(key);
        output.push({
            id: "indiegala-" + (url.pathname.split("/").filter(Boolean).pop() || normalizeTitle(title)),
            title, normalizedTitle: normalizeTitle(title), store: "IndieGala", type: "free",
            originalPrice: 0, currentPrice: 0, originalPriceText: "Freebie", currency: "USD",
            url: url.href, image: "", status: "Listed in IndieGala Freebies; sign-in may be required to add to library"
        });
    }
    return output;
}

// ==========================================
// MICROSOFT STORE — PC TOP FREE GAMES
// ==========================================
// Uses Microsoft's public storefront page, not an undocumented purchase or
// entitlement API. Only product links discovered on the Top Free games page
// are included; acquisition always remains a manual Store action.
async function getMicrosoftStoreFreeGames() {
    const html = await fetchData("https://www.microsoft.com/en-us/store/top-free/games/pc", "text");
    const output = [];
    const seen = new Set();
    const linkRe = /<a\b([^>]*href=["']([^"']+)["'][^>]*)>([\s\S]*?)<\/a>/gi;
    let match;
    while ((match = linkRe.exec(html)) !== null) {
        const attrs = match[1] || "", hrefRaw = match[2] || "", inner = match[3] || "";
        let url; try { url = new URL(decodeHtml(hrefRaw), "https://www.microsoft.com"); } catch { continue; }
        if (!/(^|\.)microsoft\.com$|(^|\.)apps\.microsoft\.com$/i.test(url.hostname)) continue;
        if (!/\/(?:p|detail)\//i.test(url.pathname)) continue;
        url.hash = "";
        const idMatch = url.pathname.match(/\b([0-9A-Z]{12})\/?$/i);
        const id = idMatch ? idMatch[1].toUpperCase() : url.pathname.split("/").filter(Boolean).pop();
        if (!id || seen.has(id)) continue;
        const titleAttr = (attrs.match(/(?:aria-label|title)=["']([^"']+)["']/i) || [])[1] || "";
        const imgAlt = (inner.match(/<img\b[^>]*alt=["']([^"']+)["']/i) || [])[1] || "";
        const title = decodeHtml(titleAttr || imgAlt || stripTags(inner)).trim();
        if (!title || title.length > 160 || /^(see details|learn more|view)$/i.test(title)) continue;
        seen.add(id);
        output.push({
            id: "microsoft-store-" + id, title, normalizedTitle: normalizeTitle(title),
            store: "Microsoft Store", type: "free", originalPrice: 0, currentPrice: 0,
            originalPriceText: "Free", currency: "USD", url: url.href, image: "",
            status: "Discovered on Microsoft Store PC Top Free games page; verify regional availability"
        });
    }
    return output;
}


// ==========================================
// FANATICAL — LIMITED FREE GAME KEYS
// ==========================================
// Reads Fanatical's own promotion summary and follows only official game pages.
// Prize draws, competitions, sweepstakes, and expired offers are excluded.
async function getFanaticalFreebies() {
    const index = await fetchData("https://support.fanatical.com/hc/en-us/articles/360018002197-Promotions-Summary-Terms-and-Conditions", "text");
    const links = new Set();
    const re = /https?:\\?\/\\?\/(?:www\.)?fanatical\.com\\?\/en\\?\/game\\?\/([a-z0-9-]+)/gi;
    let m;
    while ((m = re.exec(index)) !== null) links.add("https://www.fanatical.com/en/game/" + m[1]);
    // Also accept ordinary HTML href attributes.
    const hrefRe = /href=["'](https?:\/\/www\.fanatical\.com\/en\/game\/[a-z0-9-]+)["']/gi;
    while ((m = hrefRe.exec(index)) !== null) links.add(m[1]);
    const output = [];
    for (const url of [...links].slice(0, 12)) {
        try {
            const html = await fetchData(url, "text");
            const text = stripTags(html).replace(/\s+/g, " ");
            const lower = text.toLowerCase();
            const hasFreeKey = /free game giveaway|claim.{0,35}(copy|key).{0,20}free|free steam key|free key giveaway/.test(lower);
            const expired = /sorry, you.ve missed out|giveaway has ended|promotion has ended|keys are all gone|no longer available/.test(lower);
            const contest = /sweepstakes|prize draw|random drawing|win (?:a|one|\d)|competition entry|enter to win/.test(lower);
            if (!hasFreeKey || expired || contest) continue;
            const title = decodeHtml((html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)/i) || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "").replace(/\s*[|–-].*$/, "").trim();
            if (!title || title.length > 180) continue;
            const image = decodeHtml((html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i) || [])[1] || "");
            output.push({id:"fanatical-"+url.split("/").pop(),title,normalizedTitle:normalizeTitle(title),store:"Fanatical",type:"giveaway",originalPrice:0,currentPrice:0,originalPriceText:"Free key · limited availability",currency:"USD",url,image,status:"Official limited free-key promotion. Account, newsletter, Steam-linking, stock and regional conditions may apply; complete checkout manually."});
        } catch (e) { console.warn("Fanatical product page skipped:", url, e); }
    }
    return output;
}

// ==========================================
// AMAZON LUNA — PRIME-INCLUDED PC GAME CLAIMS
// ==========================================
// Prime Gaming's downloadable PC-game benefit now lives under Amazon Luna.
// Luna is a JavaScript app; if its public HTML contains no offer data, return
// an empty list rather than inventing titles or treating the portal as a game.
async function getAmazonLunaClaims() {
    const html = await fetchData("https://luna.amazon.com/claims", "text");
    const output = [];
    const seen = new Set();
    const linkRe = /<a\b([^>]*href=["']([^"']+)["'][^>]*)>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = linkRe.exec(html)) !== null) {
        const attrs=m[1]||"", href=m[2]||"", inner=m[3]||"";
        let url; try { url = new URL(decodeHtml(href), "https://luna.amazon.com/claims"); } catch { continue; }
        if (!/(^|\.)amazon\.(com|co\.uk|de|fr|it|es|ca|com\.au|co\.jp|com\.br|com\.mx|in|com\.tr|ae|sa)$/i.test(url.hostname)) continue;
        if (/\/claims\/?$/i.test(url.pathname) || /\/signin|\/login/i.test(url.pathname)) continue;
        const titleAttr=(attrs.match(/(?:aria-label|title)=['"]([^'"]+)['"]/i)||[])[1]||"";
        const title=decodeHtml(titleAttr||stripTags(inner)).trim();
        if (!title || title.length<2 || title.length>150 || /^(claim|learn more|details|sign in|redeem)$/i.test(title)) continue;
        if (!/game|offer|claim|redeem/i.test((attrs+" "+inner+" "+url.href))) continue;
        const key=url.href+"|"+title.toLowerCase(); if(seen.has(key)) continue; seen.add(key);
        output.push({id:"amazon-luna-"+normalizeTitle(title)+"-"+seen.size,title,normalizedTitle:normalizeTitle(title),store:"Amazon Luna",type:"giveaway",originalPrice:0,currentPrice:0,originalPriceText:"Included with eligible Prime membership",currency:"USD",url:url.href,image:"",status:"Prime-included PC game offer. Active Prime eligibility, offer deadline, redemption store and regional availability must be checked on Amazon Luna."});
    }
    return output;
}


// ==========================================
// UBISOFT STORE — OFFICIAL FREE GAMES CATALOG
// ==========================================
// This catalog primarily lists permanently free / free-to-play products.
// It is NOT treated as a temporary 100%-off giveaway feed. Claiming is manual.
async function getUbisoftFreeGames() {
    const html = await fetchData("https://store.ubisoft.com/us/free-games?lang=en_US", "text");
    const output = [];
    const seen = new Set();
    const linkRe = /<a\b([^>]*href=["']([^"']+)["'][^>]*)>([\s\S]*?)<\/a>/gi;
    let match;
    while ((match = linkRe.exec(html)) !== null) {
        const attrs = match[1] || "", hrefRaw = match[2] || "", inner = match[3] || "";
        let url; try { url = new URL(decodeHtml(hrefRaw), "https://store.ubisoft.com/us/free-games"); } catch { continue; }
        if (url.hostname !== "store.ubisoft.com" || !/^\/(?:[a-z]{2}\/)?(?:game|product)\//i.test(url.pathname)) continue;
        url.hash = "";
        const key = url.pathname.toLowerCase(); if (seen.has(key)) continue;
        const titleAttr = (attrs.match(/(?:aria-label|title)=["']([^"']+)["']/i) || [])[1] || "";
        const imgAlt = (inner.match(/<img\b[^>]*alt=["']([^"']+)["']/i) || [])[1] || "";
        const title = decodeHtml(titleAttr || imgAlt || stripTags(inner)).replace(/\s+/g, " ").trim();
        if (!title || title.length > 160 || /^(see more|learn more|view details|add to wishlist)$/i.test(title)) continue;
        const nearby = html.slice(Math.max(0, match.index - 500), Math.min(html.length, linkRe.lastIndex + 700));
        if (/\b(?:demo|soundtrack|dlc|currency pack)\b/i.test(title)) continue;
        seen.add(key);
        output.push({
            id: "ubisoft-" + normalizeTitle(title) + "-" + seen.size, title, normalizedTitle: normalizeTitle(title),
            store: "Ubisoft Store", type: "free", originalPrice: 0, currentPrice: 0,
            originalPriceText: "Free / Free to Play", currency: "USD", url: url.href, image: "",
            status: "Listed in Ubisoft's official Free Games catalog. Free-to-play or free-access listing; check edition, platform and regional availability."
        });
    }
    return output;
}

// ==========================================
// GIVEAWAYS
// ==========================================

async function getGiveaways() {

    const data = await fetchData(
        "https://www.gamerpower.com/api/giveaways?type=game"
    );

    return (Array.isArray(data) ? data : [])

        .map(item => {

            const worth = parseWorth(item.worth);

            const store = detectStore(
                item.platforms,
                item.open_giveaway_url ||
                item.gamerpower_url
            );

            return {

                id: "giveaway-" + item.id,

                title: item.title,

                normalizedTitle: normalizeTitle(item.title),

                store,

                type: worth > 0
                    ? "giveaway"
                    : "giveaway-unknown",

                originalPrice: worth,

                currentPrice: 0,

                originalPriceText:
                    item.worth || "Value not supplied",

                currency:
                    currencyFromText(item.worth),

                url:
                    item.open_giveaway_url ||
                    item.gamerpower_url,

                image: item.thumbnail || "",

                endDate: item.end_date || "",

                status: "Giveaway"

            };

        })

        .filter(game =>
            game.title && game.originalPrice > 0 &&
            /^https:\/\//i.test(game.url || "")
        );
}


// ==========================================
// UTILITIES
// ==========================================

function normalizeTitle(value) {
    // Unicode-aware normalization: retain Arabic, CJK and other scripts.
    // Strip combining marks and punctuation, but preserve edition words
    // (Deluxe, Remastered, GOTY, etc.) to avoid unsafe false matches.
    return String(value || "")
        .normalize("NFKD")
        .toLocaleLowerCase()
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^\p{L}\p{N}]+/gu, " ")
        .trim()
        .replace(/\s+/g, " ");
}


function stripTags(value) {

    return decodeHtml(
        String(value).replace(/<[^>]*>/g, " ")
    )

    .replace(/\s+/g, " ")

    .trim();
}


function parsePriceText(value) {

    const text = String(value || "").trim();

    if (!text) {
        return 0;
    }

    const cleaned = text
        .replace(/[^\d.,]/g, "")
        .replace(/,/g, "");

    const number = Number(cleaned);

    return Number.isFinite(number)
        ? number
        : 0;
}


function currencyFromText(value) {

    const text = String(value || "");

    if (text.includes("$")) return "USD";

    if (text.includes("€")) return "EUR";

    if (text.includes("£")) return "GBP";

    if (/RUB|₽/i.test(text)) return "RUB";

    if (/₹/.test(text)) return "INR";

    if (/¥/.test(text)) return "JPY";

    return "USD";
}


function currencyFromWorth(value) {

    return currencyFromText(value);
}


function parseWorth(value) {

    if (!value) {
        return 0;
    }

    const match = String(value).match(
        /[\d,.]+/
    );

    if (!match) {
        return 0;
    }

    const number = Number(
        match[0].replace(/,/g, "")
    );

    return Number.isFinite(number)
        ? number
        : 0;
}


function detectStore(platforms, url) {

    const text =
        String(platforms || "") +
        " " +
        String(url || "");

    if (/epic/i.test(text)) {
        return "Epic Games";
    }

    if (/steam/i.test(text)) {
        return "Steam";
    }

    if (/\bgog\b/i.test(text)) {
        return "GOG";
    }

    if (/itch/i.test(text)) {
        return "itch.io";
    }

    if (/prime gaming|amazon luna/i.test(text)) {
        return "Amazon Luna";
    }

    if (/fanatical/i.test(text)) return "Fanatical";
    if (/ubisoft/i.test(text)) return "Ubisoft Store";

    if (/indiegala/i.test(text)) return "IndieGala";
    if (/microsoft store|xbox app/i.test(text)) return "Microsoft Store";

    return "Other giveaway";
}


function formatMoney(value, currency = "USD") {

    const number = Number(value || 0);

    try {

        return new Intl.NumberFormat(
            LOCALE,
            {
                style: "currency",
                currency
            }
        ).format(number);

    } catch (error) {

        return number.toFixed(2) + " " + currency;

    }
}


function decodeHtml(value) {

    return String(value || "")

        .replace(/&amp;/g, "&")

        .replace(/&quot;/g, '"')

        .replace(/&#39;/g, "'")

        .replace(/&apos;/g, "'")

        .replace(/&lt;/g, "<")

        .replace(/&gt;/g, ">")

        .replace(/&#(\d+);/g, (_, code) =>
            String.fromCharCode(Number(code))
        )

        .replace(/&#x([0-9a-f]+);/gi, (_, code) =>
            String.fromCharCode(parseInt(code, 16))
        );
}


function xmlTag(xml, tag) {

    const escaped = tag.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
    );

    const regex = new RegExp(
        "<" + escaped + "(?:\\s[^>]*)?>([\\s\\S]*?)</" +
        escaped + ">",
        "i"
    );

    const match = String(xml || "").match(regex);

    if (!match) {
        return "";
    }

    return decodeHtml(
        match[1]
            .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
            .trim()
    );
}
