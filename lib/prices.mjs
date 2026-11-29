// Только справочные медианные котировки в RUB, без генерации недостающих значений.
export function parsePrices(raw){
 if(!Array.isArray(raw))throw Error('Ожидался массив рублёвых цен');
 const quotes=new Map();let ignored=0;
 for(const v of raw){
  if(v?.currency!=='RUB'||typeof v.market_hash_name!=='string'||!v.market_hash_name.trim()||!Number.isFinite(v.median_price)||v.median_price<=0||v.median_price>1e9){ignored++;continue}
  const price=Math.max(1,Math.round(v.median_price*100)),key=v.market_hash_name;
  if(quotes.has(key)&&quotes.get(key)!==price)throw Error('Противоречивые котировки одного предмета: '+key);
  quotes.set(key,price)
 }
 if(!quotes.size)throw Error('Нет допустимых медианных цен в RUB');
 return {quotes,rows:raw.length,ignored}
}
export const validPrices=raw=>{try{parsePrices(raw);return true}catch{return false}};
export function mergePrices(c,previous,parsed,status,asOf,{requireMatch=false}={}){
 const quotes=parsed?.quotes||new Map(),oldItems=new Map((previous?.items||[]).map(x=>[x.id,x])),oldCases=new Map((previous?.cases||[]).map(x=>[x.id,x]));
 const retain=(old)=>old?.price!=null&&old.priceOrigin!=='test'&&old.priceOrigin!=='unknown';
 const oldDate=old=>old.priceAsOf!==undefined?old.priceAsOf:previous.priceAsOf||previous.importedAt||null;
 const coverage={matched:0,retained:0,missing:0,casesMatched:0,casesRetained:0,casesMissing:0,rows:parsed?.rows||0,ignored:parsed?.ignored||0};
 const items=c.items.map(x=>{
  const old=oldItems.get(x.id),price=quotes.get(x.market);
  if(price!==undefined){coverage.matched++;return {...x,price,priceOrigin:'market',priceProvider:'skinport',priceAsOf:asOf}}
  if(retain(old)&&old.market===x.market){coverage.retained++;return {...x,price:old.price,priceOrigin:'market',priceProvider:old.priceProvider,priceAsOf:oldDate(old)}}
  coverage.missing++;return {...x,price:null,priceOrigin:'unknown',priceProvider:undefined,priceAsOf:null}
 });
 if(requireMatch&&!coverage.matched)throw Error('Не найдено точных совпадений market_hash_name. Снимок не изменён.');
 const itemMap=new Map(items.map(x=>[x.id,x]));
 const cases=c.cases.map(x=>{
  const item=itemMap.get(x.id),old=oldCases.get(x.id);
  if(item&&quotes.has(item.market)){coverage.casesMatched++;return {...x,price:item.price,priceAsOf:asOf}}
  if(retain(old)){coverage.casesRetained++;return {...x,price:old.price,priceAsOf:oldDate(old)}}
  if(item?.price!=null){coverage.casesRetained++;return {...x,price:item.price,priceAsOf:item.priceAsOf}}
  coverage.casesMissing++;return {...x,price:null,priceAsOf:null}
 });
 const matched=coverage.matched+coverage.casesMatched,retained=coverage.retained+coverage.casesRetained;
 return {...c,items,cases,priceCount:coverage.matched+coverage.retained,priceStatus:matched?(retained?'mixed':status):retained?'previous':'missing',priceAsOf:matched?asOf:retained?previous?.priceAsOf||previous?.importedAt||null:null,priceCoverage:coverage,priceUpdatedAt:new Date().toISOString()}
}
