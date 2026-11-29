import type {Holding,Item} from '../server/types';
import {normalizeSearch} from '../server/catalog-query';
const compare=new Intl.Collator('ru',{numeric:true}).compare;
export type InventoryFilter={q:string;category:string;rarity:string;wear:string;quality:string;origin:string;sort:string;onlySelected:boolean};
export const defaultInventoryFilter:InventoryFilter={q:'',category:'',rarity:'',wear:'',quality:'',origin:'',sort:'new',onlySelected:false};
export const originOf=(i:Item)=>i.price===null?'unknown':i.priceOrigin==='test'?'test':i.priceOrigin==='market'?'market':'legacy';
export const originLabel=(i:Item)=>({unknown:'Нет оценки',test:'Синтетическая оценка',market:'Справочный снимок',legacy:'Источник не записан'})[originOf(i)];
const quality=(i:Item)=>i.souvenir?'souvenir':i.stattrak?'stattrak':'normal';
const unique=(values:string[])=>[...new Set(values.filter(Boolean))].sort(compare);
export function inventoryFacets(holdings:Holding[]){return {categories:unique(holdings.map(h=>h.item.category)),rarities:unique(holdings.map(h=>h.item.rarity)),wears:unique(holdings.map(h=>h.item.wear||''))}}
export function inventorySummary(holdings:Holding[]){
 const result={count:holdings.length,known:0,unknown:0,reference:0,test:0,legacy:0,knownValue:0};
 for(const {item} of holdings){if(item.price===null){result.unknown++;continue}result.known++;result.knownValue+=item.price;
  if(originOf(item)==='test')result.test+=item.price;else if(originOf(item)==='market')result.reference+=item.price;else result.legacy+=item.price}
 return result
}
export function filterInventory(holdings:Holding[],f:InventoryFilter,selected:readonly string[]){
 const terms=normalizeSearch(f.q.slice(0,100)).split(' ').filter(Boolean),ids=new Set(selected);
 const rows=holdings.filter(({id,item:i})=>{
  if((f.onlySelected&&!ids.has(id))||(f.category&&i.category!==f.category)||(f.rarity&&i.rarity!==f.rarity)||(f.wear&&(f.wear==='none'?i.wear!==null:i.wear!==f.wear))||(f.quality&&quality(i)!==f.quality)||(f.origin&&originOf(i)!==f.origin))return false;
  if(!terms.length)return true;
  const search=normalizeSearch([i.name,i.english,i.market,i.wear,i.stattrak?'StatTrak':'',i.souvenir?'Souvenir Сувенирный':''].join(' '));return terms.every(t=>search.includes(t))
 });
 const stable=(a:Holding,b:Holding)=>a.id.localeCompare(b.id);
 return rows.sort((a,b)=>{
  if(f.sort==='price'||f.sort==='price-desc'){
   const x=a.item.price,y=b.item.price;if(x===null||y===null)return x===y?stable(a,b):x===null?1:-1;
   return (f.sort==='price'?x-y:y-x)||stable(a,b)
  }
  if(f.sort==='name')return compare(a.item.name,b.item.name)||stable(a,b);
  const diff=new Date(b.created).getTime()-new Date(a.created).getTime();
  return (f.sort==='old'?-diff:diff)||stable(a,b)
 })
}
export function reconcileSelection(holdings:Holding[],ids:readonly string[],limit=100){
 const valid=new Set(holdings.map(h=>h.id));return [...new Set(ids)].filter(id=>valid.has(id)).slice(0,limit)
}
export function selectVisible(holdings:Holding[],selected:readonly string[],visible:Holding[],limit:number,pricedOnly=false){
 const existing=reconcileSelection(holdings,selected,limit),valid=new Set(holdings.map(h=>h.id)),ids=new Set(existing);
 for(const h of visible){if(ids.size>=limit)break;if(valid.has(h.id)&&(!pricedOnly||h.item.price!==null))ids.add(h.id)}
 return [...ids]
}
