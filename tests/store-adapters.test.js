const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const insights = require("../services/offer-insights.js");
const source = fs.readFileSync("services/game-sources.js","utf8");
function context(respond) {
  const urls=[];
  const ctx=vm.createContext({ URL, MGCOfferInsights:insights, AbortController,
    setTimeout, clearTimeout, console,
    fetch:async url=>{
      urls.push(url);
      const value=respond(url);
      return {ok:true,json:async()=>value,text:async()=>String(value)};
    }
  });
  vm.runInContext(source,ctx);
  return {ctx,urls,run:expr=>vm.runInContext(expr,ctx)};
}
test("Epic adapter requests selected region and ignores non-games", async()=>{
  const {run,urls}=context(()=>({data:{Catalog:{searchStore:{elements:[
    {id:"1",title:"Demo",offerType:"BASE_GAME",productSlug:"demo",
      price:{totalPrice:{originalPrice:1999,currencyCode:"USD"}},
      promotions:{promotionalOffers:[{promotionalOffers:[{discountSetting:{discountPercentage:0}}]}]}},
    {id:"2",title:"Add-on",offerType:"ADD_ON"}
  ]}}}}));
  run('setSourceRegion("EG")');
  const games=await run("getEpicGames()");
  assert.match(urls[0],/country=EG/);
  assert.equal(games.length,1);
  assert.equal(games[0].type,"giveaway");
  assert.equal(games[0].originalPrice,19.99);
});
test("GOG adapter rejects unknown and paid prices", async()=>{
  const {run}=context(()=>({products:[
    {id:1,title:"Free",price:{finalAmount:"0"}},
    {id:2,title:"Paid",price:{finalAmount:"10"}},
    {id:3,title:"Unknown",price:{}}
  ]}));
  const games=await run("getGogFreeGames()");
  assert.equal(games.length,1);
  assert.equal(games[0].title,"Free");
});
test("Steam requests selected region and accepts only full discounts in specials", async()=>{
  const {run,urls}=context(url=>url.includes("featuredcategories")
    ? {specials:{items:[
      {id:1,name:"Free promotion",original_price:2000,final_price:0,discount_percent:100},
      {id:2,name:"Sale",original_price:2000,final_price:1000,discount_percent:50}
    ]}} : {results_html:""});
  run('setSourceRegion("GB")');
  const games=await run("getSteamFreeGames()");
  assert.match(urls[0],/cc=gb/);
  assert.equal(games.length,1);
  assert.equal(games[0].type,"giveaway");
});
