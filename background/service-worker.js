// MultiGame Claimer 1.1.2
importScripts("../services/offer-insights.js");
importScripts("../services/claim-rules.js");
importScripts("../services/indexed-db.js");
importScripts("../services/game-sources.js");
const STORE_HOSTS={"Epic Games":["epicgames.com"],"Steam":["steampowered.com","steamcommunity.com"],"GOG":["gog.com"],"itch.io":["itch.io"],"IndieGala":["freebies.indiegala.com","indiegala.com"],"Microsoft Store":["microsoft.com","apps.microsoft.com"],"Fanatical":["fanatical.com"],"Amazon Luna":["amazon.com","luna.amazon.com"],"Ubisoft Store":["ubisoft.com"],"Giveaway feed":["gamerpower.com"]};
const LOGIN_RULES={
 "Epic Games":{domains:["epicgames.com"],cookieNames:["EPIC_SESSION","EPIC_SESSION_AP"],loginUrl:"https://store.epicgames.com/",requiresLoginGate:true},
 "Steam":{domains:["steampowered.com","steamcommunity.com"],cookieNames:["steamLoginSecure"],loginUrl:"https://store.steampowered.com/login/",requiresLoginGate:true},
 "GOG":{domains:["gog.com"],cookieNames:["gog-al"],loginUrl:"https://www.gog.com/",requiresLoginGate:true},
 "itch.io":{domains:["itch.io"],cookieNames:["itchio"],loginUrl:"https://itch.io/login",requiresLoginGate:true}
};
const LOGIN_STORE_URLS={"Epic Games":"https://store.epicgames.com/","Steam":"https://store.steampowered.com/login/","GOG":"https://www.gog.com/","itch.io":"https://itch.io/login","IndieGala":"https://www.indiegala.com/","Microsoft Store":"https://apps.microsoft.com/","Fanatical":"https://www.fanatical.com/","Amazon Luna":"https://luna.amazon.com/","Ubisoft Store":"https://store.ubisoft.com/"};
const STORE_NAMES=["Epic Games","Steam","GOG","itch.io","IndieGala","Microsoft Store","Fanatical","Amazon Luna","Ubisoft Store"];
const DEFAULTS={listOnly:false,intervalHours:1,skipTypes:[],minRating:0,enabledStores:{"Epic Games":true,"Steam":true,"GOG":true,"itch.io":true,"IndieGala":true,"Microsoft Store":true,"Fanatical":true,"Amazon Luna":true,"Ubisoft Store":true,"Giveaway feed":true}};
chrome.runtime.onInstalled.addListener(async()=>{const d=await chrome.storage.local.get("settings");await chrome.storage.local.set({settings:{...DEFAULTS,...(d.settings||{})}});await scheduleRefresh();await MGCDatabase.migrateLegacy().catch(e=>logSystemError("INDEXEDDB_MIGRATION",e));await refreshGames(true).catch(console.error);});
chrome.runtime.onStartup.addListener(()=>refreshGames(false).catch(console.error));
chrome.alarms.onAlarm.addListener(a=>{if(a.name==="refresh-games")refreshGames(false).catch(console.error);if(a.name==="claim-queue")processClaimQueue().catch(console.error)});
chrome.runtime.onMessage.addListener((m,s,reply)=>{if(!m?.type)return;
 if(m.type==="PREVIEW_CLAIMS"){previewClaims(m.games||[]).then(reply).catch(e=>reply({error:String(e)}));return true;}
 if(m.type==="REFRESH_GAMES"){refreshGames(false).then(reply).catch(async e=>{await logSystemError("REFRESH_GAMES",e);reply({error:String(e)});});return true;}
 if(m.type==="GET_DIAGNOSTICS"){getDiagnostics().then(reply);return true;}
 if(m.type==="SCAN_DATA_QUALITY"){scanDataQuality().then(reply).catch(e=>reply({ok:false,message:String(e?.message||e)}));return true;}
 if(m.type==="APPLY_SAFE_CLEANUP"){applySafeCleanup().then(reply).catch(e=>reply({ok:false,message:String(e?.message||e)}));return true;}
 if(m.type==="SEARCH_DATABASE"){MGCDatabase.searchGames(m.query||"",{store:m.store||"all",limit:m.limit||50}).then(reply).catch(e=>reply({error:String(e)}));return true;}
 if(m.type==="DETECT_GAME_GENRES"){detectGenresForGame(m.id).then(reply).catch(e=>reply({ok:false,error:String(e?.message||e)}));return true;}
 if(m.type==="ENRICH_GAME_METADATA"){enrichGameMetadata(m.id).then(reply).catch(e=>reply({ok:false,error:String(e?.message||e)}));return true;}
 if(m.type==="DATABASE_MAINTENANCE"){databaseMaintenance().then(reply).catch(e=>reply({ok:false,message:String(e)}));return true;}
 if(m.type==="CLEANUP_STORAGE"){cleanupStorage().then(reply);return true;}
 if(m.type==="GET_LOGIN_STATUS"){getLoginStatus().then(reply);return true;}
 if(m.type==="OPEN_STORE_LOGIN"){const url=LOGIN_RULES[m.store]?.loginUrl||LOGIN_STORE_URLS[m.store];if(url)chrome.tabs.create({url});return;}
 if(m.type==="SAVE_SETTINGS"){saveSettings(m.settings).then(reply);return true;}
 if(m.type==="CLAIM_GAME"){claimGame(m).then(reply).catch(e=>reply({ok:false,status:"FAILED",message:String(e)}));return true;}
 if(m.type==="RETRY_CLAIM"){claimGame({game:m.game,url:m.game?.url,store:m.game?.store}).then(reply).catch(e=>reply({ok:false,status:"FAILED",message:String(e)}));return true;}
 if(m.type==="VERIFY_GAME"){verifyGame(m.game).then(reply).catch(e=>reply({ok:false,status:"UNKNOWN",message:String(e)}));return true;}
 if(m.type==="OPEN_GAME_PAGE"){openGamePage(m.url).then(reply).catch(e=>reply({ok:false,message:String(e)}));return true;}
 if(m.type==="CLAIM_ALL"){claimAll(m.games||[]).then(reply).catch(e=>reply({ok:false,message:String(e)}));return true;}
 if(m.type==="QUEUE_CLAIMS"){queueClaims(m.games||[]).then(reply).catch(e=>reply({ok:false,message:String(e)}));return true;}
 if(m.type==="GET_AUTOMATION_STATE"){getAutomationState().then(reply);return true;}
 if(m.type==="PAUSE_CLAIM_QUEUE"){setQueuePaused(true).then(reply);return true;}
 if(m.type==="RESUME_CLAIM_QUEUE"){setQueuePaused(false).then(reply);return true;}
 if(m.type==="CLEAR_CLAIM_QUEUE"){clearClaimQueue().then(reply);return true;}
 if(m.type==="MARK_CLAIMED"){markClaimed(m.game).then(reply);return true;}
 if(m.type==="OPEN_PAGE"){const pages={settings:"options/options.html",claimed:"claimed/claimed.html",dashboard:"dashboard/dashboard.html"};if(pages[m.page])chrome.tabs.create({url:chrome.runtime.getURL(pages[m.page])});return;}
});
async function getLoginStatus(){
 const out={};
 for(const store of STORE_NAMES){
  const r=LOGIN_RULES[store];
  if(!r){out[store]={supported:false,loggedIn:null,confidence:"not-detectable",requiresLoginGate:false,loginUrl:LOGIN_STORE_URLS[store],message:"Automatic session detection is not configured for this store. This is not evidence that you are signed out."};continue;}
  let found=false,checked=false;
  for(const domain of r.domains){try{const cs=await chrome.cookies.getAll({domain});checked=true;if(cs.some(c=>r.cookieNames.includes(c.name))){found=true;break;}}catch{}}
  out[store]={supported:true,loggedIn:found,confidence:found?"cookie-indicator":checked?"not-found":"unavailable",requiresLoginGate:!!r.requiresLoginGate,message:found?"A recognized session cookie was found. The store may still request re-authentication.":checked?"No recognized session cookie was found. This does not prove you are logged out.":"Cookie access was unavailable; sign-in state is unknown.",loginUrl:r.loginUrl};
 }
 return out;
}
async function saveSettings(s){const old=(await chrome.storage.local.get("settings")).settings||DEFAULTS;const next={...old,...s};next.minRating=Math.max(0,Math.min(10,Number(next.minRating)||0));await chrome.storage.local.set({settings:next});await scheduleRefresh();const refreshed=await refreshGames(false);return {ok:true,settings:next,visibleGames:refreshed.games.length};}
async function scheduleRefresh(){const s=(await chrome.storage.local.get("settings")).settings||DEFAULTS;const hours=[.5,1,3,6,24,48,168].includes(Number(s.intervalHours))?Number(s.intervalHours):1;chrome.alarms.create("refresh-games",{periodInMinutes:hours*60});}
function passesRules(g,s){const t=g.type||"free";if(s.skipTypes?.includes(t))return false;const min=Number(s.minRating||0);if(min>0){const rating=Number(g.rating);if(!Number.isFinite(rating)||rating<=0||rating<min)return false;}return true;}
let refreshInFlight = null;
function refreshGames(install=false) {
 if (!refreshInFlight) refreshInFlight = performGamesRefresh(install).finally(() => { refreshInFlight = null; });
 return refreshInFlight;
}
async function performGamesRefresh(install=false){const d=await chrome.storage.local.get(["games","settings"]),settings={...DEFAULTS,...(d.settings||{})};setSourceRegion(settings.region);const result=await getGamesFromSources(settings.enabledStores||{});let games=(result.games||[]).filter(g=>{const t=g.type||"free";if(t==="upcoming"||t==="giveaway-unknown")return false;if(t==="giveaway")return Number(g.originalPrice)>0 || ["Fanatical","Amazon Luna"].includes(g.store);return t==="free";}).filter(g=>passesRules(g,settings));games=await enrichSteamGenres(games);games=await enrichSteamGameMetadata(games);const updatedAt=new Date().toISOString();await recordPriceSnapshots(games);
 const previous=(d.games||[]);
 const failedNames=new Set((result.sources||[]).filter(x=>x.ok===false).map(x=>x.name));
 const recovered=previous.filter(old=>failedNames.has(old.sourceName||old.store));
 const merged=new Map(games.map(g=>[g.id,g])); for(const old of previous){const current=merged.get(old.id);if(current&&(!Array.isArray(current.genres)||!current.genres.length)&&Array.isArray(old.genres)&&old.genres.length){current.genres=old.genres;current.genreSource=old.genreSource||"Previously detected metadata";current.genreCheckedAt=old.genreCheckedAt||null;}} for(const old of recovered) if(passesRules(old,settings)&&!merged.has(old.id)) merged.set(old.id,{...old,stale:true,staleReason:"Source temporarily unavailable; showing last successful observation."});
 games=[...merged.values()];
 const sourceHistory=(await chrome.storage.local.get("sourceHistory")).sourceHistory||{};
 for(const state of (result.sources||[])){
  const prev=sourceHistory[state.name]||{};
  const checkedAt=state.checkedAt||updatedAt;
  sourceHistory[state.name]={
   ...prev,
   lastAttemptAt:checkedAt,
   lastCheckedAt:checkedAt,
   lastAttemptStatus:state.ok===null?"DISABLED":state.ok?"ONLINE":"ERROR",
   lastStatus:state.ok===null?"DISABLED":state.ok?"ONLINE":"ERROR",
   lastSuccessAt:state.ok===true?checkedAt:(prev.lastSuccessAt||null),
   lastError:state.ok===false?(state.error||"Unknown source error"):null,
   lastDurationMs:state.durationMs??null,
   lastAttemptGameCount:Number(state.gameCount)||0,
   lastSuccessGameCount:state.ok===true?(Number(state.gameCount)||0):(prev.lastSuccessGameCount??null),
   consecutiveFailures:state.ok===false?(Number(prev.consecutiveFailures)||0)+1:state.ok===true?0:(Number(prev.consecutiveFailures)||0),
   coverage:state.coverage||prev.coverage||""
  };
 }
 // Keep the last known good catalog for failed sources; disabled sources are intentionally not refreshed.
 await chrome.storage.local.set({games,sources:result.sources||[],sourceHistory,crossStoreGroups:result.crossStoreGroups||[],possibleCrossStoreMatches:result.possibleCrossStoreMatches||[],sourceRegistry:result.sourceRegistry||[],updatedAt});
 await notifyWishlistOffers(games,settings).catch(e=>logSystemError("WISHLIST_NOTIFICATIONS",e));
 try { await MGCDatabase.putGames(games); await MGCDatabase.putPriceSnapshots(games); } catch (e) { await logSystemError("INDEXEDDB_WRITE",e); }
 for(const state of (result.sources||[])) if(state.ok===false) { if(state.name==="itch.io" && /^HTTP 429/.test(state.error||"")) await appendSystemLog({level:"WARN",scope:"SOURCE:itch.io",message:state.error,at:new Date().toISOString()}); else await logSystemError("SOURCE:"+state.name,state.error||"Unknown source error"); }
 await appendSystemLog({level:"INFO",scope:"REFRESH",message:`Refresh completed: ${games.length} games; ${(result.sources||[]).filter(x=>x.ok).length} sources online.`,at:updatedAt});
 return {games,sources:result.sources||[],crossStoreGroups:result.crossStoreGroups||[],possibleCrossStoreMatches:result.possibleCrossStoreMatches||[],updatedAt};}
