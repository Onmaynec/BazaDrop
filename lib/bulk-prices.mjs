import {FRESH_MS,validDate,mergeSteamPrices} from './steam-prices.mjs';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
export const BULK_CACHE='market-csgo-rub.json';
export const ORDERS_CACHE='market-csgo-orders-rub.json';
export const ORDERS_URL='https://market.csgo.com/api/v2/prices/orders/RUB.json';
export const BULK_REPORT='bulk-price-report.json';
export const BULK_URL='https://market.csgo.com/api/v2/prices/RUB.json';
export const BULK_SOURCE='Market.CSGO · минимальные предложения · RUB';
export function parseBulkPrices(raw,now=Date.now(),orders=false){
 if(raw?.success!==true||raw.currency!=='RUB'||!Number.isSafeInteger(raw.time)||!Array.isArray(raw.items)||!raw.items.length)throw Error('Некорректный снимок Market.CSGO RUB');
 const date=new Date(raw.time*1000);
 if(!Number.isFinite(date.getTime())||date.getTime()>now+60000||now-date.getTime()>=FRESH_MS)throw Error('Снимок Market.CSGO старше суток или имеет неверную дату');
 const asOf=date.toISOString(),quotes=new Map();
 for(const row of raw.items){
  if(typeof row?.market_hash_name!=='string'||!row.market_hash_name.trim()||!(typeof row.price==='string'||orders&&typeof row.price==='number')||!/^\d+(?:\.\d{1,2})?$/.test(String(row.price)))throw Error('Некорректная запись Market.CSGO');
  const [whole,fraction='']=String(row.price).split('.');
  const price=Number(whole)*100+Number(fraction.padEnd(2,'0'));
  if(!Number.isSafeInteger(price)||price>100_000_000_000)throw Error('Цена за пределами допустимого диапазона');
  if(price<=0||row.volume===0)continue;
  const old=quotes.get(row.market_hash_name);
  if(old&&old.price!==price)throw Error('Неоднозначная котировка Market.CSGO: '+row.market_hash_name);
  quotes.set(row.market_hash_name,{price,asOf});
 }
 if(!quotes.size)throw Error('Нет рублёвых предложений');
 return {quotes,asOf};
}
export function mergeBulkPrices(c,previous,quotes,status='fresh',orders=null){
 const asks=mergeSteamPrices(c,previous,quotes,status,{requireMatch:true,provider:'market-csgo'});
 if(!orders?.size)return asks;
 const next=mergeSteamPrices(asks,asks,orders,status,{provider:'market-csgo-order',fallbackOnly:true});
 const orderMatches=next.priceCoverage.matched,matched=asks.priceCoverage.matched+orderMatches;
 next.priceCoverage={...next.priceCoverage,matched,retained:next.priceCount-matched,rows:quotes.size,ordersRows:orders.size,ordersMatched:orderMatches,casesMatched:asks.priceCoverage.casesMatched+next.priceCoverage.casesMatched,casesRetained:next.cases.filter(k=>k.official&&k.price!=null).length-asks.priceCoverage.casesMatched-next.priceCoverage.casesMatched};
 return next
}
export async function readBulkReport(root){
 try{
  const r=JSON.parse(await readFile(join(root,BULK_REPORT),'utf8'));
  const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v)),nullableDate=v=>v===null||date(v);
  if(!r||!['running','complete','paused','failed'].includes(r.state)||!date(r.startedAt)||![r.finishedAt,r.asOf,r.cooldownUntil].every(nullableDate)||![r.rows,r.matched,r.retained,r.missing].every(v=>Number.isSafeInteger(v)&&v>=0)||!(r.message===null||typeof r.message==='string'))throw Error('Некорректный отчёт массового импорта');
  return r
 }catch(e){if(e.code==='ENOENT')return null;throw e}
}
export function bulkCoverage(c,now=Date.now()){
 const out={total:c.items.length,fresh:0,ordersFresh:0,ordersStale:0,stale:0,steam:0,missing:0,other:0};
 for(const i of c.items){if(i.price==null)out.missing++;else if(i.priceProvider==='market-csgo'&&i.priceOrigin==='market'){if(validDate(i.priceAsOf,now)&&now-Date.parse(i.priceAsOf)<FRESH_MS)out.fresh++;else out.stale++}else if(i.priceProvider==='market-csgo-order'&&i.priceOrigin==='market'){if(validDate(i.priceAsOf,now)&&now-Date.parse(i.priceAsOf)<FRESH_MS)out.ordersFresh++;else out.ordersStale++}else if(i.priceProvider==='steam'&&i.priceOrigin==='market')out.steam++;else out.other++}
 const map=new Map(c.items.map(i=>[i.id,i]));
 const official=c.cases.filter(k=>k.official);
 return {...out,casesTotal:official.length,casesPriced:official.filter(k=>map.get(k.id)?.price!=null).length,casesComplete:official.filter(k=>k.complete&&map.get(k.id)?.price!=null&&k.drops.every(d=>d.variants.every(id=>map.get(id)?.price!=null))).length};
}
