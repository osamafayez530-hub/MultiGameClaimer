/* IndexedDB v2: indexed catalog, price observations and metadata. chrome.storage.local remains the compatibility/settings layer. */
(function (root) {
  const DB_NAME = "MultiGameClaimerDB", DB_VERSION = 2;
  let opening;
  const norm = value => String(value || "").normalize("NFKC").toLocaleLowerCase().trim();
  function openDB() {
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      if (!root.indexedDB) return reject(new Error("IndexedDB is unavailable"));
      const request = root.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = event => {
        const db = request.result, tx = request.transaction;
        let games;
        if (!db.objectStoreNames.contains("games")) games = db.createObjectStore("games", { keyPath: "id" });
        else games = tx.objectStore("games");
        if (!games.indexNames.contains("titleLower")) games.createIndex("titleLower", "titleLower", { unique: false });
        if (!games.indexNames.contains("store")) games.createIndex("store", "store", { unique: false });
        if (!games.indexNames.contains("dbUpdatedAt")) games.createIndex("dbUpdatedAt", "dbUpdatedAt", { unique: false });
        if (!db.objectStoreNames.contains("priceSnapshots")) {
          const p = db.createObjectStore("priceSnapshots", { keyPath: "key", autoIncrement: true });
          p.createIndex("gameId", "gameId", { unique: false }); p.createIndex("at", "at", { unique: false });
        }
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
        // Backfill index fields for records created by v1.
        const cursor = games.openCursor();
        cursor.onsuccess = () => { const c = cursor.result; if (!c) return; const v = c.value; const titleLower = norm(v.title); if (v.titleLower !== titleLower) c.update({ ...v, titleLower }); c.continue(); };
      };
      request.onsuccess = () => { const db = request.result; db.onversionchange = () => { db.close(); opening = null; }; resolve(db); };
      request.onerror = () => { opening = null; reject(request.error || new Error("Could not open database")); };
      request.onblocked = () => { opening = null; reject(new Error("Database upgrade is blocked; close other extension windows and retry.")); };
    });
    return opening;
  }
  async function transaction(names, mode, work) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(names, mode); let result;
      try { result = work(tx); } catch (e) { try { tx.abort(); } catch {} reject(e); return; }
      tx.oncomplete = () => resolve(result);
      tx.onerror = tx.onabort = () => reject(tx.error || new Error("Database transaction failed"));
    });
  }
  async function putGames(rows) {
    return transaction(["games"], "readwrite", tx => {
      const store = tx.objectStore("games"), now = new Date().toISOString();
      for (const game of rows || []) if (game && (game.id || game.url)) {
        const id = String(game.id || game.url), title = String(game.title || "Unknown game");
        store.put({ ...game, id, titleLower: norm(title), dbUpdatedAt: now });
      }
    });
  }
  async function getGames() {
    const db = await openDB();
    return new Promise((resolve, reject) => { const r = db.transaction("games").objectStore("games").getAll(); r.onsuccess = () => resolve(r.result || []); r.onerror = () => reject(r.error); });
  }
  async function searchGames(query, options = {}) {
    const q = norm(query), storeFilter = options.store || "all", limit = Math.max(1, Math.min(200, Number(options.limit) || 50));
    const rows = await getGames();
    return rows.filter(g => (!q || `${g.titleLower || norm(g.title)} ${norm(g.store)} ${norm(g.genre)}`.includes(q)) && (storeFilter === "all" || g.store === storeFilter)).slice(0, limit);
  }
  async function putPriceSnapshots(rows) {
    const now = new Date().toISOString();
    return transaction(["priceSnapshots"], "readwrite", tx => {
      const store = tx.objectStore("priceSnapshots"), index = store.index("gameId");
      for (const g of rows || []) {
        const gameId = String(g?.id || g?.url || ""); if (!gameId) continue;
        const original = Number(g.originalPrice), type = g.type || (original > 0 ? "giveaway" : "free");
        const currentPrice = ["free", "giveaway", "giveaway-unknown"].includes(type) ? 0 : Number(g.currentPrice);
        if (!Number.isFinite(currentPrice)) continue;
        const snapshot = { gameId, title: String(g.title || "Unknown game"), store: String(g.store || "Unknown"), type, currentPrice, originalPrice: Number.isFinite(original) && original > 0 ? original : null, currency: g.currency || null, at: now };
        const req = index.getAll(gameId);
        req.onsuccess = () => { const previous = (req.result || []).sort((a,b) => String(a.at).localeCompare(String(b.at))).at(-1); if (!previous || previous.currentPrice !== snapshot.currentPrice || previous.originalPrice !== snapshot.originalPrice || previous.type !== snapshot.type) store.add(snapshot); };
      }
    });
  }
  async function count(name) { const db = await openDB(); return new Promise((resolve,reject)=>{const r=db.transaction(name).objectStore(name).count();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);}); }
  async function getMeta(key) { const db=await openDB(); return new Promise((resolve,reject)=>{const r=db.transaction("meta").objectStore("meta").get(key);r.onsuccess=()=>resolve(r.result?.value);r.onerror=()=>reject(r.error);}); }
  async function setMeta(key,value) { return transaction(["meta"],"readwrite",tx=>tx.objectStore("meta").put({key,value})); }
  async function migrateLegacy() {
    if (await getMeta("legacyMigrationV1")) return { migrated:false };
    const legacy = await chrome.storage.local.get(["games","priceHistory"]), games = legacy.games || [];
    await putGames(games);
    const snapshots=[]; for(const [gameId,items] of Object.entries(legacy.priceHistory||{})) for(const row of (Array.isArray(items)?items:[])) snapshots.push({...row,gameId:String(gameId)});
    if(snapshots.length) await transaction(["priceSnapshots"],"readwrite",tx=>{const s=tx.objectStore("priceSnapshots");for(const row of snapshots)s.add({...row,at:row.at||new Date().toISOString()});});
    await setMeta("legacyMigrationV1",{at:new Date().toISOString(),games:games.length,priceSnapshots:snapshots.length});
    return {migrated:true,games:games.length,priceSnapshots:snapshots.length};
  }
  async function cleanupSnapshots(days = 730) {
    const cutoff = Date.now() - Math.max(30, Math.min(3650, Number(days) || 730)) * 86400000;
    return transaction(["priceSnapshots"],"readwrite",tx=>{
      const store=tx.objectStore("priceSnapshots"),index=store.index("at"),range=IDBKeyRange.upperBound(new Date(cutoff).toISOString());
      index.openCursor(range).onsuccess=e=>{const c=e.target.result;if(c){c.delete();c.continue();}};
    });
  }
  async function stats() { const [games,priceSnapshots]=await Promise.all([count("games"),count("priceSnapshots")]); return {games,priceSnapshots}; }
  root.MGCDatabase={openDB,putGames,getGames,searchGames,putPriceSnapshots,count,migrateLegacy,cleanupSnapshots,stats,getMeta,setMeta};
})(typeof self !== "undefined" ? self : window);