const STEAM_GENRE_MAP={
 "action":"Action","adventure":"Adventure","casual":"Casual","indie":"Indie",
 "racing":"Racing","rpg":"Role-Playing (RPG)","simulation":"Simulation","sports":"Sports",
 "strategy":"Strategy","massively multiplayer":"MMO","free to play":null,"early access":null
};
function normalizeSteamGenres(rows){
 const values=(Array.isArray(rows)?rows:[]).map(x=>String(x?.description||x||"").trim()).filter(Boolean);
 return [...new Set(values.map(x=>STEAM_GENRE_MAP[x.toLowerCase()]??x).filter(Boolean))];
}
async function getSteamGameMetadata(appId){
 const id=String(appId||"").replace(/^steam-/i,"").replace(/[^0-9]/g,"");
 if(!id)return {genres:[],source:"unavailable"};
 const response=await fetch("https://store.steampowered.com/api/appdetails?appids="+encodeURIComponent(id)+"&cc=us&l=english",{credentials:"omit",cache:"no-store"});
 if(!response.ok)throw new Error("Steam metadata HTTP "+response.status);
 const json=await response.json(),entry=json?.[id];
 if(!entry?.success||!entry?.data) return {genres:[],source:"Steam Store metadata (no product data)",checkedAt:new Date().toISOString()};
 const d=entry.data;
 const clean=(v,max=1200)=>String(v||"").replace(/<[^>]*>/g," ").replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/\s+/g," ").trim().slice(0,max);
 const genres=normalizeSteamGenres(d.genres);
 const releaseDate=clean(d.release_date?.date,80);
 const yearMatch=releaseDate.match(/\b(19|20)\d{2}\b/);
 return {
  genres,developer:Array.isArray(d.developers)?d.developers.map(x=>clean(x,120)).filter(Boolean):[],
  publisher:Array.isArray(d.publishers)?d.publishers.map(x=>clean(x,120)).filter(Boolean):[],
  releaseDate:releaseDate||null,releaseYear:yearMatch?Number(yearMatch[0]):null,
  platforms:Object.entries(d.platforms||{}).filter(([,v])=>v).map(([k])=>({windows:"Windows",mac:"macOS",linux:"Linux"}[k]||k)),
  description:clean(d.short_description||d.about_the_game,1200),
  metacriticScore:Number.isFinite(Number(d.metacritic?.score))?Number(d.metacritic.score):null,
  headerImage:clean(d.header_image,500),source:"Steam Store API",checkedAt:new Date().toISOString()
 };
}
async function getSteamGenreMetadata(appId){return getSteamGameMetadata(appId);}
async function enrichGameMetadata(gameId){
 const d=await chrome.storage.local.get(["games","gameMetadataCache"]),games=d.games||[],game=games.find(g=>g.id===gameId);
 if(!game)return {ok:false,error:"Game not found in the current catalog."};
 if(game.store!=="Steam")return {ok:false,error:"Automatic external metadata lookup is currently available for Steam listings only. Other stores' supplied fields are preserved."};
 const meta=await getSteamGameMetadata(game.id),cache={...(d.gameMetadataCache||{}),[game.id]:meta};
 const updated=games.map(g=>g.id===game.id?{...g,...meta,metadataSource:meta.source,metadataCheckedAt:meta.checkedAt}:g);
 await chrome.storage.local.set({games:updated,gameMetadataCache:cache});
 try{await MGCDatabase.putGames(updated);}catch(e){await logSystemError("GAME_METADATA_DB",e);}
 return {ok:true,metadata:meta};
}
async function enrichSteamGameMetadata(input){
 const d=await chrome.storage.local.get("gameMetadataCache"),cache={...(d.gameMetadataCache||{})};
 const games=input.map(g=>({...g}));
 const candidates=games.filter(g=>g.store==="Steam"&&!cache[g.id]).slice(0,8);
 for(let i=0;i<candidates.length;i+=2){
  await Promise.all(candidates.slice(i,i+2).map(async g=>{try{cache[g.id]=await getSteamGameMetadata(g.id);}catch(e){cache[g.id]={source:"Steam metadata lookup unavailable",checkedAt:new Date().toISOString(),lookupError:String(e?.message||e).slice(0,180)};}}));
 }
 for(const g of games){const meta=cache[g.id];if(meta){for(const field of ["developer","publisher","releaseDate","releaseYear","platforms","description","metacriticScore","headerImage"]){if((g[field]===undefined||g[field]===null||g[field]===""||(Array.isArray(g[field])&&!g[field].length))&&meta[field]!==undefined)g[field]=meta[field];}if((!Array.isArray(g.genres)||!g.genres.length)&&meta.genres?.length)g.genres=meta.genres;g.metadataSource=meta.source||"Steam Store API";g.metadataCheckedAt=meta.checkedAt||null;}}
 await chrome.storage.local.set({gameMetadataCache:cache});return games;
}
async function detectGenresForGame(gameId){
 const result=await enrichGameMetadata(gameId);
 if(!result.ok)return result;
 return {ok:true,genres:result.metadata.genres||[],source:result.metadata.source||"Steam Store API"};
}
async function enrichSteamGenres(input){
 const d=await chrome.storage.local.get("genreMetadataCache"),cache={...(d.genreMetadataCache||{})};
 const games=input.map(g=>({...g}));
 const candidates=games.filter(g=>g.store==="Steam"&&(!Array.isArray(g.genres)||!g.genres.length)&&!cache[g.id]).slice(0,12);
 for(let i=0;i<candidates.length;i+=3){
  const batch=candidates.slice(i,i+3);
  await Promise.all(batch.map(async g=>{try{cache[g.id]=await getSteamGameMetadata(g.id);}catch(e){cache[g.id]={genres:[],source:"Steam genre lookup unavailable",checkedAt:new Date().toISOString()};}}));
 }
 for(const g of games){const meta=cache[g.id];if(meta&&Array.isArray(meta.genres)&&meta.genres.length&&(!Array.isArray(g.genres)||!g.genres.length))g.genres=meta.genres;if(meta){g.genreSource=meta.source||"Steam Store API";g.genreCheckedAt=meta.checkedAt||null;}}
 await chrome.storage.local.set({genreMetadataCache:cache});return games;
}
async function appendSystemLog(entry){const d=await chrome.storage.local.get("systemLog"),rows=d.systemLog||[];rows.unshift(entry);await chrome.storage.local.set({systemLog:rows.slice(0,300)});}
async function logSystemError(scope,error){await appendSystemLog({level:"ERROR",scope:String(scope),message:String(error?.message||error).slice(0,500),at:new Date().toISOString()});}
async function getDiagnostics(){const d=await chrome.storage.local.get(null),bytes=new Blob([JSON.stringify(d)]).size;let indexedDBStats={games:0,priceSnapshots:0};try{indexedDBStats=await MGCDatabase.stats();}catch(e){await logSystemError("INDEXEDDB_DIAGNOSTICS",e);}
 return {storageBytes:bytes,storageKB:Math.round(bytes/1024),indexedDBStats,gameCount:(d.games||[]).length,claimAttemptCount:(d.claimAttempts||[]).length,priceHistoryGames:Object.keys(d.priceHistory||{}).length,systemLog:d.systemLog||[],sources:d.sources||[],sourceHistory:d.sourceHistory||{},sourceRegistry:d.sourceRegistry||[],updatedAt:d.updatedAt||null};}

