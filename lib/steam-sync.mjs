import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {atomicWrite} from './storage.mjs';
import {FRESH_MS,parseSteamRub,validDate} from './steam-prices.mjs';

export const STEAM_SYNC='steam-sync.json';
const states=new Set(['running','complete','partial','paused','failed','no-change']);
const modes=new Set(['network','cached','file']);
const scopes=new Set(['cases','case-contents','all']);
const count=v=>Number.isSafeInteger(v)&&v>=0;
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
export function emptySync(){return {version:1,cooldownUntil:null,cooldownReason:null,batch:null}}
export function validateSync(raw){
 if(raw?.version!==1||raw.cooldownUntil!==null&&!date(raw.cooldownUntil)||raw.cooldownReason!==null&&typeof raw.cooldownReason!=='string')throw Error('Некорректный отчёт Steam');
 const b=raw.batch;
 if(b!==null&&(!b||!states.has(b.state)||!modes.has(b.mode)||!scopes.has(b.scope)||typeof b.id!=='string'||!date(b.startedAt)||b.finishedAt!==null&&!date(b.finishedAt)||![b.total,b.limit,b.attempted,b.updated,b.missing,b.errors].every(count)||b.attempted>b.limit||b.attempted>b.total||b.updated+b.missing+b.errors>b.attempted&&b.mode==='network'||b.caseName!==null&&typeof b.caseName!=='string'||b.current!==null&&typeof b.current!=='string'||b.message!==null&&typeof b.message!=='string'))throw Error('Некорректное состояние пакета Steam');
 return raw
}
export async function readSync(root){
 try{return validateSync(JSON.parse(await readFile(join(root,STEAM_SYNC),'utf8')))}
 catch(e){if(e.code==='ENOENT')return emptySync();throw Error('Отчёт Steam повреждён. Проверьте '+STEAM_SYNC+'; сетевой импорт остановлен.')}
}
export const saveSync=(root,s)=>atomicWrite(join(root,STEAM_SYNC),JSON.stringify(validateSync(s),null,2));
export function setCooldown(sync,reason,now=Date.now()){
 const minutes=reason==='HTTP 429'||reason==='HTTP 403'?60:10;
 return {...sync,cooldownUntil:new Date(now+minutes*60000).toISOString(),cooldownReason:reason}
}
export const cooling=(sync,now=Date.now())=>!!sync.cooldownUntil&&Date.parse(sync.cooldownUntil)>now;
// Empty listings are different from malformed/foreign-currency responses or a failed request.
export function classifySteamResponse(raw){
 if(!raw||typeof raw!=='object'||raw.success!==true)return {kind:'error',reason:'invalid_response'};
 if(raw.lowest_price===undefined||raw.lowest_price===null||raw.lowest_price==='')return {kind:'missing'};
 const price=parseSteamRub(raw.lowest_price);
 return price===null?{kind:'error',reason:'currency_or_price'}:{kind:'quote',price}
}
export function seedSteamQuotes(catalog,cache,now=Date.now()){
 const result=new Map(cache);
 for(const i of catalog.items){
  if(i.priceProvider!=='steam'||i.priceOrigin!=='market'||!Number.isSafeInteger(i.price)||i.price<=0||!i.market||!validDate(i.priceAsOf,now))continue;
  const old=result.get(i.market);
  if(!old||Date.parse(i.priceAsOf)>Date.parse(old.asOf))result.set(i.market,{price:i.price,asOf:i.priceAsOf})
 }
 return result
}
export function steamPlan(markets,quotes,attempts,now=Date.now()){
 const last=m=>Math.max(Date.parse(quotes.get(m)?.asOf)||0,validDate(attempts[m],now)?Date.parse(attempts[m]):0);
 return markets.filter(m=>now-last(m)>=FRESH_MS).sort((a,b)=>last(a)-last(b))
}
export function readPriceState(item,now=Date.now()){
 if(!item||item.price==null)return 'missing';
 if(item.priceProvider!=='steam'||item.priceOrigin!=='market')return 'other';
 if(!validDate(item.priceAsOf,now))return 'stale';
 return now-Date.parse(item.priceAsOf)>=FRESH_MS?'stale':'fresh'
}
function coverage(items,now){
 const r={total:0,fresh:0,stale:0,missing:0,other:0};
 for(const i of items){r.total++;r[readPriceState(i,now)]++}
 return r
}
export function steamCoverage(c,now=Date.now()){
 const items=new Map(c.items.map(i=>[i.id,i]));
 const cases=c.cases.filter(k=>k.official).map(k=>({id:k.id,name:k.name,container:readPriceState(items.get(k.id),now),...coverage([...new Set(k.drops.flatMap(d=>d.variants))].map(id=>items.get(id)),now)}));
 return {catalog:coverage(c.items,now),cases};
}
export function parseBatchOptions(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||!scopes.has(raw.scope)||!Number.isInteger(raw.limit)||raw.limit<1||raw.limit>200||raw.caseName!==undefined&&(typeof raw.caseName!=='string'||!raw.caseName.trim()||raw.caseName.length>200||raw.scope!=='case-contents'))throw Error('Некорректная область или лимит (1–200)');
 return {scope:raw.scope,limit:raw.limit,caseName:raw.caseName}
}
