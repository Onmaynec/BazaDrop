// Steam Community Market's public priceoverview response, not a guaranteed bulk API.
export const STEAM_SOURCE='Steam Community Market · минимальное предложение · RUB';
export const STEAM_CACHE='steam-rub.json';
export const FRESH_MS=24*60*60*1000;

// Accept only an explicitly ruble-denominated price. Never guess or convert currency.
export function parseSteamRub(value){
 if(typeof value!=='string')return null;
 const m=value.trim().match(/^([0-9]+(?:[ .\u00a0\u202f][0-9]{3})*)(?:,([0-9]{2}))?\s*(?:руб\.?|₽)$/iu);
 if(!m)return null;
 const price=Number(m[1].replace(/[ .\u00a0\u202f]/g,''))*100+Number(m[2]||0);
 return Number.isSafeInteger(price)&&price>0&&price<=100_000_000_000?price:null;
}
export const validDate=(value,now=Date.now())=>typeof value==='string'&&Number.isFinite(Date.parse(value))&&Date.parse(value)<=now+60000;
export function readSteamQuotes(raw){
 if(raw?.source!=='steamcommunity.com/market/priceoverview'||raw?.currency!=='RUB'||raw?.metric!=='lowest_price'||!Array.isArray(raw.quotes))throw Error('Некорректный формат снимка Steam RUB');
 const quotes=new Map();
 for(const q of raw.quotes){
  if(typeof q?.market!=='string'||!q.market.trim()||!Number.isSafeInteger(q.price)||q.price<=0||q.price>100_000_000_000||!validDate(q.asOf))throw Error('Некорректная котировка Steam');
  if(quotes.has(q.market))throw Error('Повтор market_hash_name в снимке Steam');
  quotes.set(q.market,{price:q.price,asOf:q.asOf});
 }
 return quotes;
}
export function steamSnapshot(quotes){
 return {source:'steamcommunity.com/market/priceoverview',currency:'RUB',metric:'lowest_price',quotes:[...quotes].map(([market,q])=>({market,...q}))};
}
export function steamMarkets(c,scope='case-contents',caseName){
 const items=new Map(c.items.map(i=>[i.id,i])),out=new Set();
 const cases=c.cases.filter(x=>x.official&&(!caseName||[x.id,x.name,items.get(x.id)?.market].some(n=>n?.toLowerCase()===caseName.toLowerCase())));
 if(caseName&&!cases.length)throw Error('Кейс не найден: '+caseName);
 for(const k of cases){const i=items.get(k.id);if(i?.market)out.add(i.market)}
 if(scope!=='cases')for(const k of cases.sort((a,b)=>a.drops.reduce((n,d)=>n+d.variants.length,0)-b.drops.reduce((n,d)=>n+d.variants.length,0))){
  for(const d of k.drops)for(const id of d.variants){const item=items.get(id);if(item?.market)out.add(item.market)}
 }
 if(scope==='all')for(const i of c.items)if(i.market)out.add(i.market);
 return [...out];
}
export function mergeSteamPrices(c,previous,quotes,status='fresh',{requireMatch=false,provider='steam',fallbackOnly=false}={}){
 const oldItems=new Map((previous?.items||[]).map(i=>[i.market,i]));
 const coverage={matched:0,retained:0,missing:0,casesMatched:0,casesRetained:0,casesMissing:0,rows:quotes.size,ignored:0};
 let latest=null;const usedIds=new Set();
 const items=c.items.map(i=>{
  const q=quotes.get(i.market),old=oldItems.get(i.market);
  const retained=['steam','market-csgo','market-csgo-order'].includes(old?.priceProvider)&&old.priceOrigin==='market'&&old.price!=null&&validDate(old.priceAsOf);
  const use=q&&(!retained||(!fallbackOnly||old.priceProvider==='market-csgo-order')&&(provider!=='market-csgo-order'&&old.priceProvider==='market-csgo-order'||Date.parse(q.asOf)>=Date.parse(old.priceAsOf)));
  const p=use?q:retained?{price:old.price,asOf:old.priceAsOf}:null;
  coverage[use?'matched':retained?'retained':'missing']++;if(use)usedIds.add(i.id);
  if(p&&(!latest||Date.parse(p.asOf)>Date.parse(latest)))latest=p.asOf;
  return {...i,price:p?.price??null,priceOrigin:p?'market':'unknown',priceProvider:p?(use?provider:old.priceProvider):undefined,priceAsOf:p?.asOf??null};
 });
 if(requireMatch&&!coverage.matched)throw Error('Нет новых совпадений по market_hash_name. Каталог сохранён.');
 const byId=new Map(items.map(i=>[i.id,i]));
 const cases=c.cases.map(k=>{
  if(!k.official)return k;
  const i=byId.get(k.id);
  coverage[i?.price==null?'casesMissing':usedIds.has(i.id)?'casesMatched':'casesRetained']++;
  return {...k,price:i?.price??null,priceProvider:i?.priceProvider,priceAsOf:i?.priceAsOf??null};
 });
 const count=coverage.matched+coverage.retained;
 const hasBulk=items.some(i=>i.priceProvider==='market-csgo'),hasSteam=items.some(i=>i.priceProvider==='steam'),hasOrders=items.some(i=>i.priceProvider==='market-csgo-order');
 return {...c,items,cases,priceSource:hasBulk||hasOrders?'Market.CSGO · RUB'+(hasBulk?' · минимальные предложения':'')+(hasOrders?' + заявки покупателей (резерв)':'')+(hasSteam?' + Steam Market':''):STEAM_SOURCE,priceCount:count,priceStatus:!count?'missing':coverage.missing||coverage.retained?'mixed':status,priceAsOf:latest,priceCoverage:coverage,priceUpdatedAt:new Date().toISOString()};
}