function stableGameMerge(rows){
 const map=new Map();let duplicates=0;
 const richness=g=>Object.entries(g||{}).reduce((n,[k,v])=>n+(v!==null&&v!==undefined&&v!==''&&!(Array.isArray(v)&&!v.length)?1:0),0);
 for(const raw of (Array.isArray(rows)?rows:[])){
  if(!raw||typeof raw!=='object')continue;
  const id=String(raw.id||raw.url||'').trim();if(!id)continue;
  const item={...raw,id};
  if(!map.has(id)){map.set(id,item);continue;}
  duplicates++;
  const old=map.get(id), richer=richness(item)>richness(old)?item:old, other=richer===item?old:item;
  const merged={...other,...richer};
  for(const [k,v] of Object.entries(other)){
   if((merged[k]===undefined||merged[k]===null||merged[k]==='')&&v!==undefined)merged[k]=v;
   if(Array.isArray(v)&&Array.isArray(merged[k]))merged[k]=[...new Set([...merged[k],...v])];
  }
  map.set(id,merged);
 }
 return {rows:[...map.values()],duplicates};
}
function possibleDuplicateGroups(rows){
 const norm=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/\b( deluxe| edition| definitive| remastered| goty)\b/g,'').replace(/[^a-z0-9]+/g,' ').trim();
 const groups=new Map();
 for(const g of (Array.isArray(rows)?rows:[])){
  if(!g||!g.title||!g.store)continue;
  let url='';try{const u=new URL(g.url);u.search='';u.hash='';url=u.hostname.toLowerCase()+u.pathname.replace(/\/$/,'');}catch{}
  const key=String(g.store).toLowerCase()+'|'+norm(g.title)+'|'+url;
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(g);
 }
 return [...groups.values()].filter(x=>x.length>1).map(items=>({title:items[0].title,store:items[0].store,ids:items.map(x=>x.id)}));
}
async function scanDataQuality(){
 const keys=['games','claimedGames','libraryRecords','favorites','compareIds','gameCollections'];
 const d=await chrome.storage.local.get(keys),gameRows=Array.isArray(d.games)?d.games:[],claimed=Array.isArray(d.claimedGames)?d.claimedGames:[],library=Array.isArray(d.libraryRecords)?d.libraryRecords:[];
 const g=stableGameMerge(gameRows),c=stableGameMerge(claimed),l=stableGameMerge(library);
 const invalid=gameRows.filter(x=>!x||typeof x!=='object'||!String(x.title||'').trim()||!String(x.id||x.url||'').trim()).length;
 const brokenLinks=gameRows.filter(x=>x&&x.url&&(()=>{try{const u=new URL(x.url);return u.protocol!=='https:';}catch{return true}})()).length;
 const possible=possibleDuplicateGroups(gameRows);
 return {ok:true,counts:{games:gameRows.length,duplicateGameIds:g.duplicates,claimed:claimed.length,duplicateClaimedIds:c.duplicates,library:library.length,duplicateLibraryIds:l.duplicates,duplicateFavorites:(d.favorites||[]).length-new Set(d.favorites||[]).size,duplicateCompareIds:(d.compareIds||[]).length-new Set(d.compareIds||[]).size,invalidRecords:invalid,invalidLinks:brokenLinks,possibleDuplicateGroups:possible.length},possibleDuplicateGroups:possible.slice(0,100),safeChangesAvailable:g.duplicates+c.duplicates+l.duplicates+((d.favorites||[]).length-new Set(d.favorites||[]).size)+((d.compareIds||[]).length-new Set(d.compareIds||[]).size)};
}
async function applySafeCleanup(){
 const keys=['games','claimedGames','libraryRecords','favorites','compareIds'];
 const d=await chrome.storage.local.get(keys),backup={};for(const k of keys)backup[k]=d[k]??null;
 const backups=(await chrome.storage.local.get('dataCleanupBackups')).dataCleanupBackups||[];
 backups.unshift({at:new Date().toISOString(),data:backup});
 const games=stableGameMerge(d.games||[]),claimed=stableGameMerge(d.claimedGames||[]),library=stableGameMerge(d.libraryRecords||[]);
 const favorites=[...new Set(Array.isArray(d.favorites)?d.favorites:[])],compareIds=[...new Set(Array.isArray(d.compareIds)?d.compareIds:[])];
 await chrome.storage.local.set({games:games.rows,claimedGames:claimed.rows,libraryRecords:library.rows,favorites,compareIds,dataCleanupBackups:backups.slice(0,3)});
 await appendSystemLog({level:'INFO',scope:'SAFE_DATA_CLEANUP',message:`Removed ${games.duplicates+claimed.duplicates+library.duplicates} duplicate-ID records and duplicate list references. A reversible backup was saved.`,at:new Date().toISOString()});
 return {ok:true,removed:{games:games.duplicates,claimed:claimed.duplicates,library:library.duplicates,favorites:(d.favorites||[]).length-favorites.length,compareIds:(d.compareIds||[]).length-compareIds.length},message:'Safe cleanup completed. Exact duplicate IDs and repeated list references were merged; possible title matches and invalid records were left untouched. A backup was saved.'};
}

