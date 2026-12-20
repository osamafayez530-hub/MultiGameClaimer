const $=s=>document.querySelector(s);
let games=[],favorites=[],loginStatus={};
const type=g=>g.type || (Number(g.originalPrice||0)>0?"giveaway":"free");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const url=s=>{try{let u=new URL(s);return ["http:","https:"].includes(u.protocol)?u.href:"#"}catch{return "#"}};
const visibleForLogin=g=>!loginStatus[g.store]?.supported || loginStatus[g.store]?.loggedIn===true;

function renderLoginStatus(){
  const stores=["Epic Games","Steam","GOG","itch.io"];
  $("#loginStores").innerHTML=stores.map(store=>{
    const logged=loginStatus[store]?.loggedIn===true;
    return `<div class="login-store"><b>${store}</b><span class="${logged?"logged":"logged-out"}">${logged?"● Logged in":"● Not logged in"}</span><button data-login="${store}">${logged?"Open store":"Log in"}</button></div>`;
  }).join("");
}
function render(){
  const visibleGames=games.filter(visibleForLogin);
  $("#total").textContent=visibleGames.length;
  $("#giveaways").textContent=visibleGames.filter(g=>type(g)!=="free").length;
  $("#free").textContent=visibleGames.filter(g=>type(g)==="free").length;
  $("#saved").textContent=favorites.length;
  let q=$("#search").value.toLowerCase(),kind=$("#kind").value,store=$("#store").value;
  let list=visibleGames.filter(g=>(kind==="all"||type(g)===kind)&&(store==="all"||g.store===store)&&(`${g.title} ${g.store}`).toLowerCase().includes(q));
  if($("#sort").value==="name")list.sort((a,b)=>a.title.localeCompare(b.title));
  if($("#sort").value==="price")list.sort((a,b)=>Number(b.originalPrice||0)-Number(a.originalPrice||0));
  if($("#sort").value==="ending")list.sort((a,b)=>(a.endDate?new Date(a.endDate).getTime():Infinity)-(b.endDate?new Date(b.endDate).getTime():Infinity));
  $("#status").textContent=`Showing ${list.length} of ${visibleGames.length} offers (login required only for supported stores)`;
  $("#grid").innerHTML=list.length?list.map(g=>`<article class="card">${g.image?`<img class="cover" src="${url(g.image)}" alt="">`:`<div class="cover"></div>`}<div class="body"><div class="top"><div class="title">${esc(g.title)}</div><span class="badge ${type(g)==="free"?"":"sale"}">${type(g)==="free"?"FREE TO PLAY":g.originalPrice>0?"100% OFF":"GIVEAWAY"}</span></div><div class="meta">${esc(g.store)}${g.endDate?" · Ends "+esc(g.endDate):""}</div><div class="price">${type(g)==="free"?'<span class="now">FREE</span>':`<span class="old">${esc(g.originalPriceText||"Value unknown")}</span><span class="now">FREE</span>`}</div><div class="actions"><button data-save="${esc(g.id)}">${favorites.includes(g.id)?"★ Saved":"☆ Save"}</button><button class="claim" data-claim="${esc(g.id)}">Claim ↗</button></div></div></article>`).join(""):'<div class="empty">No games found. Refresh the catalogs or check the source status.</div>';
}
async function load(refresh=false){
  $("#status").textContent=refresh?"Refreshing catalogs and checking logins…":"Loading saved catalog…";
  try{
    if(refresh){
      const [r,l]=await Promise.all([
        chrome.runtime.sendMessage({type:"REFRESH_GAMES"}),
        chrome.runtime.sendMessage({type:"GET_LOGIN_STATUS"})
      ]);
      games=r.games||[];loginStatus=l||{};
      $("#updated").textContent=r.updatedAt?"Last update: "+new Date(r.updatedAt).toLocaleString():"";
    }else{
      const [d,l]=await Promise.all([
        chrome.storage.local.get(["games","favorites","updatedAt"]),
        chrome.runtime.sendMessage({type:"GET_LOGIN_STATUS"})
      ]);
      games=d.games||[];favorites=d.favorites||[];loginStatus=l||{};
      $("#updated").textContent=d.updatedAt?"Last update: "+new Date(d.updatedAt).toLocaleString():"";
    }
    renderLoginStatus();render();
  }catch(error){$("#status").textContent="Could not load games or login status. Reload the extension.";}
}
$("#refresh").addEventListener("click",()=>load(true));
["search","kind","store","sort"].forEach(id=>$("#"+id).addEventListener(id==="search"?"input":"change",render));
$("#grid").addEventListener("click",async e=>{
  const save=e.target.closest("[data-save]"),claim=e.target.closest("[data-claim]");
  if(save){let id=save.dataset.save;favorites=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id];await chrome.storage.local.set({favorites});render();}
  if(claim){const g=games.find(x=>x.id===claim.dataset.claim);if(g&&visibleForLogin(g))chrome.runtime.sendMessage({type:"CLAIM_GAME",url:g.url,store:g.store},r=>{if(r?.message)$("#status").textContent=r.message;});}
});
$("#loginStores").addEventListener("click",e=>{const b=e.target.closest("[data-login]");if(b)chrome.runtime.sendMessage({type:"OPEN_STORE_LOGIN",store:b.dataset.login});});
(async()=>load(false))();

$("#settingsPage").onclick=()=>chrome.runtime.sendMessage({type:"OPEN_PAGE",page:"settings"});$("#claimedPage").onclick=()=>chrome.runtime.sendMessage({type:"OPEN_PAGE",page:"claimed"});$("#claimAll").onclick=async()=>{const candidates=games.filter(visibleForLogin);if(!candidates.length)return; if(!confirm(`Start claim attempts for ${candidates.length} games?`))return;const r=await chrome.runtime.sendMessage({type:"CLAIM_ALL",games:candidates});$("#status").textContent=r?.message||"Finished";};