async function databaseMaintenance(){const before=await MGCDatabase.count("priceSnapshots");await MGCDatabase.cleanupSnapshots(730);const after=await MGCDatabase.count("priceSnapshots");await appendSystemLog({level:"INFO",scope:"DATABASE_MAINTENANCE",message:`Removed ${before-after} price snapshots older than 730 days.`,at:new Date().toISOString()});return {ok:true,removed:before-after,message:`Database maintenance complete. Removed ${before-after} old price snapshots; catalog and ownership records were preserved.`};}
async function cleanupStorage(){const d=await chrome.storage.local.get(["claimAttempts","claimQueueLog","systemLog","priceHistory","calendarMissedV22"]);await chrome.storage.local.set({claimAttempts:(d.claimAttempts||[]).slice(0,150),claimQueueLog:(d.claimQueueLog||[]).slice(0,150),systemLog:(d.systemLog||[]).slice(0,150),calendarMissedV22:(d.calendarMissedV22||[]).slice(-100),priceHistory:Object.fromEntries(Object.entries(d.priceHistory||{}).sort((a,b)=>(b[1]?.at(-1)?.at||"").localeCompare(a[1]?.at(-1)?.at||"")).slice(0,300))});return {ok:true,message:"Old diagnostic, claim and price-history records were trimmed. Your games, wishlist and claimed list were preserved."};}
async function openGamePage(value){const url=validateUrl(value);if(!url)return {ok:false,message:"This game link is not on a supported store website."};const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});if(!tab?.id)return {ok:false,message:"Could not find the active tab."};await chrome.tabs.update(tab.id,{url});return {ok:true,message:"Opening the game page in your current tab…"};}
function validateUrl(v){try{const u=new URL(v);if(u.protocol!=="https:")return null;const hosts=["epicgames.com","steampowered.com","steamcommunity.com","gog.com","itch.io","freebies.indiegala.com","indiegala.com","microsoft.com","apps.microsoft.com","gamerpower.com","fanatical.com","amazon.com","luna.amazon.com","ubisoft.com"];return hosts.some(h=>u.hostname===h||u.hostname.endsWith("."+h))?u.href:null}catch{return null}}
async function claimGame(m){
 const game=m.game||{}; const url=validateUrl(m.url||game.url);if(!url)return {ok:false,status:"FAILED",message:"Unsupported URL"};
 const store=String(m.store||game.store||"");
 const host=new URL(url).hostname.toLowerCase();

 if(!MGCClaimRules.matchesStore(url,STORE_HOSTS[store]))return recordFailure(game,store,url,"STORE_URL_MISMATCH","The game URL does not match the selected store. Open the listing manually and verify its destination.");
 const previousAttempts=(await chrome.storage.local.get("claimAttempts")).claimAttempts||[];
 const prior=previousAttempts.find(a=>a.id===(game.id||url)&&a.status==="RUNNING"&&Date.now()-new Date(a.startedAt||a.updatedAt||0).getTime()<120000);
 if(prior)return {ok:false,status:"ALREADY_IN_PROGRESS",message:"A claim attempt for this game is already running.",attemptId:prior.attemptId};
 if(previousAttempts.some(a=>a.id===(game.id||url)&&a.status==="OWNED_CONFIRMED"))return {ok:false,status:"OWNED_CONFIRMED",message:"Ownership was already confirmed for this game. No new claim attempt was started."};
 const settings=(await chrome.storage.local.get("settings")).settings||DEFAULTS;
 const ruleFailure=MGCClaimRules.check(game,settings);
 if(ruleFailure)return recordFailure(game,store,url,ruleFailure.status,ruleFailure.message);
 if(STORE_NAMES.includes(store) && settings.enabledStores?.[store]===false) return recordFailure(game,store,url,"STORE_DISABLED","Claims for this store are disabled in Settings.");
 const login=await getLoginStatus();
 if(LOGIN_RULES[store]?.requiresLoginGate&&!login[store]?.loggedIn){await saveAttempt({...game,id:game.id||url,store,url,attemptId:"login-"+(game.id||url)+"-"+Date.now(),status:"LOGIN_REQUIRED",message:"Sign in to this store, then retry.",updatedAt:new Date().toISOString()});return {ok:false,status:"LOGIN_REQUIRED",message:"Sign in to "+store+" first."};}
 
 if(["IndieGala","Microsoft Store","Fanatical","Amazon Luna","Ubisoft Store"].includes(store)){const tab=await chrome.tabs.create({url,active:true});const manual={...game,id:game.id||url,store,url,attemptId:"manual-"+(game.id||url)+"-"+Date.now(),status:"NEEDS_MANUAL",message:"Store page opened. Review the offer and complete any eligible steps manually; no buttons were clicked and ownership is not assumed.",diagnostic:{store,stage:"manual-handoff",code:"MANUAL_ONLY",at:new Date().toISOString()},tabId:tab.id,updatedAt:new Date().toISOString()};await saveAttempt(manual);return {ok:true,status:"NEEDS_MANUAL",message:manual.message,tabId:tab.id};}
 const smart={store,session:LOGIN_RULES[store]?"READY":"NOT_CHECKED",offer:(game.type||"")==="free"?"PERMANENT_FREE":(game.type||"")==="giveaway"?"TEMPORARY_FREE":"CHECK_STORE_PAGE",automation:"BEST_EFFORT",finalConfirmation:"MAY_BE_REQUIRED"};
 const tab=await chrome.tabs.create({url,active:false});
 const attempt={...game,id:game.id||url,attemptId:(globalThis.crypto?.randomUUID?.()||String(Date.now())+Math.random()),store,url,status:"RUNNING",message:"Opening store page and checking for a safe claim action…",smart,startedAt:new Date().toISOString(),tabId:tab.id};await saveAttempt(attempt);
 let finished=false;const finish=async(status,message)=>{if(finished)return;finished=true;await saveAttempt({...attempt,status,message,diagnostic:{store,stage:"store-page",code:status,at:new Date().toISOString()},finishedAt:new Date().toISOString()});if(status==="OWNED_CONFIRMED")await markClaimed({...attempt,claimStatus:"Store page ownership indicator detected"});await updateQueueLog(attempt.id,status,message);};
 const listener=(tabId,info)=>{if(tabId!==tab.id||info.status!=="complete"||finished)return;chrome.tabs.onUpdated.removeListener(listener);setTimeout(async()=>{try{const current=await chrome.tabs.get(tab.id);if(!MGCClaimRules.matchesStore(current.url,STORE_HOSTS[store])){await finish("NEEDS_MANUAL","The page redirected outside the selected store. No claim action was taken.");return;}const latestSettings=(await chrome.storage.local.get("settings")).settings||DEFAULTS;const blocked=MGCClaimRules.check(game,latestSettings);if(blocked){await finish(blocked.status,blocked.message);return;}const results=await chrome.scripting.executeScript({target:{tabId:tab.id},files:["background/claim-runner.js"]});const result=results?.[0]?.result||{status:"UNKNOWN",message:"No result returned by the store page."};await finish(result.status||"UNKNOWN",result.message||"No details returned.");}catch(e){await finish("UNKNOWN","Could not inspect the store page: "+String(e));}},1800);};chrome.tabs.onUpdated.addListener(listener);
 setTimeout(()=>{chrome.tabs.onUpdated.removeListener(listener);finish("UNKNOWN","Timed out waiting for the store page. Check the store tab manually.");},45000);
 return {ok:true,status:"RUNNING",message:"Claim attempt started. Check Claim History for its result; ownership is not assumed.",smart,tabId:tab.id};
}
async function recordFailure(game,store,url,status,message){const attempt={...game,id:game.id||url,store,url,attemptId:status.toLowerCase()+"-"+(game.id||url)+"-"+Date.now(),status,message,diagnostic:{store,stage:"preflight",code:status,at:new Date().toISOString()},updatedAt:new Date().toISOString()};await saveAttempt(attempt);return {ok:false,status,message,diagnostic:attempt.diagnostic};}
async function saveAttempt(a){const d=await chrome.storage.local.get("claimAttempts"),list=d.claimAttempts||[];const key=a.attemptId||a.id;const i=list.findIndex(x=>(x.attemptId||x.id)===key);if(i>=0)list[i]={...list[i],...a};else list.unshift(a);await chrome.storage.local.set({claimAttempts:list.slice(0,300)});}
async function verifyGame(game){
 if(!game?.id||!game.url)return {ok:false,status:"UNKNOWN",message:"Missing game information."};
 const url=validateUrl(game.url);if(!url)return {ok:false,status:"UNKNOWN",message:"Unsupported store URL."};
 const d=await chrome.storage.local.get("claimAttempts"),a=d.claimAttempts||[];
 const prior=a.find(x=>x.id===game.id&&x.status==="OWNED_CONFIRMED");
 if(prior)return {ok:true,status:"OWNED_CONFIRMED",message:"Ownership was previously confirmed by a store-page check."};
 const tab=await chrome.tabs.create({url,active:false});
 const result=await new Promise(resolve=>{let done=false;const finish=v=>{if(done)return;done=true;chrome.tabs.onUpdated.removeListener(listener);resolve(v)};const listener=(id,info)=>{if(id===tab.id&&info.status==="complete"){setTimeout(async()=>{try{const r=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{
  const host=location.hostname.toLowerCase(),text=(document.body?.innerText||"").replace(/\s+/g," ").slice(0,30000).toLowerCase();
  const rules=[
   {hosts:["steampowered.com","steamcommunity.com"],owned:[/\bin your steam library\b/,/\balready in your library\b/,/\byou own this game\b/,/\bthis product is already in your library\b/],notOwned:[/\badd to cart\b/,/\bpurchase for myself\b/]},
   {hosts:["epicgames.com"],owned:[/\bin your library\b/,/\balready owned\b/,/\byou own this game\b/,/\bowned\b.{0,35}\blibrary\b/],notOwned:[/\bget\b.{0,20}\bfree\b/,/\badd to cart\b/]},
   {hosts:["gog.com"],owned:[/\bin your library\b/,/\balready owned\b/,/\bowned\b.{0,35}\blibrary\b/],notOwned:[/\badd to cart\b/,/\bget it free\b/]},
   {hosts:["itch.io"],owned:[/\bin your collection\b/,/\balready in your library\b/,/\bdownload\b.{0,50}\byou own\b/],notOwned:[/\bdownload now\b/,/\bclaim\b/]}
  ];
  const rule=rules.find(r=>r.hosts.some(h=>host===h||host.endsWith("."+h)));
  if(!rule)return {status:"UNKNOWN",confidence:"none",reason:"No store-specific ownership rule is available."};
  if(/captcha|verify you are human|security check|sign in to continue|log in to continue/.test(text))return {status:"UNKNOWN",confidence:"none",reason:"The store requires sign-in or a security check before ownership can be verified."};
  if(rule.owned.some(re=>re.test(text)))return {status:"OWNED_CONFIRMED",confidence:"store-indicator",reason:"A store-specific library/ownership indicator was found."};
  if(rule.notOwned.some(re=>re.test(text)))return {status:"NOT_OWNED",confidence:"store-action",reason:"The page displays an acquisition action; this is not an ownership confirmation."};
  return {status:"UNKNOWN",confidence:"none",reason:"No reliable store-specific ownership indicator was found."};
 }});finish(r?.[0]?.result||{status:"UNKNOWN",confidence:"none",reason:"No result returned."});}catch{finish({status:"UNKNOWN",confidence:"none",reason:"Could not inspect the store page."})}},1800)}};chrome.tabs.onUpdated.addListener(listener);setTimeout(()=>finish({status:"UNKNOWN",confidence:"none",reason:"Timed out waiting for the store page."}),25000)});
 const status=result?.status||"UNKNOWN",message=status==="OWNED_CONFIRMED"?"The store page displays a store-specific ownership/library indicator.":status==="NOT_OWNED"?"The store page displays an acquisition action; ownership is not confirmed.":(result?.reason||"Ownership could not be verified reliably.");
 await saveAttempt({...game,attemptId:"verify-"+(game.id||url)+"-"+Date.now(),status,message,verificationConfidence:result?.confidence||"none",verifiedAt:new Date().toISOString(),tabId:tab.id});
 if(status==="OWNED_CONFIRMED")await markClaimed({...game,claimStatus:"Store-specific ownership indicator detected",ownershipVerified:true});
 return {ok:status==="OWNED_CONFIRMED",status,message,confidence:result?.confidence||"none"};
}
async function claimAll(games){const d=await chrome.storage.local.get(["settings","claimedGames"]);if((d.settings||{}).listOnly)return {ok:false,message:"List only mode is enabled."};const enabled=(d.settings||DEFAULTS).enabledStores||DEFAULTS.enabledStores;const owned=new Set((d.claimedGames||[]).map(g=>g.id));const queue=games.filter(g=>!owned.has(g.id)&&(!STORE_NAMES.includes(g.store)||enabled[g.store]!==false)).slice(0,20);let results=[];for(const g of queue){const r=await claimGame({game:g,url:g.url,store:g.store});results.push({id:g.id,title:g.title,...r});await new Promise(resolve=>setTimeout(resolve,1800));}return {ok:true,results,message:`Queued ${results.length} claim attempts. Already-owned entries were skipped; check Claim History for outcomes and manual steps.`};}
async function markClaimed(g){if(!g?.id)return {ok:false};const d=await chrome.storage.local.get("claimedGames"),a=d.claimedGames||[];if(!a.some(x=>x.id===g.id))a.unshift({...g,claimedAt:new Date().toISOString(),claimStatus:"User marked claimed"});await chrome.storage.local.set({claimedGames:a});return {ok:true};}

// V16 Smart Claim Manager: explicit opt-in queue, one item at a time.
async function getAutomationState(){const d=await chrome.storage.local.get(["claimQueue","claimQueuePaused","claimQueueLog","claimQueueRunning"]);return {queue:d.claimQueue||[],paused:!!d.claimQueuePaused,running:!!d.claimQueueRunning,log:d.claimQueueLog||[]};}
async function queueClaims(games){const d=await chrome.storage.local.get(["settings","claimedGames","claimQueue"]),s={...DEFAULTS,...(d.settings||{})};if(s.listOnly)return {ok:false,message:"List only mode is enabled; turn it off before queuing claims."};const owned=new Set((d.claimedGames||[]).map(g=>g.id));const existing=new Set((d.claimQueue||[]).map(g=>g.id));const candidates=games.filter(g=>g?.id&&validateUrl(g.url)&&!owned.has(g.id)&&!existing.has(g.id)&&(!STORE_NAMES.includes(g.store)||s.enabledStores?.[g.store]!==false));const queue=[...(d.claimQueue||[]),...candidates].slice(0,100);await chrome.storage.local.set({claimQueue:queue,claimQueuePaused:false});await chrome.alarms.create("claim-queue",{delayInMinutes:0.5});return {ok:true,added:queue.length-(d.claimQueue||[]).length,total:queue.length,message:`Added ${queue.length-(d.claimQueue||[]).length} game(s) to the claim queue. The queue processes one game at a time.`};}
async function setQueuePaused(paused){await chrome.storage.local.set({claimQueuePaused:paused});if(!paused)chrome.alarms.create("claim-queue",{delayInMinutes:0.5});return {ok:true,paused};}
async function clearClaimQueue(){await chrome.storage.local.set({claimQueue:[],claimQueuePaused:true,claimQueueRunning:false});await chrome.alarms.clear("claim-queue");return {ok:true};}
async function processClaimQueue(){const d=await chrome.storage.local.get(["claimQueue","claimQueuePaused","claimQueueRunning","settings"]);if(d.claimQueuePaused||d.claimQueueRunning)return;const queue=d.claimQueue||[];if(!queue.length){await chrome.storage.local.set({claimQueueRunning:false});return;}const game=queue[0];await chrome.storage.local.set({claimQueueRunning:true});let result;try{result=await claimGame({game,url:game.url,store:game.store});}catch(e){result={status:"FAILED",message:String(e)};await saveAttempt({...game,attemptId:"queue-"+game.id+"-"+Date.now(),status:"FAILED",message:String(e),updatedAt:new Date().toISOString()});}
 const logItem={id:game.id,title:game.title,store:game.store,status:result?.status||"UNKNOWN",message:result?.message||"No result",at:new Date().toISOString()};const latest=await chrome.storage.local.get(["claimQueue","claimQueueLog"]);const rest=(latest.claimQueue||[]).filter((g,i)=>i!==0);await chrome.storage.local.set({claimQueue:rest,claimQueueRunning:false,claimQueueLog:[logItem,...(latest.claimQueueLog||[])].slice(0,300)});if(rest.length)chrome.alarms.create("claim-queue",{delayInMinutes:0.5});}

async function updateQueueLog(id,status,message){const d=await chrome.storage.local.get("claimQueueLog"),log=d.claimQueueLog||[];const i=log.findIndex(x=>x.id===id);if(i>=0){log[i]={...log[i],status,message,updatedAt:new Date().toISOString()};await chrome.storage.local.set({claimQueueLog:log});}}


// V17 Price Intelligence: record only explicit numeric price evidence.
async function recordPriceSnapshots(games){
 const d=await chrome.storage.local.get(["priceHistory","favorites"]), history=d.priceHistory||{}, favorites=new Set(d.favorites||[]), now=new Date().toISOString();
 for(const g of games){
  const original=Number(g.originalPrice), type=g.type||((original>0)?"giveaway":"free");
  let current=null;
  if(type==="giveaway" || type==="giveaway-unknown" || type==="free") current=0;
  else if(Number.isFinite(Number(g.currentPrice))) current=Number(g.currentPrice);
  if(current===null || !Number.isFinite(current)) continue;
  const key=String(g.id||g.url||""); if(!key) continue;
  const rows=history[key]||[], previous=rows[rows.length-1];
  const snapshot={id:key,title:String(g.title||"Unknown game"),store:String(g.store||"Unknown"),type,currentPrice:current,originalPrice:Number.isFinite(original)&&original>0?original:null,currency:g.currency||null,discountPercent:Number.isFinite(Number(g.discountPercent))?Number(g.discountPercent):null,url:g.url||null,at:now};
  // Avoid duplicate snapshots when the meaningful price state has not changed.
  if(!previous || previous.currentPrice!==snapshot.currentPrice || previous.originalPrice!==snapshot.originalPrice || previous.type!==snapshot.type){ rows.push(snapshot); history[key]=rows.slice(-100); }
  
 }
 const entries=Object.entries(history).sort((a,b)=>(b[1]?.at(-1)?.at||"").localeCompare(a[1]?.at(-1)?.at||""));
 await chrome.storage.local.set({priceHistory:Object.fromEntries(entries.slice(0,500))});
}

async function notifyWishlistOffers(games,settings) {
 if(!settings.wishlistNotifications || !(await chrome.permissions.contains({permissions:["notifications"]}))) return;
 const d=await chrome.storage.local.get(["favorites","notifiedWishlistOffers"]);
 const previous=d.notifiedWishlistOffers||{};
 const result=MGCOfferInsights.newOffers(games,d.favorites,previous);
 const next={...previous};
 for(const game of result.offers) {
  try {
   await chrome.notifications.create("wishlist:"+game.id,{type:"basic",iconUrl:"assets/icon128.png",title:"Wishlist game on giveaway",message:game.title+" · "+game.store});
   next[String(game.id)+"|"+String(game.endDate||"")]=Date.now();
  } catch(e) { console.warn("Wishlist notification failed",e); }
 }
 const trimmed=Object.fromEntries(Object.entries(next).sort((a,b)=>b[1]-a[1]).slice(0,1000));
 await chrome.storage.local.set({notifiedWishlistOffers:trimmed});
}
function handleWishlistClick(id){return openWishlistNotification(id).catch(console.warn);}
async function openWishlistNotification(id){
 if(!id.startsWith("wishlist:")) return;
 const d=await chrome.storage.local.get("games");
 const game=(d.games||[]).find(g=>String(g.id)===id.slice(9));
 const url=validateUrl(game?.url);
 if(url) await chrome.tabs.create({url});
 await chrome.notifications.clear(id);
}
function registerNotificationClicks(){if(chrome.notifications?.onClicked&&!chrome.notifications.onClicked.hasListener(handleWishlistClick))chrome.notifications.onClicked.addListener(handleWishlistClick);}
registerNotificationClicks();
chrome.permissions.onAdded.addListener(registerNotificationClicks);
async function previewClaims(games) {
 const d=await chrome.storage.local.get(["settings","claimedGames"]);
 const settings={...DEFAULTS,...(d.settings||{})};
 const owned=new Set((d.claimedGames||[]).map(g=>g.id));
 return games.map(game=>{
  let reason=MGCClaimRules.check(game,settings)?.message;
  if(!reason && (!game?.id || !validateUrl(game.url))) reason="Invalid game or unsupported URL.";
  if(!reason && !MGCClaimRules.matchesStore(game.url,STORE_HOSTS[game.store])) reason="Store and URL do not match.";
  if(!reason && owned.has(game.id)) reason="Already marked as claimed.";
  if(!reason && settings.enabledStores?.[game.store]===false) reason="Store disabled.";
  return {id:game?.id,title:game?.title||"Unknown",eligible:!reason,reason:reason||"Preliminary checks passed; store session and page checks still apply."};
 });
}
